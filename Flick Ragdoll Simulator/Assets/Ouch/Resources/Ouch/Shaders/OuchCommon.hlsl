// Shared by every OUCH! shader. Lighting model:
//   sun      realtime, with URP's own cascaded shadows, fading to a baked sun mask
//   bounce   baked: per vertex for scenery, from two small 3D textures for anything that moves
//   sky      a simple analytic sky for reflections
//   blast    one extra light that follows the latest explosion
// All constants are plain globals set by LevelWorld.cs, so no lightmaps or probes are needed.
#ifndef OUCH_COMMON_INCLUDED
#define OUCH_COMMON_INCLUDED

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

TEXTURE3D(_OuchProbeUp);   SAMPLER(sampler_OuchProbeUp);
TEXTURE3D(_OuchProbeDown); SAMPLER(sampler_OuchProbeDown);
TEXTURE2D(_OuchDetail);    SAMPLER(sampler_OuchDetail);
float4 _OuchProbeMin, _OuchProbeInv;
float4 _OuchZenith, _OuchHorizon, _OuchGround, _OuchSunCol, _OuchSunDir;
float4 _OuchFog, _OuchFogCol, _OuchFlashPos, _OuchFlashCol;
float4 _OuchWave;      // wave pool: x0, x1, z0, z1
float4 _OuchWaveTime;  // x clock, y height
float _OuchNight, _OuchStudio, _OuchBounce;
float4 _GradeFit;      // the grade at the end of the frame: 1 / exposure, is it on, 1 / saturation
float _OuchFill;       // the little lamp on the live cam, only while that camera draws

// Light stored as sqrt(value / 4), so eight bits cover sunlight and moonlight alike.
float3 OuchUnpack(float3 c) { return c * c * (4.0 * _OuchBounce); }

float4 OuchProbe(float3 world, float3 n)
{
    float3 uvw = saturate((world - _OuchProbeMin.xyz) * _OuchProbeInv.xyz);
    float4 up = SAMPLE_TEXTURE3D_LOD(_OuchProbeUp, sampler_OuchProbeUp, uvw, 0);
    float4 down = SAMPLE_TEXTURE3D_LOD(_OuchProbeDown, sampler_OuchProbeDown, uvw, 0);
    return lerp(down, up, n.y * 0.5 + 0.5);
}

float3 OuchSky(float3 d)
{
    float t = pow(saturate(d.y), 0.45);
    float3 c = lerp(_OuchHorizon.rgb, _OuchZenith.rgb, t);
    return lerp(c, _OuchGround.rgb, saturate(-d.y * 4.0));
}

float OuchShadow(float3 world, float baked)
{
#if defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE) || defined(_MAIN_LIGHT_SHADOWS_SCREEN)
    float s = MainLightRealtimeShadow(TransformWorldToShadowCoord(world));
    return lerp(s, baked, GetMainLightShadowFade(world));
#else
    return baked;
#endif
}

float OuchFogAmount(float3 world)
{
    float d = distance(world, _WorldSpaceCameraPos.xyz);
    float f = saturate((d - _OuchFog.x) * _OuchFog.y);
    return f * (2.0 - f) * 0.92;
}
float3 OuchApplyFog(float3 c, float3 world) { return lerp(c, _OuchFogCol.rgb, OuchFogAmount(world)); }

float3 OuchFlash(float3 world, float3 n)
{
    float3 d = _OuchFlashPos.xyz - world;
    float r = length(d), a = saturate(1.0 - r / max(_OuchFlashPos.w, 0.01));
    return _OuchFlashCol.rgb * (a * a * (0.35 + 0.65 * saturate(dot(n, d / max(r, 0.001)))));
}

// Everything the eye gets from one opaque point.
float3 OuchLight(float3 world, float3 n, float3 albedo, float smoothness, float metallic, float3 bounce, float open, float shadow)
{
    float3 v = normalize(_WorldSpaceCameraPos.xyz - world);
    float3 l = _OuchSunDir.xyz;
    float3 h = normalize(l + v);
    float nl = saturate(dot(n, l)), nh = saturate(dot(n, h)), nv = saturate(dot(n, v));
    float rough = max(1.0 - smoothness, 0.05);
    float a = rough * rough;
    float a2 = a * a;
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float spec = min(a2 / (d * d * (rough * 1.6 + 0.35) + 0.0002), 60.0) * 0.25;

    float3 f0 = lerp(float3(0.04, 0.04, 0.04), albedo, metallic);
    float3 diffuse = albedo * (1.0 - metallic * 0.85);
    float fres = pow(1.0 - nv, 5.0);
    float3 r = reflect(-v, n);
    float3 env = OuchSky(r) * lerp(0.25, 1.0, open) + bounce * 0.35;
    float3 reflectance = f0 + (max(float3(smoothness, smoothness, smoothness), f0) - f0) * fres;

    float3 c = diffuse * (_OuchSunCol.rgb * (nl * shadow) + bounce + OuchFlash(world, n));
    c += f0 * _OuchSunCol.rgb * (spec * nl * shadow);
    c += env * reflectance * (smoothness * smoothness);
    return c;
}

// Fine dirt and broad stains, so flat colours read as real surfaces.
float3 OuchDetail(float3 p, float3 n, float smoothness)
{
    float3 a = abs(n);
    float2 uv = a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
    float4 fine = SAMPLE_TEXTURE2D(_OuchDetail, sampler_OuchDetail, uv * 0.42);
    float4 wide = SAMPLE_TEXTURE2D(_OuchDetail, sampler_OuchDetail, uv * 0.061 + 0.37);
    float k = lerp(1.0, 0.35, saturate(smoothness * 1.6 - 0.2));
    float albedo = lerp(1.0, fine.r * 2.0, 0.42 * k) * lerp(1.0, wide.b * 2.0, 0.34 * k);
    return float3(albedo, (fine.g - 0.5) * 0.30, 0.0);
}

// Normal mapping without stored tangents.
float3 OuchBump(float3 n, float3 world, float2 uv, float2 xy, float strength)
{
    float3 dx = ddx(world), dy = ddy(world);
    float2 ux = ddx(uv), uy = ddy(uv);
    float3 px = cross(dy, n), py = cross(n, dx);
    float3 t = px * ux.x + py * uy.x, b = px * ux.y + py * uy.y;
    float inv = 1.0 / sqrt(max(max(dot(t, t), dot(b, b)), 1e-12));
    return normalize(n + (t * xy.x + b * xy.y) * (inv * strength));
}

float OuchWaveHeight(float3 w)
{
    float inside = step(_OuchWave.x, w.x) * step(w.x, _OuchWave.y) * step(_OuchWave.z, w.z) * step(w.z, _OuchWave.w);
    float s = max(0.0, sin((w.z - _OuchWave.z) * 0.42 + _OuchWaveTime.x * 1.35));
    return s * s * 0.55 * saturate((w.z - _OuchWave.z) / 9.0) * _OuchWaveTime.y * inside;
}
#endif

// Scenery and props. The mesh carries its own colour, gloss and baked light.
#ifndef OUCH_WORLD_PASS_INCLUDED
#define OUCH_WORLD_PASS_INCLUDED
#include "OuchCommon.hlsl"

TEXTURE2D(_MainTex);   SAMPLER(sampler_MainTex);
TEXTURE2D(_NormalTex); SAMPLER(sampler_NormalTex);
CBUFFER_START(UnityPerMaterial)
    float4 _MainTex_ST;
    float4 _Tint;
    float _NormalStrength, _Dynamic, _Cutoff, _Tiled, _Cull, _Add;
CBUFFER_END

struct WorldIn
{
    float4 position : POSITION;
    float4 normal   : NORMAL;     // w: baked sun visibility
    float4 color    : COLOR;      // square root of albedo, gloss
    float2 uv       : TEXCOORD0;
    float4 params   : TEXCOORD1;  // glow / 4, metal, unused, alpha
    float4 light    : TEXCOORD2;  // baked bounce, sky visibility
    UNITY_VERTEX_INPUT_INSTANCE_ID
};
struct WorldV2F
{
    float4 clip   : SV_POSITION;
    float2 uv     : TEXCOORD0;
    float3 world  : TEXCOORD1;
    float3 normal : TEXCOORD2;
    float4 color  : TEXCOORD3;
    float4 params : TEXCOORD4;
    float4 light  : TEXCOORD5;
    float4 local  : TEXCOORD6;    // object position, baked sun
    float3 localN : TEXCOORD7;
    UNITY_VERTEX_INPUT_INSTANCE_ID
    UNITY_VERTEX_OUTPUT_STEREO
};

WorldV2F WorldVert(WorldIn v)
{
    WorldV2F o = (WorldV2F)0;
    UNITY_SETUP_INSTANCE_ID(v);
    UNITY_TRANSFER_INSTANCE_ID(v, o);
    UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
    o.world = TransformObjectToWorld(v.position.xyz);
    o.normal = TransformObjectToWorldNormal(v.normal.xyz);
    o.clip = TransformWorldToHClip(o.world);
    o.uv = v.uv;
    o.color = float4(v.color.rgb * v.color.rgb * _Tint.rgb, v.color.a);
    o.params = v.params;
    float4 probe = _Dynamic > 0.5 ? OuchProbe(o.world + o.normal * 0.35, o.normal) : v.light;
    o.light = float4(OuchUnpack(probe.rgb), probe.a);
    o.local = float4(v.position.xyz, _Dynamic > 0.5 ? 1.0 : v.normal.w);
    o.localN = v.normal.xyz;
    return o;
}

float4 WorldShade(WorldV2F i, float4 tex, float facing)
{
    float3 n = normalize(i.normal) * (facing > 0.0 ? 1.0 : -1.0);
    float glow = i.params.x * 4.0, gloss = i.color.a;
    if (_NormalStrength > 0.0)
    {
        float4 m = SAMPLE_TEXTURE2D(_NormalTex, sampler_NormalTex, i.uv);   // xy bumps, z gloss
        n = OuchBump(n, i.world, i.uv, m.xy * 2.0 - 1.0, _NormalStrength); gloss = max(gloss, m.z * 0.95);
    }
    float3 dirt = OuchDetail(i.local.xyz, i.localN, gloss);
    float lit = saturate(1.0 - glow);
    float3 albedo = tex.rgb * i.color.rgb * lerp(1.0, dirt.x, lit);
    gloss = saturate(gloss + dirt.y * gloss);
    float3 c = OuchLight(i.world, n, albedo, gloss, i.params.y, i.light.rgb, i.light.a, OuchShadow(i.world, i.local.w)) * lit;
    c += albedo * glow * lerp(1.0, 1.55, _OuchNight);
    return float4(OuchApplyFog(c, i.world), 1.0);
}

float4 WorldFrag(WorldV2F i, float facing : VFACE) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(i);
    return WorldShade(i, SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv), facing);
}
float4 CutoutFrag(WorldV2F i, float facing : VFACE) : SV_Target
{
    UNITY_SETUP_INSTANCE_ID(i);
    float4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
    clip(t.a - _Cutoff);
    return WorldShade(i, float4(t.rgb, 0.0), facing);
}

// ---- depth only and shadow casting
struct DepthV2F { float4 clip : SV_POSITION; float2 uv : TEXCOORD0; float3 normal : TEXCOORD1; };
float3 _LightDirection;
DepthV2F ShadowVert(WorldIn v)
{
    DepthV2F o; UNITY_SETUP_INSTANCE_ID(v);
    float3 w = TransformObjectToWorld(v.position.xyz);
    o.normal = TransformObjectToWorldNormal(v.normal.xyz);
    float4 p = TransformWorldToHClip(ApplyShadowBias(w, o.normal, _LightDirection));
#if UNITY_REVERSED_Z
    p.z = min(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
#else
    p.z = max(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
#endif
    o.clip = p; o.uv = v.uv; return o;
}
DepthV2F DepthVert(WorldIn v)
{
    DepthV2F o; UNITY_SETUP_INSTANCE_ID(v);
    o.normal = TransformObjectToWorldNormal(v.normal.xyz);
    o.clip = TransformWorldToHClip(TransformObjectToWorld(v.position.xyz)); o.uv = v.uv; return o;
}
float4 DepthFrag(DepthV2F i) : SV_Target { return 0; }
float4 DepthCutFrag(DepthV2F i) : SV_Target { clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - _Cutoff); return 0; }
float4 NormalsFrag(DepthV2F i) : SV_Target { return float4(normalize(i.normal), 0.0); }
#endif

// Pools, the river, the wave machine and the fountains.
Shader "Ouch/Water"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _NormalTex ("Normal (xy)", 2D) = "bump" {}
        _NormalStrength ("Normal strength", Float) = 0
        _Tint ("Tint", Color) = (1,1,1,1)
        _Dynamic ("Moves (light from probes)", Float) = 0
        _Tiled ("Tiling texture", Float) = 0
        _Cutoff ("Cutoff", Float) = 0.5
        _Cull ("Cull", Float) = 2
        _Add ("Additive", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent-20" "IgnoreProjector"="True" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite On Blend One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex WaterVert
            #pragma fragment WaterFrag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #include "OuchWorldPass.hlsl"

            TEXTURE2D(_OuchRipple); SAMPLER(sampler_OuchRipple);
            WorldV2F WaterVert(WorldIn v)
            {
                float lift = OuchWaveHeight(TransformObjectToWorld(v.position.xyz));
                v.position.y += lift;
                WorldV2F o = WorldVert(v);
                o.params.z = saturate(lift * 1.6);
                return o;
            }
            float2 Ripples(float2 p, float t)
            {
                float2 a = SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, p * 0.23 + float2(t * 0.031, t * 0.022)).xy;
                float2 b = SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, p * 0.51 - float2(t * 0.043, -t * 0.037)).xy;
                float2 c = SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, p * 0.09 + float2(-t * 0.012, t * 0.015)).xy;
                return (a + b + c * 1.4) * 2.0 - 3.4;
            }
            float4 WaterFrag(WorldV2F i) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(i);
                float t = _Time.y;
                float4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                float2 r = Ripples(i.world.xz, t);
                float3 flat3 = normalize(i.normal); flat3 *= flat3.y < 0.0 ? -1.0 : 1.0;
                float3 n = normalize(flat3 + float3(r.x, 0.0, r.y) * 0.16);
                float3 v = normalize(_WorldSpaceCameraPos.xyz - i.world);
                float3 base = tex.rgb * i.color.rgb;
                float shadow = OuchShadow(i.world, i.local.w);
                float3 light = _OuchSunCol.rgb * (0.55 * shadow) + i.light.rgb;
                float caustic = pow(saturate(SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, i.world.xz * 0.34 + r * 0.05 + t * 0.02).z), 3.0);
                float3 body = base * light * (0.82 + 0.75 * caustic * shadow);
                // white water on the crest: broken up by two sizes of ripple, gone in the trough
                float lace = SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, i.world.xz * 0.21 + r * 0.03 + float2(0.0, t * 0.05)).z * 0.65 + SAMPLE_TEXTURE2D(_OuchRipple, sampler_OuchRipple, i.world.xz * 0.77 - float2(t * 0.02, 0.0)).z * 0.35;
                float foam = smoothstep(0.62, 1.08, i.params.z + lace * 0.62) * step(0.02, i.params.z);
                body = lerp(body, float3(0.86, 0.95, 1.0) * light * (0.72 + 0.35 * lace), foam * 0.86);
                float fres = 0.03 + 0.8 * pow(1.0 - saturate(dot(n, v)), 5.0);
                float3 h = normalize(v + _OuchSunDir.xyz);
                float3 glint = _OuchSunCol.rgb * (pow(saturate(dot(n, h)), 340.0) * 9.0 * shadow);
                float a = saturate(max(max(i.params.w, 0.62), foam * 0.95) + fres);
                float3 c = body * a * (1.0 - fres) + OuchSky(reflect(-v, n)) * fres + glint + base * i.params.x * 4.0 * a;
                return float4(lerp(c, _OuchFogCol.rgb * a, OuchFogAmount(i.world)), a);
            }
            ENDHLSL
        }
    }
}

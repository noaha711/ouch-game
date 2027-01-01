// Light halos, beams and neon: adds light, hides nothing.
Shader "Ouch/Glow"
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
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent+20" "IgnoreProjector"="True" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull] ZWrite Off Blend One One
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex WorldVert
            #pragma fragment GlowFrag
            #pragma multi_compile_instancing
            #include "OuchWorldPass.hlsl"

            float4 GlowFrag(WorldV2F i) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(i);
                float4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                float3 c = t.rgb * t.a * i.color.rgb * max(i.params.x * 4.0, 1.0) * i.params.w * lerp(0.75, 1.5, _OuchNight);
                return float4(c * (1.0 - OuchFogAmount(i.world)), 0.0);
            }
            ENDHLSL
        }
    }
}

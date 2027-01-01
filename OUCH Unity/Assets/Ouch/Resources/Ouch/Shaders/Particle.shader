// Smoke, fire, sparks, spray, aiming dots. One blend state does both normal and
// additive drawing: _Add fades out how much of the background is hidden. Smoke, spray and
// confetti are lit by the sun and the baked light around them (_Lit).
Shader "Ouch/Particle"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _Add ("Additive", Float) = 0
        _Lit ("Takes the light around it", Float) = 0
        _Cull ("Cull", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent+50" "IgnoreProjector"="True" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off Blend One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "OuchCommon.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                float4 _Tint;
                float _Add, _Cull, _Lit;
            CBUFFER_END
            struct In { float4 position : POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; };
            struct V2F { float4 clip : SV_POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; float fog : TEXCOORD1; };
            V2F Vert(In v)
            {
                V2F o; float3 w = TransformObjectToWorld(v.position.xyz);
                o.clip = TransformWorldToHClip(w); o.uv = v.uv; o.fog = OuchFogAmount(w) * (1.0 - _OuchStudio);
                float4 around = OuchProbe(w, float3(0.0, 1.0, 0.0));
                float3 light = OuchUnpack(around.rgb) + _OuchSunCol.rgb * (0.42 * around.a) + lerp(0.22, 0.06, _OuchNight);
                o.color = v.color * _Tint; if (_Lit * (1.0 - _OuchStudio) > 0.0) o.color.rgb *= light * _Lit; return o;
            }
            float4 Frag(V2F i) : SV_Target
            {
                float4 c = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv) * i.color;
                float3 lit = lerp(c.rgb, _OuchFogCol.rgb, i.fog * (1.0 - _Add)) * c.a * lerp(1.0, 1.0 - i.fog, _Add);
                return float4(lit, c.a * (1.0 - _Add));
            }
            ENDHLSL
        }
    }
}

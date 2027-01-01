// Gradient sky with a sun and drifting clouds by day, stars and a moon by night.
Shader "Ouch/Sky"
{
    Properties
    {
        _CloudTex ("Clouds", 2D) = "black" {}
        _Top ("Top", Vector) = (0.1,0.3,0.7,1)
        _Mid ("Middle", Vector) = (0.5,0.7,0.9,1)
        _Low ("Horizon", Vector) = (0.9,0.9,0.9,1)
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Background" "Queue"="Background" "PreviewType"="Skybox" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "OuchCommon.hlsl"
            TEXTURE2D(_CloudTex); SAMPLER(sampler_CloudTex);
            CBUFFER_START(UnityPerMaterial)
                float4 _CloudTex_ST;
                float4 _Top, _Mid, _Low;
            CBUFFER_END
            struct V2F { float4 clip : SV_POSITION; float3 dir : TEXCOORD0; };
            V2F Vert(float4 p : POSITION)
            {
                V2F o; o.clip = TransformWorldToHClip(TransformObjectToWorld(p.xyz)); o.dir = p.xyz;
            #if UNITY_REVERSED_Z
                o.clip.z = o.clip.w * 0.000001;
            #else
                o.clip.z = o.clip.w * 0.999999;
            #endif
                return o;
            }
            float Hash(float3 p) { p = frac(p * 0.3183099 + 0.1); p *= 17.0; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            float4 Frag(V2F i) : SV_Target
            {
                float3 d = normalize(i.dir);
                float up = saturate(d.y);
                float3 c = lerp(_Low.rgb, _Mid.rgb, smoothstep(0.0, 0.22, up));
                c = lerp(c, _Top.rgb, smoothstep(0.12, 0.85, up));
                float s = saturate(dot(d, _OuchSunDir.xyz));
                float2 uv = d.xz / (up + 0.12);
                float t = _Time.y;
                float a = SAMPLE_TEXTURE2D(_CloudTex, sampler_CloudTex, uv * 0.115 + t * 0.0011).r;
                float b = SAMPLE_TEXTURE2D(_CloudTex, sampler_CloudTex, uv * 0.31 - t * 0.0017).r;
                float cloud = smoothstep(0.52, 0.84, a * 0.72 + b * 0.36) * smoothstep(0.02, 0.22, d.y);
                if (_OuchNight > 0.5)
                {
                    float3 q = d * 160.0; float3 cell = floor(q); float h = Hash(cell);
                    float star = step(0.9925, h) * saturate(1.0 - length(frac(q) - 0.5) * 3.2) * (0.55 + 0.45 * sin(t * 2.0 + h * 900.0));
                    float moon = smoothstep(0.99925, 0.9995, s);
                    float3 m = float3(0.95, 0.96, 1.0) * (1.5 + 0.35 * SAMPLE_TEXTURE2D(_CloudTex, sampler_CloudTex, d.xz * 14.0).r);
                    c += star * 1.3 * smoothstep(0.02, 0.3, d.y) * (1.0 - cloud);
                    c = lerp(c, m, moon) + float3(0.35, 0.45, 0.75) * (pow(s, 90.0) * 0.35 + pow(s, 8.0) * 0.06);
                    c = lerp(c, _Low.rgb * 1.35, cloud * 0.42 * (1.0 - moon));
                }
                else
                {
                    float3 lit = lerp(float3(0.80, 0.85, 0.93), float3(1.12, 1.08, 1.02), saturate(a * 1.5 - 0.35 + pow(s, 6.0) * 0.4));
                    c = lerp(c, lit, cloud * 0.86);
                    c += _OuchSunCol.rgb * (smoothstep(0.9994, 0.9998, s) * 6.0 + pow(s, 420.0) * 0.5 + pow(s, 24.0) * 0.10);
                }
                c = lerp(c, _OuchFogCol.rgb, smoothstep(0.05, -0.04, d.y));
                return float4(c, 1.0);
            }
            ENDHLSL
        }
    }
}

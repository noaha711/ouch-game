// Hair made of combed strands: thin strips with real gaps and soft tips, and a shine that runs along the hairs and
// wanders when the head turns. Same painted light as the flyers themselves. Edges are smoothed by MSAA (alpha to coverage).
Shader "Ouch/Hair"
{
    Properties
    {
        _MainTex ("Strands: brightness, roundness, number, cover", 2D) = "white" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _Shine ("Shine: sharp, soft, tightness, shift", Vector) = (0.5, 0.6, 60, 0.06)
        _Body ("Strand contrast, root shade, edge light, sway", Vector) = (1, 1, 1, 0.004)
        _Wind ("Air rushing past", Float) = 0
        _Studio ("Studio light", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="TransparentCutout" "Queue"="AlphaTest" }
        HLSLINCLUDE
        #pragma target 3.5
        #include "OuchCommon.hlsl"
        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            float4 _Tint, _Shine, _Body;
            float _Wind, _Studio;
        CBUFFER_END
        // tint: colour and how much light reaches this spot; hair: along (0 root, 1 tip), a number of its own, how freely it moves, gloss
        struct In { float4 position : POSITION; float3 normal : NORMAL; float4 tangent : TANGENT; float2 uv : TEXCOORD0; float4 tint : TEXCOORD1; float4 hair : TEXCOORD2; };
        struct Thin { float4 clip : SV_POSITION; float2 uv : TEXCOORD0; float3 normal : TEXCOORD1; };
        float3 _LightDirection;
        float _OuchHard; // 1 when the project draws without MSAA: then the edges are cut instead of softened
        // loose ends tremble a little, more in the rush of a flight
        float3 Sway(float3 p, float4 hair)
        {
            float t = _Time.y, a = hair.z * hair.x * hair.x * (_Body.w + _Wind * 0.018), k = hair.y * 6.2831853;
            return p + float3(sin(t * (2.1 + _Wind * 19.0) + k + p.y * 9.0), 0.35 * sin(t * (2.9 + _Wind * 23.0) + k * 2.0 + p.x * 11.0), sin(t * (1.7 + _Wind * 21.0) + k * 1.7 + p.y * 7.0)) * a;
        }
        // Small on the screen the hairs would thin out; what the mip maps lose is given back, then the edge is made one pixel wide.
        float Cover(float a, float2 uv)
        {
            float2 x = ddx(uv) * 1024.0, y = ddy(uv) * 1024.0; float lod = max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)) + 1e-6));
            float hard = saturate((a * (1.0 + lod * 0.28) - 0.42) / max(fwidth(a), 0.08) + 0.5);
            // The single hairs of a short beard (seventh column) stay single: further away they turn into a thin veil, not into patches.
            float single = step(abs(uv.x * 8.0 - 6.5), 0.5); return lerp(hard, saturate(a * 1.2), single * saturate(lod * 1.5 - 0.5));
        }
        ENDHLSL
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            AlphaToMask On
            ColorMask RGB // the cover only shapes the edges; the face cam's picture stays solid
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            struct V2F { float4 clip : SV_POSITION; float2 uv : TEXCOORD0; float3 world : TEXCOORD1; float3 normal : TEXCOORD2; float4 tangent : TEXCOORD3; float4 light : TEXCOORD4; float4 tint : TEXCOORD5; float4 hair : TEXCOORD6; };
            V2F Vert(In v)
            {
                V2F o; o.world = Sway(TransformObjectToWorld(v.position.xyz), v.hair); o.clip = TransformWorldToHClip(o.world); o.uv = v.uv;
                o.normal = TransformObjectToWorldNormal(v.normal); o.tangent = float4(TransformObjectToWorldDir(v.tangent.xyz), v.tangent.w); o.tint = v.tint; o.hair = v.hair;
                float4 p = OuchProbe(o.world + o.normal * 0.2, o.normal); o.light = float4(OuchUnpack(p.rgb), p.a); return o;
            }
            float3 Undo(float3 c) // as in Flyer.shader: what must go in so that the grade gives back exactly this colour
            {
                if (_GradeFit.y < 0.5) return c;
                float m = max(c.r, max(c.g, c.b)); if (m > 0.80) c *= (0.985 - 0.185 * exp((0.80 - m) * 3.2)) / m;
                float3 k = c * 0.76139 + 0.0666667, a = 0.2 * (1.0 - k), b = 0.29 * (0.24 - k), d = 0.272 * (0.02 - k * 0.3);
                c = (-b + sqrt(max(b * b - 4.0 * a * d, 0.0))) / (2.0 * a) * 0.76139;
                float l = dot(c, float3(0.2126729, 0.7151522, 0.0721750)); c = max(l + (c - l) * _GradeFit.z, 0.0);
                return min(0.18 * pow(c * 5.555556 + 0.0001, float3(0.909, 0.909, 0.909)) * _GradeFit.x, 2.2);
            }
            // light that glances off round hairs: bright where the lamp, the eye and the hair stand square to each other
            float Glance(float3 t, float3 h, float power) { float c = dot(t, h), s = sqrt(saturate(1.0 - c * c)); return smoothstep(-1.0, 0.0, c) * pow(s, power); }
            float3 Lit(float3 n, float3 t, float3 v, float3 l, float3 albedo, float4 s, float gloss, float lit, float low)
            {
                float d = saturate((dot(n, l) + 0.55) / 1.55); d = d * d * (3.0 - 2.0 * d) * lit;
                float3 h = normalize(l + v), c = albedo * lerp(float3(0.38, 0.31, 0.40) * low, float3(1.06, 1.06, 1.06), d);
                float j = (s.b - 0.5) * 0.16, face = saturate(dot(n, l) * 1.4 + 0.35) * lit;
                float a = Glance(normalize(t + n * (_Shine.w + j)), h, _Shine.z), b = Glance(normalize(t + n * (_Shine.w - 0.16 + j * 1.5)), h, _Shine.z * 0.22);
                float glint = 0.35 + 1.3 * s.r * s.r;
                c += (a * _Shine.x * gloss * glint * (albedo * 1.9 + 0.15) + b * _Shine.y * glint * (albedo * 2.9 + 0.012)) * face;
                return c;
            }
            float4 Frag(V2F i) : SV_Target
            {
                float4 s = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv); float cover = Cover(s.a, i.uv); clip(cover - lerp(0.02, 0.5, _OuchHard));
                float3 n = normalize(i.normal), v = normalize(_WorldSpaceCameraPos.xyz - i.world), t = normalize(i.tangent.xyz);
                if (dot(n, v) < -0.2) n = -n;
                float3 side = cross(n, t) * i.tangent.w; n = normalize(n + side * ((s.g - 0.5) * 0.9 * _Body.x));
                float lum = lerp(1.0, 0.36 + 1.28 * s.r, _Body.x), open = lerp(1.0, i.tint.a, _Body.y);
                float3 albedo = i.tint.rgb * _Tint.rgb * lum; albedo *= lerp(float3(0.34, 0.24, 0.26), float3(1.0, 1.0, 1.0), open);
                float gloss = i.hair.w * open, nv = saturate(dot(n, v)), rim = (1.0 - nv) * (1.0 - nv) * (1.0 - nv) * open * _Body.z;
                if (_OuchStudio + _Studio > 0.5)
                {
                    float3 right = UNITY_MATRIX_V[0].xyz, up = UNITY_MATRIX_V[1].xyz, near = UNITY_MATRIX_V[2].xyz;
                    float3 c = Lit(n, t, v, normalize(right * -0.42 + up * 0.62 + near * 0.66), albedo, s, gloss, 1.0, 0.95) * float3(1.0, 0.98, 0.96);
                    c += albedo * lerp(float3(0.06, 0.05, 0.07), float3(0.15, 0.16, 0.21), n.y * 0.5 + 0.5);
                    float3 hr = normalize(normalize(right * 0.75 + up * 0.55 - near * 0.15) + v); c += Glance(normalize(t + n * (_Shine.w + (s.b - 0.5) * 0.2)), hr, _Shine.z * 0.5) * (albedo * 1.2 + 0.03) * float3(0.50, 0.58, 0.72) * (0.55 * gloss);
                    c += rim * saturate(dot(n, normalize(right * -0.80 + up * 0.35 - near * 0.45)) * 0.6 + 0.55) * (albedo * 2.6 + 0.02) * float3(0.80, 0.72, 0.78);
                    c += rim * saturate(dot(n, normalize(right * 0.85 + up * 0.25 - near * 0.45)) * 0.6 + 0.40) * (albedo * 2.0 + 0.02) * float3(0.42, 0.50, 0.62);
                    return float4(Undo(c), cover);
                }
                float shadow = OuchShadow(i.world + n * 0.02, 1.0);
                float3 bounce = max(i.light.rgb, float3(0.10, 0.10, 0.12) * lerp(1.0, 0.8, _OuchNight)) * 1.06;
                float3 c = Lit(n, t, v, _OuchSunDir.xyz, albedo, s, gloss, lerp(0.12, 1.0, shadow), 0.46) * _OuchSunCol.rgb;
                c += albedo * (bounce + OuchFlash(i.world, n)) * lerp(0.55, 1.0, open);
                c += OuchSky(reflect(-v, n)) * (albedo + 0.01) * (0.10 * gloss);
                c += (OuchSky(n) * 0.6 + _OuchSunCol.rgb * 0.10) * rim * (0.34 + 0.2 * _OuchNight) * (0.55 + 0.45 * n.y) * (albedo * 2.2 + 0.03);
                c *= lerp(0.64, 0.86, _OuchNight); // full sun would bleach it: brown stays brown
                c += albedo * (_OuchFill * (0.30 + 0.70 * nv) * lerp(0.5, 1.0, open));
                float grey = dot(c, float3(0.2126729, 0.7151522, 0.0721750)); c = max(grey + (c - grey) * 0.90, 0.0) * lerp(0.80, 1.0, _OuchNight);
                float peak = max(c.r, max(c.g, c.b)), top = 1.5 * _GradeFit.x;
                if (_GradeFit.y > 0.5 && peak > top * 0.5) c *= top * (1.0 - 0.5 * exp(1.0 - peak / (top * 0.5))) / peak;
                return float4(OuchApplyFog(c, i.world), cover);
            }
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ZTest LEqual ColorMask 0 Cull Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            Thin Vert(In v)
            {
                Thin o; o.normal = TransformObjectToWorldNormal(v.normal); o.uv = v.uv;
                float4 p = TransformWorldToHClip(ApplyShadowBias(Sway(TransformObjectToWorld(v.position.xyz), v.hair), o.normal, _LightDirection));
            #if UNITY_REVERSED_Z
                p.z = min(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
            #else
                p.z = max(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
            #endif
                o.clip = p; return o;
            }
            float4 Frag(Thin i) : SV_Target { clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - 0.4); return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On ColorMask R Cull Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            Thin Vert(In v) { Thin o; o.normal = TransformObjectToWorldNormal(v.normal); o.uv = v.uv; o.clip = TransformWorldToHClip(Sway(TransformObjectToWorld(v.position.xyz), v.hair)); return o; }
            float4 Frag(Thin i) : SV_Target { clip(Cover(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a, i.uv) - 0.5); return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On Cull Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            Thin Vert(In v) { Thin o; o.normal = TransformObjectToWorldNormal(v.normal); o.uv = v.uv; o.clip = TransformWorldToHClip(Sway(TransformObjectToWorld(v.position.xyz), v.hair)); return o; }
            float4 Frag(Thin i) : SV_Target { clip(Cover(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a, i.uv) - 0.5); return float4(normalize(i.normal), 0.0); }
            ENDHLSL
        }
    }
}

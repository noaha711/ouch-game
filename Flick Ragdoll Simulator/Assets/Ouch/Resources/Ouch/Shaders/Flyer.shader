// The flyers and the crowd, lit like a painting: the colour map carries the brushwork, the light only turns it.
// One soft warm lamp, coloured shadows instead of black ones, a gentle bright edge. Cheap enough for any phone.
Shader "Ouch/Flyer"
{
    Properties
    {
        _MainTex ("Colour", 2D) = "white" {}
        _NormalTex ("Normal xy, gloss, metal", 2D) = "gray" {}
        _FaceTex ("Face and eyes", 2D) = "white" {}
        _NormalStrength ("Detail strength", Float) = 0
        _Tint ("Tint", Color) = (1,1,1,1)
        _Studio ("Studio light", Float) = 0
        _Surfaces ("Close-up surfaces", 2DArray) = "" {}
        _Close ("Close-up strength", Float) = 0
        _EyeL ("Left eye at rest, size", Vector) = (0,0,0,0)
        _EyeR ("Right eye at rest, size", Vector) = (0,0,0,0)
        _Lines ("Forehead, frown, laugh, nose lines", Vector) = (0,0,0,0)
        _Marks ("Black eye, side, scrapes, flush", Vector) = (0,1,0,0)
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
        HLSLINCLUDE
        #pragma target 3.5
        #include "OuchCommon.hlsl"
        TEXTURE2D(_MainTex);   SAMPLER(sampler_MainTex);
        TEXTURE2D(_NormalTex); SAMPLER(sampler_NormalTex);
        TEXTURE2D(_FaceTex);
        TEXTURE2D_ARRAY(_Surfaces); SAMPLER(sampler_Surfaces);
        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            float4 _Tint, _EyeL, _EyeR, _Lines, _Marks;
            float _NormalStrength, _Studio, _Close;
        CBUFFER_END
        struct In { float4 position : POSITION; float3 normal : NORMAL; float4 tangent : TANGENT; float2 uv : TEXCOORD0; float4 rest : TEXCOORD1; float4 restn : TEXCOORD2; };
        struct Thin { float4 clip : SV_POSITION; float3 normal : TEXCOORD0; };
        float3 _LightDirection;
        ENDHLSL
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            struct V2F { float4 clip : SV_POSITION; float2 uv : TEXCOORD0; float3 world : TEXCOORD1; float3 normal : TEXCOORD2; float4 tangent : TEXCOORD3; float4 light : TEXCOORD4; float4 rest : TEXCOORD5; float4 restn : TEXCOORD6; };
            V2F Vert(In v)
            {
                V2F o; o.world = TransformObjectToWorld(v.position.xyz); o.clip = TransformWorldToHClip(o.world); o.uv = v.uv;
                o.normal = TransformObjectToWorldNormal(v.normal); o.tangent = float4(TransformObjectToWorldDir(v.tangent.xyz), v.tangent.w); o.rest = v.rest; o.restn = v.restn;
                float4 p = OuchProbe(o.world + o.normal * 0.2, o.normal); o.light = float4(OuchUnpack(p.rgb), p.a); return o;
            }
            // One lamp on a painted surface. low: how much of it reaches the side turned away.
            float3 Paint(float3 n, float3 v, float3 l, float3 albedo, float gloss, float metal, float skin, float lit, float low)
            {
                float d = saturate((dot(n, l) + 0.5) / 1.5); d = d * d * (3.0 - 2.0 * d) * lit;
                float3 shade = lerp(float3(0.50, 0.44, 0.60), float3(0.66, 0.40, 0.33), skin) * low;
                float power = exp2(2.0 + gloss * 7.5), s = pow(saturate(dot(n, normalize(v + l))), power) * (power * 0.03 + 0.2) * 0.2 * gloss * lit;
                return albedo * lerp(shade, float3(1.0, 1.0, 1.0), d) + min(s, 4.0) * lerp(saturate(albedo * 2.2 + 0.1), albedo * 3.0, metal);
            }
            // What must go in so that the grade at the end of the frame gives back exactly this colour.
            float3 Undo(float3 c)
            {
                if (_GradeFit.y < 0.5) return c;
                float m = max(c.r, max(c.g, c.b)); if (m > 0.80) c *= (0.985 - 0.185 * exp((0.80 - m) * 3.2)) / m; // bright spots keep their hue and level off just under white
                float3 k = c * 0.76139 + 0.0666667, a = 0.2 * (1.0 - k), b = 0.29 * (0.24 - k), d = 0.272 * (0.02 - k * 0.3);
                c = (-b + sqrt(max(b * b - 4.0 * a * d, 0.0))) / (2.0 * a) * 0.76139;
                float l = dot(c, float3(0.2126729, 0.7151522, 0.0721750)); c = max(l + (c - l) * _GradeFit.z, 0.0);
                return min(0.18 * pow(c * 5.555556 + 0.0001, float3(0.909, 0.909, 0.909)) * _GradeFit.x, 2.2); // below the point where things start to glow
            }
            float Bump(float x, float w) { x /= w; return exp(-x * x); }
            // What a face does to its skin. q: across and up from between the eyes, one eye distance = 1.
            // Returns how deep the lines are, and colours the skin.
            float Wear(float2 q, inout float3 albedo)
            {
                float ax = abs(q.x), lines = 0.0, grain = 0.5 + 0.5 * sin(q.x * 61.0 + 7.0 * sin(q.y * 23.0)) * sin(q.y * 53.0 + 5.0 * sin(q.x * 31.0));
                float arch = q.y + ax * ax * 0.10 - 0.012 * sin(q.x * 9.0);
                lines += _Lines.x * (Bump(arch - 0.60, 0.013) * 0.8 + Bump(arch - 0.70, 0.014) + Bump(arch - 0.80, 0.013) * 0.7) * smoothstep(0.60, 0.25, ax);
                lines += _Lines.y * Bump(ax - 0.075 - (q.y - 0.3) * 0.05, 0.013) * smoothstep(0.12, 0.24, q.y) * smoothstep(0.52, 0.38, q.y) * 1.2;
                float2 c = float2(ax - 0.80, q.y - 0.02); float ray = c.y / max(c.x, 0.02);
                lines += _Lines.z * (Bump(ray - 0.55, 0.13) + Bump(ray, 0.12) + Bump(ray + 0.55, 0.13)) * smoothstep(0.05, 0.10, c.x) * smoothstep(0.27, 0.16, c.x) * 0.55;
                lines += _Lines.w * (Bump(q.y - 0.02 + ax * 0.5, 0.013) + Bump(q.y + 0.05 + ax * 0.5, 0.012)) * smoothstep(0.12, 0.05, ax) * 0.45;
                albedo *= lerp(float3(1.0, 1.0, 1.0), float3(0.70, 0.48, 0.42), saturate(lines) * 0.45);
                float hot = Bump(ax - 0.55, 0.24) * Bump(q.y + 0.42, 0.22) + Bump(ax, 0.12) * Bump(q.y + 0.42, 0.12) + 0.35 * smoothstep(0.35, 0.8, q.y);
                albedo *= lerp(float3(1.0, 1.0, 1.0), float3(1.10, 0.66, 0.60), saturate(hot) * _Marks.w * 0.75);
                float2 e = float2(q.x * _Marks.y - 0.5, q.y + 0.03); float ring = length(e * float2(1.0, 1.18)), eye = smoothstep(0.50, 0.30, ring + (grain - 0.5) * 0.07) * _Marks.x;
                albedo = lerp(albedo, albedo * float3(0.42, 0.26, 0.44) + float3(0.02, 0.0, 0.03), eye * 0.80 * (0.75 + 0.25 * grain));
                albedo = lerp(albedo, albedo * float3(1.02, 0.92, 0.45), smoothstep(0.62, 0.50, ring) * smoothstep(0.42, 0.52, ring) * _Marks.x * 0.55);
                float2 s = float2(q.x * -_Marks.y - 0.62, q.y + 0.42); s = float2(s.x * 0.86 + s.y * 0.5, s.y * 0.86 - s.x * 0.5);
                float cut = (Bump(s.y - 0.055, 0.010) + Bump(s.y, 0.013) + Bump(s.y + 0.05, 0.009)) * smoothstep(0.17, 0.10, abs(s.x + 0.03 * sin(s.y * 70.0))) + Bump(q.x * _Marks.y + 0.18, 0.010) * smoothstep(0.62, 0.66, q.y) * smoothstep(0.84, 0.78, q.y);
                albedo = lerp(albedo, float3(0.34, 0.035, 0.03), saturate(cut * (0.55 + 0.6 * grain)) * _Marks.z * 0.9); albedo *= lerp(float3(1.0, 1.0, 1.0), float3(1.05, 0.70, 0.66), Bump(length(s * float2(1.0, 1.6)), 0.17) * _Marks.z * 0.7);
                return lines;
            }
            // How much the face shines: eyes most, then lips and the tip of the nose. The face picture is laid out the same for everyone.
            float FaceGloss(float2 uv, float layer)
            {
                float2 lip = (uv - float2(0.3838, 0.3770)) / float2(0.128, 0.047), nose = (uv - float2(0.3838, 0.5319)) / float2(0.060, 0.050);
                return lerp(0.92, 0.30 + 0.34 * smoothstep(1.0, 0.75, length(lip)) + 0.12 * smoothstep(1.0, 0.2, length(nose)), step(0.5, layer));
            }
            // Long hair is a solid with every hair painted on it. It takes the light the way the single strands of Hair.shader do.
            float Glance(float3 t, float3 h, float power) { float c = dot(t, h), s = sqrt(saturate(1.0 - c * c)); return smoothstep(-1.0, 0.0, c) * pow(s, power); }
            float3 Combed(float3 n, float3 t, float3 v, float3 l, float3 albedo, float streak, float open, float lit, float low)
            {
                float d = saturate((dot(n, l) + 0.55) / 1.55); d = d * d * (3.0 - 2.0 * d) * lit;
                float3 h = normalize(l + v), c = albedo * lerp(float3(0.38, 0.31, 0.40) * low, float3(1.06, 1.06, 1.06), d);
                float j = (streak - 0.5) * 0.15, fair = saturate(dot(albedo, float3(0.2126729, 0.7151522, 0.0721750)) * 1.7); // fair hair shines less: its colour stays
                float face = saturate(dot(n, l) * 1.4 + 0.35) * lit * open * (0.45 + 1.1 * streak * streak) * (1.0 - 0.68 * fair);
                float a = Glance(normalize(t + n * (0.05 + j)), h, 60.0), b = Glance(normalize(t + n * (j * 1.5 - 0.11)), h, 13.0);
                return c + (a * 0.9 * (albedo * 1.9 + 0.15) + b * 1.05 * (albedo * 2.9 + 0.012)) * face;
            }
            float4 Frag(V2F i) : SV_Target
            {
                float layer = floor(i.rest.w + 0.5), sheet = step(31.5, layer); layer -= sheet * 32.0; // the face and the eyes have a picture of their own
                float3 albedo = lerp(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb, SAMPLE_TEXTURE2D(_FaceTex, sampler_MainTex, i.uv).rgb, sheet) * _Tint.rgb;
                float3 n = normalize(i.normal), along = float3(0.0, 1.0, 0.0); float gloss = 0.3, metal = 0.0, skin = 0.0, hair = 0.0, fuzz = 0.0;
                float3 v = normalize(_WorldSpaceCameraPos.xyz - i.world); if (dot(n, v) < -0.25) n = -n; // the inside of hair and cloth is lit too
                if (_NormalStrength > 0.0)
                {
                    float4 m = SAMPLE_TEXTURE2D(_NormalTex, sampler_NormalTex, i.uv); m = lerp(m, float4(0.5, 0.5, FaceGloss(i.uv, layer), 0.0), sheet); float2 xy = (m.xy * 2.0 - 1.0) * (_NormalStrength * 0.6);
                    float3 t = normalize(i.tangent.xyz - n * dot(i.tangent.xyz, n)), b = cross(n, t) * i.tangent.w; along = b;
                    n = normalize(n * sqrt(saturate(1.0 - dot(xy, xy))) + t * xy.x + b * xy.y); gloss = m.z; metal = m.w;
                    skin = step(0.5, layer) * step(layer, 1.5); hair = step(10.5, layer) * step(layer, 11.5); fuzz = step(1.5, layer) * step(layer, 3.5) + step(4.5, layer) * step(layer, 6.5) + step(8.5, layer) * step(layer, 9.5);
                    float3 rx = ddx(i.rest.xyz), ry = ddy(i.rest.xyz); float wide = max(dot(rx, rx), dot(ry, ry));
                    if (layer > 16.5) layer -= 16.0;
                    if (_Close > 0.0 && layer > 0.5 && wide < 0.09 && skin * (1.0 - sheet) + hair < 0.5) // pores on the face picture; other skin and hair are painted
                    {
                        // cloth weave, leather grain, pores: laid on in the rest pose, so they never swim
                        float3 rn = normalize(i.restn.xyz), a = rn * rn; a = a * a * a; a /= a.x + a.y + a.z; float k = layer - 1.0;
                        float4 sx = SAMPLE_TEXTURE2D_ARRAY(_Surfaces, sampler_Surfaces, i.rest.zy, k), sy = SAMPLE_TEXTURE2D_ARRAY(_Surfaces, sampler_Surfaces, i.rest.xz, k), sz = SAMPLE_TEXTURE2D_ARRAY(_Surfaces, sampler_Surfaces, i.rest.xy, k);
                        float4 s = sx * a.x + sy * a.y + sz * a.z; float fade = _Close * (1.0 - smoothstep(0.02, 0.09, wide)) * lerp(0.38, 0.16, skin);
                        float3 g = float3(0.0, sx.g - 0.5, sx.r - 0.5) * a.x + float3(sy.r - 0.5, 0.0, sy.g - 0.5) * a.y + float3(sz.r - 0.5, sz.g - 0.5, 0.0) * a.z;
                        float3 wx = ddx(i.world), wy = ddy(i.world); float det = dot(rx, cross(ry, rn));
                        float3 w = (wx * dot(g, cross(ry, rn)) + wy * dot(g, cross(rn, rx))) * (det < 0.0 ? -1.0 : 1.0);
                        float size = length(w); if (size > 1e-9) n = normalize(n + w * (length(g) * 1.7 * fade / size));
                        albedo *= lerp(1.0, s.b * 2.0, fade * 0.85); gloss = saturate(gloss + (s.a - 0.5) * fade * 0.5);
                    }
                }
                if (skin > 0.5 && _EyeL.w > 0.0)
                {
                    float3 p = i.rest.xyz * 0.022, mid = (_EyeL.xyz + _EyeR.xyz) * 0.5; float gap = max(0.02, abs(_EyeL.x - _EyeR.x)); float2 q = float2((p.x - mid.x) * sign(_EyeL.x - _EyeR.x), p.y - mid.y) / gap;
                    if (p.z > mid.z - gap * 0.8 && abs(q.y) < 1.2 && abs(q.x) < 1.3)
                    {
                        float lines = Wear(q, albedo); float dx = ddx(lines), dy = ddy(lines); float3 wx = ddx(i.world), wy = ddy(i.world), a = cross(wy, n), b = cross(n, wx); float det = dot(wx, a);
                        n = normalize(n * abs(det) + (a * dx + b * dy) * (gap * 0.007 * (det < 0.0 ? -1.0 : 1.0)));
                    }
                }
                float combed = hair * sheet, open = i.restn.w, streak = i.uv.x * 640.0; // long hair: neighbouring hairs catch the light at slightly different places
                float2 hash = frac(sin(float2(floor(streak), floor(streak) + 1.0) * 12.9898) * 43758.5453); float calm = saturate(fwidth(i.uv.x) * 900.0 - 0.3); streak = lerp(lerp(hash.x, hash.y, smoothstep(0.0, 1.0, frac(streak))), 0.5, calm); // too fine to see: no flicker
                if (combed > 0.5) albedo *= lerp(float3(0.34, 0.24, 0.26), float3(1.0, 1.0, 1.0), open);
                float ao = lerp(1.0, i.restn.w, _Close * (1.0 - hair * 0.45)), warm = max(skin, hair * 0.5), nv = saturate(dot(n, v)), rim = (1.0 - nv) * (1.0 - nv) * (1.0 - nv) * ao * ao;
                float3 deep = ao + (1.0 - ao) * float3(0.30, 0.16, 0.16) * (0.4 + 0.6 * warm); // creases go warm, not black. Hair has its shadows painted in, so it takes less of the lamp's
                if (_OuchStudio + _Studio > 0.5)
                {
                    // gallery and title: the lamp is fixed to the camera, so every flyer looks like its picture
                    float3 right = UNITY_MATRIX_V[0].xyz, up = UNITY_MATRIX_V[1].xyz, near = UNITY_MATRIX_V[2].xyz;
                    float3 c = Paint(n, v, normalize(right * -0.42 + up * 0.52 + near * 0.74), albedo, gloss, metal, warm, 1.0, 1.0 + hair * 0.4) * float3(0.97, 0.955, 0.94);
                    c += albedo * lerp(float3(0.10, 0.09, 0.11), float3(0.20, 0.21, 0.26), n.y * 0.5 + 0.5);
                    c *= deep;
                    c += rim * saturate(dot(n, normalize(right * -0.80 + up * 0.35 - near * 0.45)) * 0.6 + 0.55) * lerp(albedo * 0.9 + 0.10, albedo * 2.3 + 0.012, hair) * float3(0.78, 0.70, 0.78);
                    c += rim * saturate(dot(n, normalize(right * 0.85 + up * 0.25 - near * 0.45)) * 0.6 + 0.40) * lerp(albedo * 0.8 + 0.05, albedo * 1.8 + 0.012, hair) * float3(0.40, 0.46, 0.55);
                    c += albedo * metal * ao * gloss * gloss * (0.25 + 0.7 * saturate(reflect(-v, n).y));
                    if (combed > 0.5)
                    {
                        float edge = (1.0 - nv) * (1.0 - nv) * (1.0 - nv) * open;
                        c = Combed(n, along, v, normalize(right * -0.42 + up * 0.62 + near * 0.66), albedo, streak, open, 1.0, 0.95) * float3(1.0, 0.98, 0.96);
                        c += albedo * lerp(float3(0.06, 0.05, 0.07), float3(0.15, 0.16, 0.21), n.y * 0.5 + 0.5);
                        c += edge * saturate(dot(n, normalize(right * -0.80 + up * 0.35 - near * 0.45)) * 0.6 + 0.55) * (albedo * 2.6 + 0.02) * float3(0.80, 0.72, 0.78);
                        c += edge * saturate(dot(n, normalize(right * 0.85 + up * 0.25 - near * 0.45)) * 0.6 + 0.40) * (albedo * 2.0 + 0.02) * float3(0.42, 0.50, 0.62);
                    }
                    return float4(Undo(c), 1.0);
                }
                float shadow = OuchShadow(i.world, 1.0);
                float3 bounce = max(i.light.rgb, float3(0.10, 0.10, 0.12) * lerp(1.0, 0.8, _OuchNight)) * 1.06;
                float3 c = Paint(n, v, _OuchSunDir.xyz, albedo, gloss, metal, warm, lerp(0.12, 1.0, shadow), 0.34 + hair * 0.14) * _OuchSunCol.rgb;
                c += albedo * (bounce + OuchFlash(i.world, n)); c *= deep;
                c += OuchSky(reflect(-v, n)) * lerp(float3(0.03, 0.03, 0.03), albedo, metal) * gloss * gloss * ao * lerp(0.4, 1.0, i.light.a);
                c += (OuchSky(n) * 0.6 + _OuchSunCol.rgb * 0.08) * rim * (0.30 + 0.2 * _OuchNight + 0.15 * fuzz) * (0.55 + 0.45 * n.y) * lerp(albedo * 0.8 + 0.2, albedo * 2.0 + 0.03, hair);
                if (combed > 0.5)
                {
                    float edge = (1.0 - nv) * (1.0 - nv) * (1.0 - nv) * open;
                    c = Combed(n, along, v, _OuchSunDir.xyz, albedo, streak, open, lerp(0.12, 1.0, shadow), 0.46) * _OuchSunCol.rgb;
                    c += albedo * (bounce + OuchFlash(i.world, n)) * lerp(0.55, 1.0, open) + OuchSky(reflect(-v, n)) * (albedo + 0.01) * (0.08 * open);
                    c += (OuchSky(n) * 0.6 + _OuchSunCol.rgb * 0.10) * edge * (0.34 + 0.2 * _OuchNight) * (0.55 + 0.45 * n.y) * (albedo * 2.2 + 0.03);
                    c *= lerp(0.64, 0.86, _OuchNight); // full sun would bleach it: brown stays brown
                }
                c += albedo * (_OuchFill * (0.30 + 0.70 * nv) * lerp(0.5, 1.0, ao));
                float grey = dot(c, float3(0.2126729, 0.7151522, 0.0721750)); c = max(grey + (c - grey) * 0.90, 0.0) * lerp(0.80, 1.0, _OuchNight); // the grade brings the rest back
                float peak = max(c.r, max(c.g, c.b)), top = 1.5 * _GradeFit.x; // full sun: skin stays skin and does not bleach
                if (_GradeFit.y > 0.5 && peak > top * 0.5) c *= top * (1.0 - 0.5 * exp(1.0 - peak / (top * 0.5))) / peak;
                return float4(OuchApplyFog(c, i.world), 1.0);
            }
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ZTest LEqual ColorMask 0
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            Thin Vert(In v)
            {
                Thin o; o.normal = TransformObjectToWorldNormal(v.normal);
                float4 p = TransformWorldToHClip(ApplyShadowBias(TransformObjectToWorld(v.position.xyz), o.normal, _LightDirection));
            #if UNITY_REVERSED_Z
                p.z = min(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
            #else
                p.z = max(p.z, p.w * UNITY_NEAR_CLIP_VALUE);
            #endif
                o.clip = p; return o;
            }
            float4 Frag(Thin i) : SV_Target { return 0; }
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
            Thin Vert(In v) { Thin o; o.normal = TransformObjectToWorldNormal(v.normal); o.clip = TransformWorldToHClip(TransformObjectToWorld(v.position.xyz)); return o; }
            float4 Frag(Thin i) : SV_Target { return 0; }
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
            Thin Vert(In v) { Thin o; o.normal = TransformObjectToWorldNormal(v.normal); o.clip = TransformWorldToHClip(TransformObjectToWorld(v.position.xyz)); return o; }
            float4 Frag(Thin i) : SV_Target { return float4(normalize(i.normal), 0.0); }
            ENDHLSL
        }
    }
}

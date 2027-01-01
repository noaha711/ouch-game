// Shop windows, windscreens, lampshades and anything else you can see through.
Shader "Ouch/Glass"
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
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent" "IgnoreProjector"="True" }
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull] ZWrite Off Blend One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex WorldVert
            #pragma fragment GlassFrag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #include "OuchWorldPass.hlsl"

            // Tinted glass and see-through plastic: reflections stay bright even where the pane is clear.
            float4 GlassFrag(WorldV2F i, float facing : VFACE) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(i);
                float4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                float3 n = normalize(i.normal) * (facing > 0.0 ? 1.0 : -1.0);
                float3 v = normalize(_WorldSpaceCameraPos.xyz - i.world);
                float3 albedo = t.rgb * i.color.rgb;
                float a = saturate(t.a * i.params.w * _Tint.a), gloss = max(i.color.a, 0.2), glow = i.params.x * 4.0;
                float shadow = OuchShadow(i.world, i.local.w), nl = saturate(dot(n, _OuchSunDir.xyz));
                float3 body = albedo * (_OuchSunCol.rgb * (nl * shadow * 0.75 + 0.1 * shadow) + i.light.rgb + OuchFlash(i.world, n)) * saturate(1.0 - glow) + albedo * glow;
                float fres = pow(1.0 - saturate(dot(n, v)), 4.0), shine = (0.05 + 0.75 * fres) * gloss * gloss;
                float3 h = normalize(v + _OuchSunDir.xyz);
                float spec = pow(saturate(dot(n, h)), 220.0) * 5.0 * gloss * shadow * step(glow, 0.5);
                float3 c = body * a + OuchSky(reflect(-v, n)) * shine * step(glow, 0.5) + _OuchSunCol.rgb * spec;
                float cover = saturate(a + shine);
                float fog = OuchFogAmount(i.world);
                return float4(lerp(c, _OuchFogCol.rgb * cover, fog), cover);
            }
            ENDHLSL
        }
    }
}

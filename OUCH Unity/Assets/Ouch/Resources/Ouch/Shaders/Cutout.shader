// Leaves, fences and other cut-out textures. All the work is in OuchWorldPass.hlsl.
Shader "Ouch/Cutout"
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
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="TransparentCutout" "Queue"="AlphaTest" }
        Cull [_Cull]
        HLSLINCLUDE
        #pragma target 3.5
        #pragma multi_compile_instancing
        ENDHLSL
        Pass
        {
            Name "Forward"
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex WorldVert
            #pragma fragment CutoutFrag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #include "OuchWorldPass.hlsl"
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ZTest LEqual ColorMask 0
            HLSLPROGRAM
            #pragma vertex ShadowVert
            #pragma fragment DepthCutFrag
            #include "OuchWorldPass.hlsl"
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On ColorMask R
            HLSLPROGRAM
            #pragma vertex DepthVert
            #pragma fragment DepthCutFrag
            #include "OuchWorldPass.hlsl"
            ENDHLSL
        }
        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            HLSLPROGRAM
            #pragma vertex DepthVert
            #pragma fragment NormalsFrag
            #include "OuchWorldPass.hlsl"
            ENDHLSL
        }
    }
}

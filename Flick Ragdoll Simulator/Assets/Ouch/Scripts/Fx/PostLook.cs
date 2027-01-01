// Bloom, filmic tone mapping and a gentle grade, set up in code so there is no
// profile asset to lose. Does nothing if the project is not running URP.
using UnityEngine;
using UnityEngine.Rendering;
#if OUCH_URP
using UnityEngine.Rendering.Universal;
#endif

namespace Ouch
{
    public static class PostLook
    {
        static readonly int IdFit = Shader.PropertyToID("_GradeFit"); static bool graded;
#pragma warning disable 0414 // only used with post processing
        static bool dark;
#pragma warning restore 0414
#if OUCH_URP
        static Bloom bloom; static ColorAdjustments grade; static Vignette vignette; static ChromaticAberration fringe;
#endif
        public static void Setup(Camera cam)
        {
#if OUCH_URP
            var data = cam.GetUniversalAdditionalCameraData(); data.renderPostProcessing = true; data.renderShadows = true; data.antialiasing = AntialiasingMode.None; data.dithering = true; graded = true;
            var pipe = UniversalRenderPipeline.asset; Shader.SetGlobalFloat("_OuchHard", pipe != null && pipe.msaaSampleCount < 2 ? 1f : 0f); // hair: soft edges need MSAA
            var go = new GameObject("Look"); go.transform.SetParent(cam.transform.parent, false); var v = go.AddComponent<Volume>(); v.isGlobal = true; v.priority = 10f; var p = ScriptableObject.CreateInstance<VolumeProfile>(); v.sharedProfile = p;
            bloom = p.Add<Bloom>(true); bloom.threshold.Override(1.05f); bloom.intensity.Override(0.55f); bloom.scatter.Override(0.62f);
            var tone = p.Add<Tonemapping>(true); tone.mode.Override(TonemappingMode.Neutral);
            grade = p.Add<ColorAdjustments>(true); grade.postExposure.Override(0.4f); grade.contrast.Override(10f); grade.saturation.Override(18f); grade.colorFilter.Override(Color.white); grade.hueShift.Override(0f);
            vignette = p.Add<Vignette>(true); vignette.intensity.Override(0.2f); vignette.smoothness.Override(0.45f); fringe = p.Add<ChromaticAberration>(true); fringe.intensity.Override(0f);
#endif
        }
        /// <summary>Title and gallery: only real lamps glow, never a white shirt.</summary>
        public static void Studio(bool on)
        {
#if OUCH_URP
            if (bloom == null) return; bloom.threshold.Override(on ? 2.0f : dark ? 0.85f : 1.05f); bloom.intensity.Override(on ? 0.6f : dark ? 1.15f : 0.5f);
#endif
        }
        public static void Level(bool night, float exposure)
        {
            dark = night;
            // the flyers are painted for the screen: their shader undoes this grade in the gallery, so a colour stays the colour that was painted
            Shader.SetGlobalVector(IdFit, new Vector4(1f / (Mathf.Max(0.1f, exposure) * Mathf.Pow(2f, night ? 0.3f : 0.4f)), graded ? 1f : 0f, 1f / (night ? 1.20f : 1.18f), 0f));
#if OUCH_URP
            if (bloom == null) return; bloom.threshold.Override(night ? 0.85f : 1.05f); bloom.intensity.Override(night ? 1.15f : 0.5f); grade.postExposure.Override(Mathf.Log(Mathf.Max(0.1f, exposure), 2f) + (night ? 0.3f : 0.4f)); grade.saturation.Override(night ? 20f : 18f); vignette.intensity.Override(night ? 0.27f : 0.2f);
#endif
        }
        // ---- keeps a phone at full speed by drawing slightly fewer pixels when it has to
#pragma warning disable 0169, 0414 // only used on the phone
        static float slow, seen, cap = 1f, scale = 1f;
#pragma warning restore 0169, 0414
        /// <summary>Call once at start. Modern phones have more pixels than anyone can see in a fast game.</summary>
        public static void FitScreen()
        {
#if OUCH_URP && !UNITY_EDITOR
            if (!Application.isMobilePlatform) return; cap = Mathf.Clamp(1080f / Mathf.Max(1, Mathf.Min(Screen.width, Screen.height)), 0.6f, 1f); if (OuchGame.LowPower) cap *= 0.8f; Scale(cap);
#endif
        }
        /// <summary>Every frame: two slow seconds in a row lower the resolution a step, ten easy ones raise it again.</summary>
        public static void Govern(float dt)
        {
#if OUCH_URP && !UNITY_EDITOR
            if (!Application.isMobilePlatform || dt > 0.2f) return; seen += dt; slow = Mathf.Lerp(slow <= 0f ? dt : slow, dt, 0.03f); if (slow > 0.0205f && seen > 2f && scale > 0.55f) { Scale(scale - 0.08f); seen = 0f; } else if (slow < 0.0175f && seen > 10f && scale < cap) { Scale(Mathf.Min(cap, scale + 0.05f)); seen = 0f; }
#endif
        }
        static void Scale(float s)
        {
            scale = s;
#if OUCH_URP
            var a = UniversalRenderPipeline.asset; if (a != null) a.renderScale = s;
#endif
        }
        /// <summary>Lens stress during slow motion and big hits.</summary>
        public static void Stress(float amount)
        {
#if OUCH_URP
            if (fringe == null) return; fringe.intensity.Override(Mathf.Clamp01(amount) * 0.7f); vignette.smoothness.Override(0.45f + amount * 0.2f);
#endif
        }
    }

    /// <summary>Gradient sky, sun glow, drifting clouds; stars and a moon at night.</summary>
    public sealed class Sky : MonoBehaviour
    {
        Transform cam;
        public static void Create(Transform parent, EnvData e, SpriteData[] sprites)
        {
            var go = new GameObject("Sky") { layer = Layers.Zone }; go.transform.SetParent(parent, false); var s = go.AddComponent<Sky>(); go.AddComponent<MeshFilter>().sharedMesh = Dome(); var r = go.AddComponent<MeshRenderer>(); r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; r.lightProbeUsage = LightProbeUsage.Off;
            var m = new Material(Assets.Shader("Sky")); m.SetTexture("_CloudTex", Assets.Tex("Fx/clouds")); m.SetVector("_Top", new Vector4(e.sky[0], e.sky[1], e.sky[2], 1f)); m.SetVector("_Mid", new Vector4(e.sky[3], e.sky[4], e.sky[5], 1f)); m.SetVector("_Low", new Vector4(e.sky[6], e.sky[7], e.sky[8], 1f)); r.sharedMaterial = m; go.transform.localScale = Vector3.one * 900f;
        }
        static Mesh Dome()
        {
            const int A = 32, B = 14; var v = new Vector3[(A + 1) * (B + 1)]; var t = new int[A * B * 6]; int k = 0;
            for (int j = 0; j <= B; j++) for (int i = 0; i <= A; i++) { float a = i * Mathf.PI * 2f / A, h = Mathf.Lerp(-0.25f, 1f, (float)j / B) * Mathf.PI * 0.5f; v[j * (A + 1) + i] = new Vector3(Mathf.Cos(h) * Mathf.Cos(a), Mathf.Sin(h), Mathf.Cos(h) * Mathf.Sin(a)); }
            for (int j = 0; j < B; j++) for (int i = 0; i < A; i++) { int a = j * (A + 1) + i, b = a + A + 1; t[k++] = a; t[k++] = a + 1; t[k++] = b; t[k++] = a + 1; t[k++] = b + 1; t[k++] = b; }
            var m = new Mesh { name = "OuchSky", vertices = v, triangles = t }; m.bounds = new Bounds(Vector3.zero, Vector3.one * 4f); return m;
        }
        void LateUpdate() { if (cam == null) { if (OuchGame.I == null || OuchGame.I.Rig == null) return; cam = OuchGame.I.Rig.transform; } transform.position = cam.position; }
    }
}

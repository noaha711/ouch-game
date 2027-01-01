// The flyer's face while he is thrown about: a second small camera that rides in front of his nose and
// draws into a window at the right edge, and on the results page. It only ever sees the flyer, so it costs next to nothing.
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;
#if OUCH_URP
using UnityEngine.Rendering.Universal;
#endif

namespace Ouch
{
    [DefaultExecutionOrder(40)]
    public sealed class FaceCam : MonoBehaviour
    {
        const float Rim = 5f, Lens = 28f; static readonly int IdStudio = Shader.PropertyToID("_OuchStudio"), IdFit = Shader.PropertyToID("_GradeFit"); Vector4 fit; float lamps;
        static readonly Color calm = new Color(0.09f, 0.26f, 0.46f), fast = new Color(0.62f, 0.20f, 0.05f), ouch = new Color(0.72f, 0.03f, 0.05f), rest = new Color(0.20f, 0.13f, 0.36f);
        // where the camera may stand when an arm or a leg is in front of the face (degrees: up or down, to the side; share of the distance)
        static readonly Vector3[] views =
        {
            new Vector3(-6f, 0f, 1f), new Vector3(-4f, 22f, 1f), new Vector3(-4f, -22f, 1f), new Vector3(-18f, 0f, 1f), new Vector3(15f, 0f, 1f), new Vector3(-16f, 28f, 1f), new Vector3(-16f, -28f, 1f), new Vector3(0f, 44f, 1f), new Vector3(0f, -44f, 1f), new Vector3(-30f, 0f, 1f),
            new Vector3(0f, 0f, 0.62f), new Vector3(0f, 24f, 0.62f), new Vector3(0f, -24f, 0.62f), new Vector3(-18f, 0f, 0.62f), new Vector3(15f, 0f, 0.62f), new Vector3(-10f, 46f, 0.62f), new Vector3(-10f, -46f, 0.62f)
        };
        OuchGame g; Camera cam; RenderTexture film; RectTransform box; Image line, dot; bool onPage; int view; float show, hit, placeY, reach = 1f; Quaternion turn = Quaternion.identity, aside = Quaternion.identity; Actor last;

        public static FaceCam Create(Transform parent, OuchGame game)
        {
            var go = new GameObject("Face camera"); go.transform.SetParent(parent, false); var f = go.AddComponent<FaceCam>(); f.g = game; var c = f.cam = go.AddComponent<Camera>();
            c.nearClipPlane = 0.05f; c.farClipPlane = 8f; c.fieldOfView = Lens; c.depth = -5f; c.clearFlags = CameraClearFlags.SolidColor; c.backgroundColor = calm; c.cullingMask = 1 << Layers.Flyer; c.allowMSAA = true; c.allowHDR = false; c.enabled = false;
#if OUCH_URP
            var d = c.GetUniversalAdditionalCameraData(); d.renderType = CameraRenderType.Base; d.renderPostProcessing = false; d.renderShadows = false; d.antialiasing = AntialiasingMode.None; d.requiresColorOption = CameraOverrideOption.Off; d.requiresDepthOption = CameraOverrideOption.Off;
#endif
            return f;
        }
        // the lamps of the gallery light the face in the window, wherever the flyer tumbles. No bloom and no grade: the colours come out as they were painted
        void OnEnable() { RenderPipelineManager.beginCameraRendering += Before; RenderPipelineManager.endCameraRendering += After; }
        void OnDisable() { RenderPipelineManager.beginCameraRendering -= Before; RenderPipelineManager.endCameraRendering -= After; }
        void Before(ScriptableRenderContext x, Camera c) { if (c != cam) return; fit = Shader.GetGlobalVector(IdFit); lamps = Shader.GetGlobalFloat(IdStudio); Shader.SetGlobalFloat(IdStudio, 1f); Shader.SetGlobalVector(IdFit, new Vector4(1f, 0f, 1f, 0f)); }
        void After(ScriptableRenderContext x, Camera c) { if (c != cam) return; Shader.SetGlobalFloat(IdStudio, lamps); Shader.SetGlobalVector(IdFit, fit); }
        void OnDestroy() { if (film != null) { cam.targetTexture = null; film.Release(); Destroy(film); } }

        /// <summary>A knock: the frame flashes red.</summary>
        public void Knock(float strength) { hit = Mathf.Max(hit, Mathf.Clamp01(strength)); }
        /// <summary>Switched on, and there is a face to show.</summary>
        public bool Allowed { get { var h = g.Hero; return g.Settings.faceCam && !OuchGame.LowPower && h != null && h.Face != null && !h.Gone; } }
        /// <summary>Puts the window on a page of the menus. It goes when that page goes.</summary>
        public void Hang(Transform page, float x, float y, float side) { Build(page, x, y, side, false); onPage = true; show = 0f; }

        void Build(Transform parent, float x, float y, float side, bool live)
        {
            if (box != null) Destroy(box.gameObject); box = Ui.Box(parent, "face", x, y, side, side); if (live) box.SetAsFirstSibling(); placeY = y; onPage = false; dot = null;
            int px = Mathf.Clamp(Mathf.RoundToInt((side - Rim * 2f) * Ui.Unit), 64, 480); if (film == null || film.width != px) { var old = film; film = new RenderTexture(px, px, 24, RenderTextureFormat.ARGB32) { name = "Face", antiAliasing = 4 }; cam.targetTexture = film; if (old != null) { old.Release(); Destroy(old); } }
            var pic = Ui.Box(box, "picture", Rim, Rim, side - Rim * 2f, side - Rim * 2f).gameObject.AddComponent<RawImage>(); pic.texture = film; pic.raycastTarget = false; Ui.Round(box, "frame", 0f, 0f, side, side, 16f, new Color(0.03f, 0.04f, 0.07f, 1f)); line = Ui.Round(box, "line", 0f, 0f, side, side, 16f, Color.white);
            if (live) { dot = Ui.Img(box, "dot", 11f, 11f, 9f, 9f, M.Hex(0xff3b4e)); Ui.Edge(Ui.Label(box, "LIVE", 23f, 8f, 40f, 15f, 10f, Color.white, TextAnchor.MiddleLeft), new Color(0f, 0f, 0f, 0.7f), 1f); }
        }
        void LateUpdate()
        {
            if (onPage && box == null) onPage = false; float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime); bool want = Allowed && (onPage || g.Phase == Phase.Live || g.Phase == Phase.Aim); show = !want && (box == null || !box.gameObject.activeInHierarchy) ? 0f : Mathf.MoveTowards(show, want ? 1f : 0f, dt * 5f); hit = Mathf.Max(0f, hit - dt * 1.8f); if (show <= 0.02f || g.Hero == null || g.Hud.Play == null) { cam.enabled = false; if (box != null) box.gameObject.SetActive(false); return; }
            float y = g.Arena != null ? 188f : 150f; if (!onPage && (box == null || !Mathf.Approximately(placeY, y))) { float side = Ui.Tall ? 108f : 100f; Build(g.Hud.Play, Ui.Width - side - 10f, y, side, true); } if (!box.gameObject.activeSelf) box.gameObject.SetActive(true); float k = 1f - (1f - show) * (1f - show); box.localScale = new Vector3(k, k, 1f); cam.enabled = true;

            // in front of the nose; the head may still jerk a little inside the window
            var h = g.Hero; var head = h.Bones[Actor.Head]; if (last != h) { last = h; turn = head.rotation; aside = Quaternion.identity; reach = 1f; view = 0; } turn = Quaternion.Angle(turn, head.rotation) > 100f ? head.rotation : M.Ease(turn, head.rotation, 16f, dt);
            float tall = Mathf.Clamp(h.Model.Tall - h.Model.Bind[Actor.Head].y, 0.30f, 0.46f), wide = tall * 0.60f, far = wide / Mathf.Tan(Lens * 0.5f * Mathf.Deg2Rad); Vector3 mid = head.position + turn * new Vector3(0f, tall * 0.40f, 0.03f);
            float top = -9f; int pick = view; Limbs(h); for (int i = 0; i < views.Length; i++) { var v = views[i]; float free = Free(mid, turn * Quaternion.Euler(v.x, v.y, 0f) * Vector3.forward, far * v.z, wide * 0.72f) - (Mathf.Abs(v.x) + Mathf.Abs(v.y)) * 0.0010f - (1f - v.z) * 0.08f + (i == view ? 0.025f : 0f); if (free > top) { top = free; pick = i; } }
            // glide to the new place, or cut when a limb is right in front of the lens
            view = pick; float rate = top > -0.03f && Free(mid, turn * aside * Vector3.forward, far * reach, wide * 0.72f) < -0.05f ? 200f : 8f; aside = M.Ease(aside, Quaternion.Euler(views[view].x, views[view].y, 0f), rate, dt); reach = M.Ease(reach, views[view].z, rate, dt); far *= reach; cam.fieldOfView = 2f * Mathf.Atan(wide / far) * Mathf.Rad2Deg;
            Quaternion look = turn * aside; transform.SetPositionAndRotation(mid + look * new Vector3(0f, 0f, far), look * Quaternion.Euler(0f, 180f, 0f));

            float speed = g.Phase == Phase.Live ? Mathf.Clamp01((h.Velocity.magnitude - 6f) / 22f) : 0f; cam.backgroundColor = Color.Lerp(Color.Lerp(onPage ? rest : calm, fast, speed), ouch, hit); line.color = Color.Lerp(Color.Lerp(M.Hex(onPage ? 0xc9a4ff : 0x3ad6cf), M.Hex(0xffb02e), speed), M.Hex(0xff3b4e), hit); if (dot != null) { var c = dot.color; c.a = Mathf.Repeat(Time.unscaledTime, 1.1f) < 0.7f ? 1f : 0.15f; dot.color = c; }
        }
        // arms, hands, legs and feet as thick lines: from, to, how thick
        static readonly Vector3[] from = new Vector3[12], to = new Vector3[12]; static readonly float[] thick = { 0.06f, 0.05f, 0.05f, 0.06f, 0.05f, 0.05f, 0.10f, 0.07f, 0.06f, 0.10f, 0.07f, 0.06f };
        static void Limbs(Actor h)
        {
            var b = h.Bones; for (int s = 0; s < 4; s++) { int up = s == 0 ? Actor.ArmUL : s == 1 ? Actor.ArmUR : s == 2 ? Actor.ThighL : Actor.ThighR, k = s * 3; Vector3 p = b[up].position, q = b[up + 1].position, r = b[up + 2].position; from[k] = s < 2 ? (p + q) * 0.5f : p; to[k] = q; from[k + 1] = q; to[k + 1] = r; from[k + 2] = r; to[k + 2] = s < 2 ? r + (r - q).normalized * 0.15f : r + b[up + 2].rotation * new Vector3(0f, -0.04f, 0.15f); }
        }
        /// <summary>How much air is left between the picture the camera takes of the face and the nearest limb (metres, at most 0.05; below zero: something is in the way).</summary>
        static float Free(Vector3 mid, Vector3 dir, float far, float half)
        {
            float best = 0.05f; Vector3 a = mid + dir * 0.10f, b = mid + dir * (far + 0.06f); for (int i = 0; i < from.Length; i++) { float at, d = Gap(a, b, from[i], to[i], out at); best = Mathf.Min(best, d - thick[i] - half * (1f - at)); } return best;
        }
        /// <summary>Distance between two lines from end to end, and where on the first one it is (0..1).</summary>
        static float Gap(Vector3 a, Vector3 b, Vector3 c, Vector3 d, out float at)
        {
            Vector3 u = b - a, v = d - c, w = a - c; float uu = Vector3.Dot(u, u), vv = Mathf.Max(1e-6f, Vector3.Dot(v, v)), uv = Vector3.Dot(u, v), uw = Vector3.Dot(u, w), vw = Vector3.Dot(v, w), e = uu * vv - uv * uv;
            at = e > 1e-6f ? Mathf.Clamp01((uv * vw - vv * uw) / e) : 0f; float t = Mathf.Clamp01((uv * at + vw) / vv); at = Mathf.Clamp01((uv * t - uw) / uu); return (a + u * at - c - v * t).magnitude;
        }
    }
}

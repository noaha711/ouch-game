// The live cam: a small action camera on an arm in front of the flyer's head. It films his face while the real level tumbles
// past behind it, and shows that in a window at the right edge and on the results page. Nobody ever sees the camera itself.
// 30 pictures a second are plenty for a film, so the level is only drawn a second time in every other frame. Options: LIVE CAM.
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
        // the lens sees this many degrees from top to bottom; WideLens bends the picture afterwards, which makes the face large and presses the edges together
        const float Rim = 4f, Lens = 66f, Rate = 1f / 30f; static readonly int IdFill = Shader.PropertyToID("_OuchFill"), IdFog = Shader.PropertyToID("_OuchFogCol"), IdNight = Shader.PropertyToID("_OuchNight");
        // where the camera may stand (degrees: up or down, to the side; share of the distance). First comes the arm in front of the nose. The others are
        // for when something is in the way: an arm or a leg, or the ground he has just landed on
        static readonly Vector3[] views =
        {
            new Vector3(-3f, 0f, 1f), new Vector3(-4f, 24f, 1f), new Vector3(-4f, -24f, 1f), new Vector3(-24f, 0f, 1f), new Vector3(14f, 0f, 1f), new Vector3(-18f, 30f, 1f), new Vector3(-18f, -30f, 1f), new Vector3(-3f, 46f, 1f), new Vector3(-3f, -46f, 1f), new Vector3(-40f, 0f, 0.95f),
            new Vector3(-4f, 0f, 0.66f), new Vector3(-4f, 26f, 0.66f), new Vector3(-4f, -26f, 0.66f), new Vector3(-22f, 0f, 0.66f), new Vector3(-12f, 50f, 0.66f), new Vector3(-12f, -50f, 0.66f), new Vector3(-8f, 72f, 0.85f), new Vector3(-8f, -72f, 0.85f), new Vector3(-50f, 48f, 0.85f), new Vector3(-50f, -48f, 0.85f)
        };
        OuchGame g; Camera cam; RenderTexture film; RectTransform box; Image line, dot; Text clock; bool onPage; int view; float show, hit, placeY, reach = 1f, next, flying; Quaternion turn = Quaternion.identity, aside = Quaternion.identity; Actor last;

        public static FaceCam Create(Transform parent, OuchGame game)
        {
            var go = new GameObject("Live camera"); go.transform.SetParent(parent, false); var f = go.AddComponent<FaceCam>(); f.g = game; var c = f.cam = go.AddComponent<Camera>();
            c.nearClipPlane = 0.04f; c.farClipPlane = 1100f; c.fieldOfView = Lens; c.depth = -5f; c.clearFlags = CameraClearFlags.SolidColor; c.backgroundColor = Color.black; c.cullingMask = ~(1 << 5); c.allowMSAA = true; c.allowHDR = true; c.enabled = false;
            var cull = new float[32]; cull[Layers.Small] = 42f; cull[Layers.Crowd] = cull[Layers.Walker] = 60f; cull[Layers.Debris] = 32f; cull[Layers.Props] = 110f; cull[Layers.Traffic] = 140f; c.layerCullDistances = cull; c.layerCullSpherical = true;
#if OUCH_URP
            // the same finish as the big picture, but without drawing the shadows once more
            var d = c.GetUniversalAdditionalCameraData(); d.renderType = CameraRenderType.Base; d.renderPostProcessing = true; d.renderShadows = false; d.antialiasing = AntialiasingMode.None; d.requiresColorOption = CameraOverrideOption.Off; d.requiresDepthOption = CameraOverrideOption.Off;
#endif
            return f;
        }
        // a little light on the camera itself, so the face stays readable against the sun and at night
        void OnEnable() { RenderPipelineManager.beginCameraRendering += Before; RenderPipelineManager.endCameraRendering += After; }
        void OnDisable() { RenderPipelineManager.beginCameraRendering -= Before; RenderPipelineManager.endCameraRendering -= After; Shader.SetGlobalFloat(IdFill, 0f); }
        void Before(ScriptableRenderContext x, Camera c) { if (c == cam) Shader.SetGlobalFloat(IdFill, Mathf.Lerp(Day, Night, Shader.GetGlobalFloat(IdNight))); }
        void After(ScriptableRenderContext x, Camera c) { if (c == cam) Shader.SetGlobalFloat(IdFill, 0f); }
        public const float Day = 0.30f, Night = 0.34f;
        void OnDestroy() { if (film != null) { cam.targetTexture = null; film.Release(); Destroy(film); } }

        /// <summary>A knock: the arm shakes and the frame flashes red.</summary>
        public void Knock(float strength) { hit = Mathf.Max(hit, Mathf.Clamp01(strength)); }
        /// <summary>Switched on, and there is a face to show.</summary>
        public bool Allowed { get { var h = g.Hero; return g.Settings.faceCam && !OuchGame.LowPower && h != null && h.Face != null && !h.Gone; } }
        /// <summary>Puts the window on a page of the menus. It goes when that page goes.</summary>
        public void Hang(Transform page, float x, float y, float side) { Build(page, x, y, side, side, false); onPage = true; show = 0f; }

        void Build(Transform parent, float x, float y, float w, float h, bool live)
        {
            if (box != null) Destroy(box.gameObject); box = Ui.Box(parent, "live", x, y, w, h); if (live) box.SetAsFirstSibling(); placeY = y; onPage = false; dot = null; clock = null; next = 0f;
            float k = Ui.Unit * 1.2f; int pw = Mathf.Clamp(Mathf.RoundToInt((w - Rim * 2f) * k), 64, 560), ph = Mathf.Clamp(Mathf.RoundToInt(pw * (h - Rim * 2f) / (w - Rim * 2f)), 48, 560); if (film == null || film.width != pw || film.height != ph) { var old = film; film = new RenderTexture(pw, ph, 24, RenderTextureFormat.ARGB32) { name = "Live", antiAliasing = 4 }; cam.targetTexture = film; if (old != null) { old.Release(); Destroy(old); } }
            var pic = Ui.Box(box, "picture", Rim, Rim, w - Rim * 2f, h - Rim * 2f).gameObject.AddComponent<WideLens>(); pic.texture = film; pic.raycastTarget = false; Ui.Round(box, "frame", 0f, 0f, w, h, 14f, new Color(0.03f, 0.04f, 0.07f, 1f)); line = Ui.Round(box, "line", 0f, 0f, w, h, 14f, Color.white);
            if (live) { var dark = new Color(0f, 0f, 0f, 0.7f); dot = Ui.Img(box, "dot", 10f, 11f, 8f, 8f, M.Hex(0xff3b4e)); Ui.Edge(Ui.Label(box, "LIVE", 21f, 7.5f, 40f, 15f, 10f, Color.white, TextAnchor.MiddleLeft), dark, 1f); clock = Ui.Edge(Ui.Label(box, "0:00", w - 52f, h - 22f, 42f, 15f, 10f, Color.white, TextAnchor.MiddleRight), dark, 1f); }
        }
        void LateUpdate()
        {
            if (onPage && box == null) onPage = false; float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime); bool want = Allowed && (onPage || g.Phase == Phase.Live || g.Phase == Phase.Aim); show = !want && (box == null || !box.gameObject.activeInHierarchy) ? 0f : Mathf.MoveTowards(show, want ? 1f : 0f, dt * 5f); hit = Mathf.Max(0f, hit - dt * 1.8f); if (show <= 0.02f || g.Hero == null || g.Hud.Play == null) { cam.enabled = false; if (box != null) box.gameObject.SetActive(false); return; }
            float y = g.Arena != null ? 188f : 150f; if (!onPage && (box == null || !Mathf.Approximately(placeY, y))) { float high = Ui.Tall ? 108f : 116f, broad = Mathf.Round(high * 1.3f); Build(g.Hud.Play, Ui.Width - broad - 10f, y, broad, high, true); } if (!box.gameObject.activeSelf) box.gameObject.SetActive(true); float k = 1f - (1f - show) * (1f - show); box.localScale = new Vector3(k, k, 1f);

            // the arm is fixed to the head: the face keeps its place in the picture and the world turns. It gives a little when he is thrown about
            var h = g.Hero; var head = h.Bones[Actor.Head]; if (last != h) { last = h; turn = head.rotation; aside = Quaternion.identity; reach = 1f; view = 0; } turn = M.Ease(turn, head.rotation, 26f, dt); float lag = Quaternion.Angle(head.rotation, turn); if (lag > 6f) turn = Quaternion.Slerp(head.rotation, turn, 6f / lag);
            float tall = Mathf.Clamp(h.Model.Tall - h.Model.Bind[Actor.Head].y, 0.30f, 0.46f), half = tall * 0.92f, far = half / Mathf.Tan(Lens * 0.5f * Mathf.Deg2Rad), clear = tall * 0.34f; Vector3 mid = head.position + turn * new Vector3(0f, tall * 0.38f, 0.03f);
            if (!onPage) solo = false; else { float front = Ahead(mid, turn * Quaternion.Euler(views[0].x, 0f, 0f) * Vector3.forward, far); solo = front < (solo ? 0.99f : 0.9f); } // on the results page the face comes first: if he lies on it, only he and the sky are drawn
            cam.cullingMask = solo ? 1 << Layers.Flyer | 1 << Layers.Zone : ~(1 << 5); float top = -9f; int pick = view; Limbs(h);
            for (int i = 0; i < views.Length; i++)
            {
                var v = views[i]; Vector3 dir = turn * Quaternion.Euler(v.x, v.y, 0f) * Vector3.forward; float free = Free(mid, dir, far * v.z, clear) - (i == 0 ? 0f : 0.012f + (Mathf.Abs(v.x + 3f) + Mathf.Abs(v.y)) * 0.0011f + (1f - v.z) * 0.06f) + (i == view ? 0.02f : 0f);
                if (free > top) { float open = Open(mid, dir, far * v.z); if (open < 1f) free -= 0.05f + (1f - open) * 0.4f; if (free > top) { top = free; pick = i; } } // the level counts too: no picture from inside a wall
            }
            // glide to the new place, or cut when something is right in front of the lens
            view = pick; Vector3 now = turn * aside * Vector3.forward; bool stuck = Free(mid, now, far * reach, clear) < -0.05f || Open(mid, now, far * reach) < 0.9f; float rate = stuck ? 200f : 7f; aside = M.Ease(aside, Quaternion.Euler(views[view].x, views[view].y, 0f), rate, dt); reach = M.Ease(reach, views[view].z * Mathf.Max(0.34f, Open(mid, turn * Quaternion.Euler(views[view].x, views[view].y, 0f) * Vector3.forward, far * views[view].z)), rate, dt); far *= reach; cam.fieldOfView = Mathf.Min(112f, 2f * Mathf.Atan(half / far) * Mathf.Rad2Deg);
            float t = Time.unscaledTime * 27f, jolt = hit * hit; Quaternion look = turn * aside, shake = Quaternion.Euler((Mathf.PerlinNoise(t, 3f) - 0.5f) * 16f * jolt, (Mathf.PerlinNoise(5f, t) - 0.5f) * 16f * jolt, (Mathf.PerlinNoise(t, t) - 0.5f) * 22f * jolt); transform.SetPositionAndRotation(mid + look * new Vector3(0f, 0f, far), look * Quaternion.Euler(0f, 180f, 0f) * shake);

            // a new picture is due
            bool due = Time.unscaledTime >= next - 0.004f; if (due) { next = Mathf.Max(next + Rate, Time.unscaledTime + Rate * 0.5f); Vector4 f = Shader.GetGlobalVector(IdFog); cam.backgroundColor = new Color(f.x, f.y, f.z, 1f).gamma; } cam.enabled = due;
            flying = g.Phase == Phase.Live ? flying + dt : g.Phase == Phase.Aim ? 0f : flying; float speed = g.Phase == Phase.Live ? Mathf.Clamp01((h.Velocity.magnitude - 6f) / 22f) : 0f; line.color = Color.Lerp(Color.Lerp(M.Hex(onPage ? 0xc9a4ff : 0x3ad6cf), M.Hex(0xffb02e), speed), M.Hex(0xff3b4e), hit); if (dot != null) { var c = dot.color; c.a = Mathf.Repeat(Time.unscaledTime, 1.1f) < 0.7f ? 1f : 0.15f; dot.color = c; } if (clock != null) { int s = (int)flying; if (s != shown || clock.text.Length == 0) { shown = s; clock.text = s / 60 + ":" + (s % 60).ToString("00"); } }
        }
        int shown = -1; bool solo;
        float Open(Vector3 mid, Vector3 dir, float far) { return solo ? 1f : Ahead(mid, dir, far); }
        /// <summary>How far the camera gets in this direction before the level is in the way: 1 is all the way.</summary>
        static float Ahead(Vector3 mid, Vector3 dir, float far)
        {
            RaycastHit h; return Physics.SphereCast(mid, 0.05f, dir, out h, far + 0.05f, Layers.SolidMask, QueryTriggerInteraction.Ignore) ? Mathf.Clamp01((h.distance - 0.02f) / far) : 1f;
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

    /// <summary>The picture of the small camera, bent like through the wide lens of an action camera: large in the middle, pressed together at the edges, dark corners.</summary>
    public sealed class WideLens : RawImage
    {
        const int Across = 16, Down = 12; const float Middle = 0.66f;
        protected override void OnPopulateMesh(VertexHelper vh)
        {
            vh.Clear(); Rect r = rectTransform.rect; float a = r.width / Mathf.Max(1f, r.height), full = a * a + 1f; Color c = color;
            for (int j = 0; j <= Down; j++) for (int i = 0; i <= Across; i++)
            {
                float x = 2f * i / Across - 1f, y = 2f * j / Down - 1f, q = (x * x * a * a + y * y) / full, k = Mathf.Lerp(Middle, 1f, q), dark = 1f - 0.45f * q * q; // q: 0 in the middle, 1 in the corners
                var v = UIVertex.simpleVert; v.position = new Vector3(r.x + r.width * (x * 0.5f + 0.5f), r.y + r.height * (y * 0.5f + 0.5f)); v.color = new Color(c.r * dark, c.g * dark, c.b * dark, c.a); v.uv0 = new Vector2(0.5f + 0.5f * x * k, 0.5f + 0.5f * y * k); vh.AddVert(v);
            }
            for (int j = 0; j < Down; j++) for (int i = 0; i < Across; i++) { int p = j * (Across + 1) + i, q = p + Across + 1; vh.AddTriangle(p, q, q + 1); vh.AddTriangle(p, q + 1, p + 1); }
        }
    }
}

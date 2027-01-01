// A small interface kit on top of Unity's Canvas: panels, text, buttons that squash
// when pressed, sliders and scrolling lists. It reads the same pointers as the game,
// so it needs no event system and works with either of Unity's input back ends.
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace Ouch
{
    [DefaultExecutionOrder(-60)]
    public sealed class Ui : MonoBehaviour
    {
        static Ui me; Canvas canvas; CanvasScaler scaler; RectTransform full, safe; int w, h; Rect area;
        readonly List<Tap> taps = new List<Tap>(); readonly List<Scroll> scrolls = new List<Scroll>(); readonly List<Press> presses = new List<Press>();
        sealed class Press { public int id; public Vector2 from, was; public Tap tap; public Scroll scroll; public bool scrolling; }

        /// <summary>Size of the safe area in interface units. A phone is 412 units across its short side.</summary>
        public static float Width { get; private set; }
        public static float Height { get; private set; }
        public static float Unit { get; private set; }
        /// <summary>Goes up whenever the screen changes shape, so layouts know to rebuild.</summary>
        public static int Version { get; private set; }
        public static bool Tall { get { return Height > Width; } }
        public static RectTransform Full { get { return me.full; } }
        public static RectTransform Safe { get { return me.safe; } }

        public static void Create(Transform parent)
        {
            var go = new GameObject("Interface", typeof(RectTransform)) { layer = 5 }; go.transform.SetParent(parent, false); me = go.AddComponent<Ui>();
            me.canvas = go.AddComponent<Canvas>(); me.canvas.renderMode = RenderMode.ScreenSpaceOverlay; me.canvas.sortingOrder = 10; me.scaler = go.AddComponent<CanvasScaler>(); me.scaler.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize; me.scaler.referencePixelsPerUnit = 100f;
            me.full = Fill(go.transform, "Full"); me.safe = Fill(go.transform, "Safe"); me.Fit(true);
        }
        void Fit(bool force)
        {
            Rect s = Screen.safeArea; if (s.width < 10f || s.height < 10f) s = new Rect(0f, 0f, Screen.width, Screen.height); if (!force && w == Screen.width && h == Screen.height && s == area) return;
            w = Mathf.Max(1, Screen.width); h = Mathf.Max(1, Screen.height); area = s; float small = Mathf.Min(w, h), shape = Mathf.Max(w, h) / small;
            Unit = small / Mathf.Lerp(620f, 412f, Mathf.InverseLerp(1.34f, 1.7f, shape)); scaler.scaleFactor = Unit; safe.anchorMin = new Vector2(s.xMin / w, s.yMin / h); safe.anchorMax = new Vector2(s.xMax / w, s.yMax / h); safe.offsetMin = safe.offsetMax = Vector2.zero; Width = s.width / Unit; Height = s.height / Unit; Version++;
        }

        // ------------------------------------------------------------------ building blocks
        public static RectTransform Fill(Transform parent, string name) { var g = new GameObject(name, typeof(RectTransform)) { layer = 5 }; var r = (RectTransform)g.transform; r.SetParent(parent, false); r.anchorMin = Vector2.zero; r.anchorMax = Vector2.one; r.offsetMin = r.offsetMax = Vector2.zero; return r; }
        /// <summary>A box measured from its parent's top left corner, in units.</summary>
        public static RectTransform Box(Transform parent, string name, float x, float y, float width, float height) { var g = new GameObject(name, typeof(RectTransform)) { layer = 5 }; var r = (RectTransform)g.transform; r.SetParent(parent, false); Put(r, x, y, width, height); return r; }
        public static void Put(RectTransform r, float x, float y, float width, float height) { r.anchorMin = r.anchorMax = new Vector2(0f, 1f); r.pivot = new Vector2(0.5f, 0.5f); r.sizeDelta = new Vector2(width, height); r.anchoredPosition = new Vector2(x + width * 0.5f, -y - height * 0.5f); }
        public static Image Img(Transform parent, string sprite, float x, float y, float width, float height, Color c)
        {
            var r = Box(parent, sprite ?? "fill", x, y, width, height); var i = r.gameObject.AddComponent<Image>(); i.sprite = sprite == null ? null : Assets.Sprite("Ui/" + sprite); i.color = c; i.raycastTarget = false; if (sprite != null && i.sprite == null) i.color = new Color(c.r, c.g, c.b, 0f); return i;
        }
        /// <summary>Rounded box. kind: round (solid), line (outline), glow (soft halo).</summary>
        public static Image Round(Transform parent, string kind, float x, float y, float width, float height, float radius, Color c)
        {
            var r = Box(parent, kind, x, y, width, height); var i = r.gameObject.AddComponent<Image>(); i.sprite = Assets.Sprite("Ui/" + kind, 48f); i.type = Image.Type.Sliced; i.pixelsPerUnitMultiplier = 48f / Mathf.Max(1f, Mathf.Min(radius, Mathf.Min(width, height) * 0.5f)); i.color = c; i.raycastTarget = false; return i;
        }
        /// <summary>The dark glass card used all over the game.</summary>
        public static RectTransform Card(Transform parent, float x, float y, float width, float height, Color accent, float radius = 16f, float strength = 1f)
        {
            var r = Box(parent, "card", x, y, width, height); Round(r, "round", 0f, 3f, width, height, radius, new Color(0f, 0f, 0f, 0.45f)); var f = Round(r, "round", 0f, 0f, width, height, radius, Color.white); Shade.On(f, Mix(new Color(0.1f, 0.13f, 0.17f, 0.93f), accent, 0.1f * strength), Mix(new Color(0.035f, 0.05f, 0.075f, 0.95f), accent, 0.05f * strength)); var k = accent; k.a = 0.55f * strength; Round(r, "line", 0f, 0f, width, height, radius, k); return r;
        }
        static Color Mix(Color a, Color b, float t) { return new Color(Mathf.Lerp(a.r, b.r, t), Mathf.Lerp(a.g, b.g, t), Mathf.Lerp(a.b, b.b, t), a.a); }
        public static Text Label(Transform parent, string s, float x, float y, float width, float height, float size, Color c, TextAnchor anchor = TextAnchor.MiddleCenter, bool display = true)
        {
            var r = Box(parent, "text", x, y, width, height); var t = r.gameObject.AddComponent<Text>(); t.font = display ? Assets.Display : Assets.Body; t.fontSize = Mathf.RoundToInt(size); t.color = c; t.alignment = anchor; t.horizontalOverflow = HorizontalWrapMode.Overflow; t.verticalOverflow = VerticalWrapMode.Overflow; t.raycastTarget = false; t.supportRichText = true; t.text = s; return t;
        }
        /// <summary>Text that wraps inside its box.</summary>
        public static Text Para(Transform parent, string s, float x, float y, float width, float height, float size, Color c, TextAnchor anchor = TextAnchor.UpperLeft) { var t = Label(parent, s, x, y, width, height, size, c, anchor, false); t.horizontalOverflow = HorizontalWrapMode.Wrap; t.lineSpacing = 1.08f; return t; }
        /// <summary>Shrinks a one-line label until it fits its box.</summary>
        public static Text Fit(Text t, int min = 9) { t.resizeTextForBestFit = true; t.resizeTextMaxSize = t.fontSize; t.resizeTextMinSize = min; t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Truncate; return t; }
        public static Text Edge(Text t, Color c, float d = 1.4f) { var o = t.gameObject.AddComponent<Outline>(); o.effectColor = c; o.effectDistance = new Vector2(d, -d); return t; }
        public static Text Drop(Text t, float d = 2f, float alpha = 0.6f) { var o = t.gameObject.AddComponent<Shadow>(); o.effectColor = new Color(0f, 0f, 0f, alpha); o.effectDistance = new Vector2(0f, -d); return t; }
        public static RawImage Photo(Transform parent, string path, float x, float y, float width, float height, float focusX = 0.5f, float focusY = 0.5f)
        {
            var r = Box(parent, "photo", x, y, width, height); var i = r.gameObject.AddComponent<RawImage>(); i.raycastTarget = false; var t = Assets.Tex(path); i.texture = t; if (t == null) { i.color = new Color(0.06f, 0.08f, 0.11f, 1f); return i; } float want = width / height, have = (float)t.width / t.height; if (have > want) { float s = want / have; i.uvRect = new Rect((1f - s) * focusX, 0f, s, 1f); } else { float s = have / want; i.uvRect = new Rect(0f, (1f - s) * focusY, 1f, s); } return i;
        }
        public static CanvasGroup Group(RectTransform r) { var g = r.gameObject.GetComponent<CanvasGroup>(); return g != null ? g : r.gameObject.AddComponent<CanvasGroup>(); }

        /// <summary>Makes any box pressable.</summary>
        public static Tap Button(RectTransform r, Action click, string sfx = "ui_click_001") { var t = r.gameObject.AddComponent<Tap>(); t.Rect = r; t.Click = click; t.Sfx = sfx; me.taps.Add(t); return t; }
        /// <summary>The amber call-to-action pill.</summary>
        public static Tap Cta(Transform parent, string text, float x, float y, float width, float height, Action click, bool quiet = false)
        {
            var r = Box(parent, "cta " + text, x, y, width, height); if (quiet) { var c = Card(r, 0f, 0f, width, height, new Color(0.62f, 0.7f, 0.8f), height * 0.32f, 0.7f); Label(c, text, 0f, 0f, width, height, height * 0.34f, Color.white); }
            else { Round(r, "glow", -14f, -12f, width + 28f, height + 28f, 30f, new Color(1f, 0.6f, 0.1f, 0.3f)); Round(r, "round", 0f, 4f, width, height, height * 0.32f, M.Hex(0x9c4a00)); var f = Round(r, "round", 0f, 0f, width, height, height * 0.32f, Color.white); Shade.On(f, M.Hex(0xffd35c), M.Hex(0xff9a1c)); var t = Label(r, text, 0f, 0f, width, height, height * 0.37f, M.Hex(0x2a1400)); Fit(t, 10); }
            return Button(r, click, "ui_confirmation_002");
        }
        public static Scroll List(Transform parent, float x, float y, float width, float height)
        {
            var view = Box(parent, "list", x, y, width, height); view.gameObject.AddComponent<RectMask2D>(); var body = Box(view, "body", 0f, 0f, width, height); var s = view.gameObject.AddComponent<Scroll>(); s.View = view; s.Body = body; s.Window = height; me.scrolls.Add(s); return s;
        }
        /// <summary>A 0..1 slider.</summary>
        public static Tap Slider(Transform parent, float x, float y, float width, float value, Color c, Action<float> changed)
        {
            var r = Box(parent, "slider", x, y, width, 40f); Round(r, "round", 0f, 15f, width, 10f, 5f, new Color(1f, 1f, 1f, 0.14f)); var fill = Round(r, "round", 0f, 15f, Mathf.Max(10f, width * value), 10f, 5f, c); var knob = Img(r, "dot", 0f, 0f, 28f, 28f, Color.white);
            Action<float> show = v => { Put(fill.rectTransform, 0f, 15f, Mathf.Max(10f, width * v), 10f); Put(knob.rectTransform, Mathf.Lerp(0f, width - 28f, v), 6f, 28f, 28f); }; show(value); var t = Button(r, null, null); t.Squash = false; t.Drag = p => { float v = Mathf.Clamp01((p.x - 14f) / (width - 28f)); show(v); changed(v); }; return t;
        }
        public static Tap Toggle(Transform parent, float x, float y, bool on, Color c, Action<bool> changed)
        {
            var r = Box(parent, "toggle", x, y, 58f, 32f); var back = Round(r, "round", 0f, 0f, 58f, 32f, 16f, Color.white); var knob = Img(r, "dot", 0f, 0f, 26f, 26f, Color.white); Action show = () => { back.color = on ? c : new Color(1f, 1f, 1f, 0.16f); Put(knob.rectTransform, on ? 29f : 3f, 3f, 26f, 26f); }; show(); return Button(r, () => { on = !on; show(); changed(on); }, "ui_switch_001");
        }
        public static void Clear(Transform t) { for (int i = t.childCount - 1; i >= 0; i--) { var c = t.GetChild(i); c.gameObject.SetActive(false); Destroy(c.gameObject); } }

        // ------------------------------------------------------------------ pointers
        static bool In(RectTransform r, Vector2 p) { return RectTransformUtility.RectangleContainsScreenPoint(r, p, null); }
        static Vector2 Local(RectTransform r, Vector2 p) { Vector2 l; RectTransformUtility.ScreenPointToLocalPointInRectangle(r, p, null, out l); Vector2 s = r.sizeDelta; return new Vector2(l.x + s.x * r.pivot.x, s.y * (1f - r.pivot.y) - l.y); }
        Tap TapAt(Vector2 p) { for (int i = taps.Count - 1; i >= 0; i--) { var t = taps[i]; if (t == null) { taps.RemoveAt(i); continue; } if (!t.isActiveAndEnabled || !In(t.Rect, p)) continue; var s = t.List; if (s == null && !t.Looked) { t.Looked = true; s = t.List = t.GetComponentInParent<Scroll>(); } if (s != null && !In(s.View, p)) continue; return t; } return null; }
        Scroll ScrollAt(Vector2 p) { for (int i = scrolls.Count - 1; i >= 0; i--) { var s = scrolls[i]; if (s == null) { scrolls.RemoveAt(i); continue; } if (s.isActiveAndEnabled && In(s.View, p)) return s; } return null; }
        /// <summary>True when a button is under this point.</summary>
        public static bool Hit(Vector2 p) { return me != null && me.TapAt(p) != null; }

        void Update()
        {
            Fit(false); var list = Controls.Pointers(); for (int i = 0; i < list.Count; i++)
            {
                var p = list[i]; var k = presses.Find(q => q.id == p.id); if (p.phase == PointerPhase.Down) { if (k != null) { Release(k, false); presses.Remove(k); } k = new Press { id = p.id, from = p.pos, was = p.pos, tap = TapAt(p.pos), scroll = ScrollAt(p.pos) }; if (k.tap == null && k.scroll == null) continue; presses.Add(k); if (k.tap != null) { k.tap.Press(true); if (k.tap.Drag != null) k.tap.Drag(Local(k.tap.Rect, p.pos)); } if (k.scroll != null) k.scroll.Grab(); continue; }
                if (k == null) continue; Vector2 step = (p.pos - k.was) / Unit, all = (p.pos - k.from) / Unit; k.was = p.pos;
                if (k.scroll != null && !k.scrolling && Mathf.Abs(all.y) > 9f && (k.tap == null || k.tap.Drag == null && k.tap.Hold == null)) { k.scrolling = true; if (k.tap != null) { k.tap.Press(false); k.tap = null; } } if (k.scrolling && k.scroll != null) k.scroll.Move(step.y); if (k.tap != null && k.tap.Drag != null) k.tap.Drag(Local(k.tap.Rect, p.pos));
                if (p.phase == PointerPhase.Up) { presses.Remove(k); Release(k, !p.cancelled && !k.scrolling && k.tap != null && In(k.tap.Rect, p.pos)); }
            }
        }
        void Release(Press k, bool click) { if (k.scroll != null) k.scroll.Drop(); var t = k.tap; if (t == null) return; t.Press(false); if (click) t.Fire(); }
    }

    /// <summary>Something you can press.</summary>
    public sealed class Tap : MonoBehaviour
    {
        [NonSerialized] public RectTransform Rect; [NonSerialized] public Scroll List; [NonSerialized] public bool Looked, Squash = true, Off; public Action Click; public Action<bool> Hold; public Action<Vector2> Drag; public string Sfx; float squash; bool down;
        public void Press(bool on) { down = on; if (Hold != null) Hold(on); }
        public void Fire() { if (Off) { Sound.Ui("ui_error_001", 0.5f); return; } if (Sfx != null) Sound.Ui(Sfx, 0.6f); if (Click != null) Click(); }
        void Update() { if (!Squash) return; float want = down ? 1f : 0f; if (Mathf.Approximately(squash, want)) return; squash = Mathf.MoveTowards(squash, want, Time.unscaledDeltaTime * (down ? 14f : 7f)); float s = 1f - 0.055f * squash; Rect.localScale = new Vector3(s, s, 1f); }
        void OnDisable() { down = false; squash = 0f; if (Rect != null) Rect.localScale = Vector3.one; }
    }

    /// <summary>A vertical list with inertia and soft ends.</summary>
    public sealed class Scroll : MonoBehaviour
    {
        [NonSerialized] public RectTransform View, Body; [NonSerialized] public float Window, Length; float at, speed; bool held;
        float Max { get { return Mathf.Max(0f, Length - Window); } }
        public float At { get { return at; } set { at = Mathf.Clamp(value, 0f, Max); speed = 0f; Apply(); } }
        public void Finish(float length) { Length = length; Ui.Put(Body, 0f, 0f, Body.sizeDelta.x, Mathf.Max(Window, length)); Apply(); }
        public void Grab() { held = true; speed = 0f; } public void Drop() { held = false; }
        public void Move(float dy) { bool past = at < 0f || at > Max; at += dy * (past ? 0.4f : 1f); speed = Mathf.Lerp(speed, dy / Mathf.Max(0.004f, Time.unscaledDeltaTime), 0.5f); Apply(); }
        void Apply() { float size = Body.sizeDelta.y; Body.anchoredPosition = new Vector2(Body.sizeDelta.x * 0.5f, -size * 0.5f + at); }
        void Update() { if (held) return; float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime); float was = at; if (at < 0f) { at = M.Ease(at, 0f, 14f, dt); speed = 0f; } else if (at > Max) { at = M.Ease(at, Max, 14f, dt); speed = 0f; } else if (Mathf.Abs(speed) > 4f) { at += speed * dt; speed *= Mathf.Exp(-3.6f * dt); } if (was != at) Apply(); }
    }

    /// <summary>Two-colour blend across a panel or a line of text.</summary>
    public sealed class Shade : BaseMeshEffect
    {
        public Color From = Color.white, To = Color.black; public bool Sideways;
        public static T On<T>(T g, Color top, Color bottom, bool sideways = false) where T : Graphic { var s = g.gameObject.AddComponent<Shade>(); s.From = top; s.To = bottom; s.Sideways = sideways; return g; }
        public override void ModifyMesh(VertexHelper vh)
        {
            if (!IsActive() || vh.currentVertCount == 0) return; var v = new UIVertex(); float lo = float.MaxValue, hi = float.MinValue; int n = vh.currentVertCount; for (int i = 0; i < n; i++) { vh.PopulateUIVertex(ref v, i); float k = Sideways ? v.position.x : -v.position.y; lo = Mathf.Min(lo, k); hi = Mathf.Max(hi, k); }
            for (int i = 0; i < n; i++) { vh.PopulateUIVertex(ref v, i); float k = Sideways ? v.position.x : -v.position.y; Color c = Color.Lerp(From, To, (k - lo) / Mathf.Max(0.001f, hi - lo)); c *= v.color; v.color = c; vh.SetUIVertex(v, i); }
        }
    }

    /// <summary>The rainbow neon rim around the score.</summary>
    public sealed class Neon : BaseMeshEffect
    {
        public float Width = 2.6f; static readonly Color[] stops = { M.Hex(0xff2d78), M.Hex(0xff8a3d), M.Hex(0xffd166), M.Hex(0x7df0c6), M.Hex(0x22d3ee), M.Hex(0x7a8cff) }; static readonly List<UIVertex> src = new List<UIVertex>(), dst = new List<UIVertex>();
        static Color At(float t) { t = Mathf.Clamp01(t) * (stops.Length - 1); int i = Mathf.Min((int)t, stops.Length - 2); return Color.Lerp(stops[i], stops[i + 1], t - i); }
        public override void ModifyMesh(VertexHelper vh)
        {
            if (!IsActive() || vh.currentVertCount == 0) return; src.Clear(); dst.Clear(); vh.GetUIVertexStream(src); float lo = float.MaxValue, hi = float.MinValue; foreach (var v in src) { lo = Mathf.Min(lo, v.position.x); hi = Mathf.Max(hi, v.position.x); }
            for (int k = 0; k < 10; k++) { float a = k * Mathf.PI * 0.2f; Vector3 o = new Vector3(Mathf.Cos(a), Mathf.Sin(a), 0f) * Width; for (int i = 0; i < src.Count; i++) { var v = src[i]; Color c = At((v.position.x - lo) / Mathf.Max(1f, hi - lo)); c.a = v.color.a / 255f; v.color = c; v.position += o; dst.Add(v); } } dst.AddRange(src); vh.Clear(); vh.AddUIVertexTriangleStream(dst);
        }
    }

    /// <summary>Slides and fades a block in, with an optional delay, for staggered menus.</summary>
    public sealed class Reveal : MonoBehaviour
    {
        CanvasGroup g; RectTransform r; Vector2 home, from; float t, delay;
        public static RectTransform On(RectTransform r, float delay, float dx = 0f, float dy = -18f) { var a = r.gameObject.AddComponent<Reveal>(); a.r = r; a.g = Ui.Group(r); a.home = r.anchoredPosition; a.from = new Vector2(dx, dy); a.delay = delay; a.g.alpha = 0f; r.anchoredPosition = a.home + a.from; return r; }
        void Update() { if (delay > 0f) { delay -= Mathf.Min(0.05f, Time.unscaledDeltaTime); return; } t = Mathf.Min(1f, t + Mathf.Min(0.05f, Time.unscaledDeltaTime) * 4.2f); float k = 1f - Mathf.Pow(1f - t, 3f); g.alpha = k; r.anchoredPosition = home + from * (1f - k); if (t >= 1f) Destroy(this); }
    }
}

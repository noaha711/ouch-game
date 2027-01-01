// What you see while playing: score, combo, the Ouch plasters, floating points,
// comic-book words, the X-ray, the arena card and the on-screen buttons.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace Ouch
{
    public sealed class Hud : MonoBehaviour
    {
        OuchGame G { get { return OuchGame.I; } }
        /// <summary>Everything that is only there during a throw hangs on this.</summary>
        public RectTransform Play { get { return play; } }
        int built = -1; bool playing, aiming, teach; float teachT, briefT, shownScore, scorePunch, comboPunch, flashA, flareA, speedA, bannerT = 99f, noticeT = 99f, xrayT = 99f, gripA; int lastOuch = -1; string briefName, briefText;
        RectTransform root, play, stick, knob, bannerR, noticeR, xray, brief, combo, timer, arenaCard, replay, hand, teachBox, power; Text score, best, comboX, comboN, timerV, bannerT_, noticeT_, hint, powerT, xrayName, xraySev, arenaName, arenaGoal, arenaValue, arenaTime, replayTag; Image comboFill, timerFill, flash, flare, speed, powerFill, grabRing, replayFill, arenaFill; readonly Image[] plaster = new Image[4]; readonly RectTransform[,] torn = new RectTransform[4, 2]; readonly float[] tear = new float[4]; readonly Image[] bones = new Image[Actor.Core], cracks = new Image[Actor.Core]; Tap grab, pose;
        sealed class Floater { public Text t; public RectTransform r; public Vector3 at; public float age = 99f, life, size, tilt, lift, home, at_; public bool word, fresh, low; } readonly List<Floater> floats = new List<Floater>(); int nextFloat;
        static readonly Color teal = M.Hex(0x3ad6cf), amber = M.Hex(0xffb02e), pink = M.Hex(0xff4d8d);

        public static Hud Create(Transform parent) { Ui.Create(parent); var go = new GameObject("Hud"); go.transform.SetParent(parent, false); var h = go.AddComponent<Hud>(); h.Build(); return h; }

        // ------------------------------------------------------------------ layout
        void Build()
        {
            built = Ui.Version; if (root != null) Destroy(root.gameObject); floats.Clear(); lastOuch = -1; root = Ui.Fill(Ui.Full, "Hud"); root.SetAsFirstSibling(); float W = Ui.Width, H = Ui.Height; bool tall = Ui.Tall;
            flare = Whole("flare", new Color(1f, 0.45f, 0.1f, 0f)); speed = Whole("speed", new Color(1f, 1f, 1f, 0f)); var world = Ui.Fill(root, "Floaters"); for (int i = 0; i < 30; i++) { bool w = i >= 24; var t = Ui.Label(world, "", 0f, 0f, 10f, 10f, w ? 34f : 19f, Color.white); Ui.Edge(t, new Color(0.02f, 0.03f, 0.05f, 0.95f), w ? 2.4f : 1.5f); t.rectTransform.anchorMin = t.rectTransform.anchorMax = Vector2.zero; t.gameObject.SetActive(false); floats.Add(new Floater { t = t, r = t.rectTransform, word = w }); }
            var safe = Ui.Fill(root, "Safe"); safe.anchorMin = Ui.Safe.anchorMin; safe.anchorMax = Ui.Safe.anchorMax; play = Ui.Fill(safe, "Play");

            // top left: buttons, points, combo
            Pill(play, "pause", "PAUSE", 10f, 8f, () => G.Pause(true)); Pill(play, "retry", "RETRY", 108f, 8f, () => G.Retry());
            Ui.Drop(Ui.Label(play, "POINTS", 14f, 50f, 120f, 16f, 12f, new Color(0.85f, 0.9f, 0.95f, 0.9f), TextAnchor.MiddleLeft)); score = Ui.Label(play, "0", 14f, 64f, 300f, 50f, 40f, Color.white, TextAnchor.MiddleLeft); score.rectTransform.pivot = new Vector2(0f, 0.5f); score.rectTransform.anchoredPosition = new Vector2(14f, -89f); score.gameObject.AddComponent<Neon>(); best = Ui.Drop(Ui.Label(play, "", 14f, 114f, 200f, 16f, 12f, new Color(0.85f, 0.9f, 0.95f, 0.85f), TextAnchor.MiddleLeft));
            combo = Ui.Box(play, "combo", 12f, 136f, 170f, 54f); combo.pivot = new Vector2(0f, 1f); combo.anchoredPosition = new Vector2(12f, -136f); comboX = Ui.Edge(Ui.Label(combo, "x1", 0f, 0f, 90f, 38f, 32f, M.Hex(0xffd166), TextAnchor.MiddleLeft), new Color(0.2f, 0.08f, 0f, 0.9f), 1.6f); comboN = Ui.Drop(Ui.Label(combo, "", 84f, 8f, 90f, 24f, 14f, Color.white, TextAnchor.MiddleLeft)); Ui.Round(combo, "round", 0f, 41f, 150f, 7f, 3.5f, new Color(0f, 0f, 0f, 0.5f)); comboFill = Ui.Round(combo, "round", 0f, 41f, 150f, 7f, 3.5f, M.Hex(0xffb02e));

            // top right: the Ouch meter and the countdown
            float mw = tall ? 176f : 196f, mx = W - mw - 10f; var meter = Ui.Box(play, "ouch", mx, 8f, mw, 66f); Ui.Round(meter, "round", 0f, 0f, mw, 34f, 17f, new Color(0.03f, 0.03f, 0.06f, 0.82f)); Shade.On(Ui.Round(meter, "line", 0f, 0f, mw, 34f, 17f, Color.white), pink, teal, true); var tx = Ui.Label(meter, "OUCH", 0f, 0f, mw, 34f, 20f, Color.white); Ui.Edge(tx, new Color(1f, 0.2f, 0.5f, 0.55f), 1.4f);
            for (int i = 0; i < 4; i++) { float s = mw / 4f, x = s * i + (s - 42f) * 0.5f; plaster[i] = Ui.Img(meter, "bandaid", x, 41f, 42f, 20f, Color.white); torn[i, 0] = Ui.Img(meter, "bandaid_l", x, 41f, 42f, 20f, Color.white).rectTransform; torn[i, 1] = Ui.Img(meter, "bandaid_r", x, 41f, 42f, 20f, Color.white).rectTransform; tear[i] = 99f; torn[i, 0].gameObject.SetActive(false); torn[i, 1].gameObject.SetActive(false); }
            timer = Ui.Card(play, mx, 84f, mw, 58f, M.Hex(0xff4d5e), 14f); Ui.Label(timer, "TURN ENDS", 0f, 5f, mw, 16f, 11f, M.Hex(0xffb3bc)); timerV = Ui.Label(timer, "6.0", 0f, 17f, mw, 28f, 24f, Color.white); Ui.Round(timer, "round", 14f, 47f, mw - 28f, 5f, 2.5f, new Color(1f, 1f, 1f, 0.15f)); timerFill = Ui.Round(timer, "round", 14f, 47f, mw - 28f, 5f, 2.5f, M.Hex(0xff4d5e)); timer.gameObject.SetActive(false);
            arenaCard = Ui.Card(play, mx, 84f, mw, 96f, amber, 14f); arenaName = Ui.Fit(Ui.Label(arenaCard, "", 10f, 6f, mw - 20f, 20f, 13f, M.Hex(0xffd166))); arenaGoal = Ui.Fit(Ui.Label(arenaCard, "", 10f, 25f, mw - 20f, 14f, 10f, new Color(0.8f, 0.87f, 0.93f), TextAnchor.MiddleCenter, false)); arenaValue = Ui.Fit(Ui.Label(arenaCard, "", 10f, 40f, mw * 0.55f, 28f, 18f, Color.white, TextAnchor.MiddleLeft)); arenaTime = Ui.Label(arenaCard, "", mw * 0.6f, 40f, mw * 0.4f - 12f, 28f, 18f, teal, TextAnchor.MiddleRight); Ui.Round(arenaCard, "round", 12f, 76f, mw - 24f, 6f, 3f, new Color(1f, 1f, 1f, 0.14f)); arenaFill = Ui.Round(arenaCard, "round", 12f, 76f, mw - 24f, 6f, 3f, teal); arenaCard.gameObject.SetActive(false);

            // middle: banners, notices, X-ray
            noticeR = Ui.Box(play, "notice", 0f, tall ? H * 0.255f : H * 0.17f, W, 30f); noticeT_ = Ui.Edge(Ui.Label(noticeR, "", 0f, 0f, W, 30f, 21f, Color.white), new Color(0f, 0f, 0f, 0.85f), 1.5f); bannerR = Ui.Box(play, "banner", 0f, tall ? H * 0.18f : H * 0.24f, W, 52f); bannerT_ = Ui.Edge(Ui.Label(bannerR, "", 0f, 0f, W, 52f, tall ? 27f : 33f, Color.white), new Color(0f, 0f, 0f, 0.9f), 2f); noticeR.gameObject.SetActive(false); bannerR.gameObject.SetActive(false);
            float xh = tall ? 178f : 150f, xw = xh * 0.8f; xray = Ui.Card(play, 10f, tall ? H - xh - 150f : H - xh - 16f, xw, xh, M.Hex(0x6fd3ff), 14f); Skeleton(xray, xw * 0.5f - (xh - 40f) * 0.2273f, 6f, xh - 40f, bones, cracks); xrayName = Ui.Fit(Ui.Label(xray, "", 6f, xh - 35f, xw - 12f, 17f, 13f, Color.white)); xraySev = Ui.Fit(Ui.Label(xray, "", 6f, xh - 19f, xw - 12f, 14f, 11f, M.Hex(0xff6b7d))); xray.gameObject.SetActive(false);

            // bottom: hint, power, buttons
            hint = Ui.Edge(Ui.Label(play, "PULL BACK ANYWHERE, LET GO TO FLING", 0f, H - (tall ? 62f : 40f), W, 24f, tall ? 14f : 15f, Color.white), new Color(0f, 0f, 0f, 0.8f), 1.4f); power = Ui.Box(play, "power", W * 0.5f - 110f, H - (tall ? 108f : 82f), 220f, 34f); Ui.Round(power, "round", 0f, 20f, 220f, 12f, 6f, new Color(0f, 0f, 0f, 0.55f)); powerFill = Ui.Round(power, "round", 2f, 22f, 100f, 8f, 4f, Color.white); powerT = Ui.Edge(Ui.Label(power, "", 0f, -4f, 220f, 20f, 16f, Color.white), new Color(0f, 0f, 0f, 0.85f), 1.3f);
            float b = tall ? 82f : 76f; grab = Round_(play, "hand", "GRAB", W - b - 14f, H - b - (tall ? 40f : 16f), b, teal, out grabRing); grab.Hold = on => G.HoldGrab(on); Image unused; pose = Round_(play, "star", "POSE", W - b * 2f - 28f, H - b - (tall ? 40f : 16f), b, M.Hex(0xc9a4ff), out unused); pose.Hold = on => G.HoldPose(on);
            stick = Ui.Img(root, "ring", 0f, 0f, 130f, 130f, new Color(1f, 1f, 1f, 0.32f)).rectTransform; stick.anchorMin = stick.anchorMax = Vector2.zero; knob = Ui.Img(root, "dot", 0f, 0f, 46f, 46f, new Color(1f, 1f, 1f, 0.5f)).rectTransform; knob.anchorMin = knob.anchorMax = Vector2.zero; stick.gameObject.SetActive(false); knob.gameObject.SetActive(false);

            // first-time coach, arena briefing, replay bars
            teachBox = Ui.Box(safe, "teach", W * 0.5f - 150f, tall ? H * 0.5f : H * 0.3f, 300f, 220f); Ui.Edge(Ui.Label(teachBox, "PULL BACK...", 0f, 0f, 300f, 30f, 22f, M.Hex(0xffd166)), new Color(0f, 0f, 0f, 0.85f), 1.6f); hand = Ui.Img(teachBox, "hand", 126f, 40f, 48f, 48f, Color.white).rectTransform; teachBox.gameObject.SetActive(false);
            brief = Ui.Box(safe, "brief", W * 0.5f - 170f, tall ? H * 0.3f : H * 0.24f, 340f, 126f); brief.gameObject.SetActive(false);
            replay = Ui.Fill(root, "Replay"); float bar = tall ? 74f : 46f; var top = Ui.Fill(replay, "top"); top.anchorMin = new Vector2(0f, 1f); top.offsetMin = new Vector2(0f, -bar); top.gameObject.AddComponent<Image>().color = Color.black; var bot = Ui.Fill(replay, "bottom"); bot.anchorMax = new Vector2(1f, 0f); bot.offsetMax = new Vector2(0f, bar); bot.gameObject.AddComponent<Image>().color = Color.black; var rs = Ui.Fill(replay, "safe"); rs.anchorMin = Ui.Safe.anchorMin; rs.anchorMax = Ui.Safe.anchorMax;
            Ui.Img(rs, "dot", 18f, 14f, 14f, 14f, M.Hex(0xff3b4e)); replayTag = Ui.Label(rs, "INSTANT REPLAY", 40f, 8f, 260f, 26f, 17f, Color.white, TextAnchor.MiddleLeft); Ui.Round(rs, "round", 18f, H - 14f, W - 36f, 5f, 2.5f, new Color(1f, 1f, 1f, 0.25f)); replayFill = Ui.Round(rs, "round", 18f, H - 14f, 20f, 5f, 2.5f, M.Hex(0xff3b4e)); var skip = Ui.Card(rs, W - 104f, 4f, 94f, 32f, Color.white, 12f, 0.7f); Ui.Label(skip, "SKIP", 0f, 0f, 94f, 32f, 14f, Color.white); Ui.Button(skip, () => G.Replay.Finish()); replay.gameObject.SetActive(false);
            flash = Whole(null, new Color(1f, 1f, 1f, 0f)); flash.transform.SetAsLastSibling(); play.gameObject.SetActive(playing); SetAim(aiming);
        }
        Image Whole(string sprite, Color c) { var r = Ui.Fill(root, sprite ?? "flash"); var i = r.gameObject.AddComponent<Image>(); if (sprite != null) i.sprite = Assets.Sprite("Ui/" + sprite); i.color = c; i.raycastTarget = false; return i; }
        static void Pill(Transform p, string icon, string text, float x, float y, System.Action go) { var r = Ui.Card(p, x, y, 92f, 34f, M.Hex(0xff6a8a), 17f, 0.9f); Ui.Img(r, icon, 12f, 9f, 16f, 16f, Color.white); Ui.Label(r, text, 30f, 0f, 58f, 34f, 12.5f, Color.white); Ui.Button(r, go); }
        static Tap Round_(Transform p, string icon, string text, float x, float y, float s, Color c, out Image ring) { var r = Ui.Box(p, text, x, y, s, s); Ui.Img(r, "disc", 0f, 0f, s, s, new Color(0.03f, 0.05f, 0.08f, 0.62f)); Ui.Img(r, "ring", 0f, 0f, s, s, new Color(c.r, c.g, c.b, 0.4f)); ring = Ui.Img(r, "ring", 0f, 0f, s, s, c); ring.type = Image.Type.Filled; ring.fillMethod = Image.FillMethod.Radial360; ring.fillOrigin = 2; ring.fillAmount = 0f; Ui.Img(r, icon, s * 0.3f, s * 0.17f, s * 0.4f, s * 0.4f, Color.white); Ui.Label(r, text, 0f, s * 0.6f, s, s * 0.22f, s * 0.15f, Color.white); return Ui.Button(r, null, null); }
        static readonly string[] boneFiles = { "pelvis", "ribs", "skull", "humerusL", "forearmL", null, "humerusR", "forearmR", null, "femurL", "tibiaL", null, "femurR", "tibiaR", null };
        /// <summary>The X-ray figure. Each bone is its own picture so it can glow when it breaks.</summary>
        public static void Skeleton(Transform p, float x, float y, float height, Image[] bones, Image[] cracks) { float w = height * 200f / 440f; for (int i = 0; i < boneFiles.Length; i++) { if (boneFiles[i] == null) continue; bones[i] = Ui.Img(p, "bones/" + boneFiles[i], x, y, w, height, new Color(0.72f, 0.88f, 1f, 0.8f)); cracks[i] = Ui.Img(p, "bones/" + boneFiles[i] + "_crack", x, y, w, height, new Color(1f, 1f, 1f, 0f)); } }
        public static Color BoneColor(int rank) { return rank >= 3 ? M.Hex(0xff3b4e) : rank == 2 ? M.Hex(0xff8a3d) : rank == 1 ? M.Hex(0xffd166) : new Color(0.72f, 0.88f, 1f, 0.75f); }

        // ------------------------------------------------------------------ state
        public void ShowPlay(bool on) { playing = on; play.gameObject.SetActive(on); if (on) Shouts(); if (!on) { stick.gameObject.SetActive(false); knob.gameObject.SetActive(false); brief.gameObject.SetActive(false); teachBox.gameObject.SetActive(false); xray.gameObject.SetActive(false); speed.color = flare.color = new Color(1f, 1f, 1f, 0f); foreach (var f in floats) { f.age = 99f; f.t.gameObject.SetActive(false); } } }
        /// <summary>On tall screens the shouts and the briefing keep clear of the window with the flyer's face.</summary>
        void Shouts()
        {
            bool tall = Ui.Tall; float W = Ui.Width, H = Ui.Height, low = tall && G.FaceCam != null && G.FaceCam.Allowed ? (G.Arena != null ? 188f : 150f) + 114f : 0f; Ui.Put(bannerR, 0f, Mathf.Max(low, H * (tall ? 0.18f : 0.24f)), W, 52f); Ui.Put(noticeR, 0f, low > 0f ? Mathf.Max(low + 50f, H * 0.255f) : H * (tall ? 0.255f : 0.17f), W, 30f); Ui.Put(brief, W * 0.5f - 170f, Mathf.Max(low, H * (tall ? 0.3f : 0.24f)), 340f, 126f);
        }
        public void SetAim(bool on)
        {
            aiming = on; Shouts(); hint.gameObject.SetActive(on); power.gameObject.SetActive(false); grab.gameObject.SetActive(!on); pose.gameObject.SetActive(!on); combo.gameObject.SetActive(false); timer.gameObject.SetActive(false); score.gameObject.SetActive(true); if (on) { shownScore = 0f; score.text = "0"; xray.gameObject.SetActive(false); long b = Progress.Get("best." + (G.World != null ? G.World.Id : "")); best.text = "BEST " + M.Num(b); Plasters(OuchGame.Tune.ouchMax, true); ArenaTick(G.Arena); }
        }
        public void Teach() { teach = true; teachT = 0f; teachBox.gameObject.SetActive(true); } public void EndTeach() { teach = false; teachBox.gameObject.SetActive(false); }
        public void Brief(string name, string text) { briefName = name; briefText = text; briefT = 5.5f; Ui.Clear(brief); var c = Ui.Card(brief, 0f, 0f, 340f, 126f, amber); Ui.Label(c, "OBJECTIVE", 0f, 9f, 340f, 16f, 11f, M.Hex(0xffb02e)); Ui.Fit(Ui.Label(c, name, 14f, 25f, 312f, 30f, 24f, Color.white)); Ui.Para(c, text, 18f, 58f, 304f, 60f, 14f, new Color(0.85f, 0.9f, 0.95f), TextAnchor.UpperCenter); brief.gameObject.SetActive(true); Ui.Group(brief).alpha = 1f; }
        public void ReplayBar(bool on) { replay.gameObject.SetActive(on); } public void ReplayAt(float f, bool slow) { Ui.Put(replayFill.rectTransform, 18f, Ui.Height - 14f, Mathf.Max(6f, (Ui.Width - 36f) * f), 5f); replayTag.text = slow ? "SLOW MOTION" : "INSTANT REPLAY"; }
        public bool Over(Vector2 p) { return Ui.Hit(p); }
        public static string TrickName(Trick t) { switch (t) { case Trick.Starfish: return "THE STARFISH"; case Trick.Cannonball: return "CANNONBALL"; case Trick.Superhero: return "SUPERHERO"; case Trick.Praying: return "LAST PRAYER"; case Trick.Splits: return "THE SPLITS"; case Trick.Lounge: return "SUNBATHER"; default: return ""; } }

        // ------------------------------------------------------------------ moments
        public void Notice(string text, Color c) { noticeT_.text = text; noticeT_.color = c; noticeT = 0f; noticeR.gameObject.SetActive(true); }
        public void Banner(string text, Color c) { bannerT_.text = text; bannerT_.color = c; bannerT = 0f; bannerR.gameObject.SetActive(true); float room = Ui.Width - 24f; bannerT_.fontSize = Mathf.RoundToInt(Mathf.Min(Ui.Tall ? 28f : 34f, room / Mathf.Max(6f, text.Length * 0.68f))); }
        Floater Free(bool word) { int lo = word ? 24 : 0, n = word ? 6 : 24; for (int i = 0; i < n; i++) if (floats[lo + i].age >= floats[lo + i].life) return floats[lo + i]; nextFloat++; return floats[lo + nextFloat % n]; }
        public void Pop(string text, Vector3 at, Color c, float size) { if (!playing) return; var f = Free(false); f.t.text = text; f.t.color = c; f.at = at + Random.insideUnitSphere * 0.35f; f.age = 0f; f.life = 1.05f + size * 0.2f; f.size = size; f.tilt = Random.Range(-5f, 5f); f.t.gameObject.SetActive(true); scorePunch = Mathf.Min(1f, scorePunch + 0.45f); f.r.SetAsLastSibling(); f.lift = 0f; f.fresh = true; Place(f);
        }
        public void Word(string text, Vector3 at, Color c) { if (!playing) return; var f = Free(true); f.t.text = text; f.t.color = c; f.at = at; f.age = 0f; f.life = 0.95f; f.size = 1f; f.tilt = Random.Range(-14f, 14f); f.t.gameObject.SetActive(true); f.r.SetAsLastSibling(); f.lift = 0f; f.fresh = true; Place(f); }
        public void Flash(Color c) { flash.color = c; flashA = c.a; } public void Flare(float a) { flareA = Mathf.Max(flareA, Mathf.Min(a, 0.32f)); }
        public void Bone(int part) { part = Injuries.BoneOf(part); int rank = G.Run.Hurt.Level[part]; for (int i = 0; i < Actor.Core; i++) if (bones[i] != null) { int k = G.Run.Hurt.Level[i]; bones[i].color = BoneColor(k); cracks[i].color = new Color(1f, 1f, 1f, k > 0 ? 1f : 0f); } xrayName.text = Injuries.Name(part); xraySev.text = Injuries.Severity(rank); xraySev.color = BoneColor(rank); xrayT = 0f; xrayPart = part; xray.gameObject.SetActive(true); Flare(0.35f + rank * 0.18f); } int xrayPart;

        void Place(Floater f)
        {
            Vector3 s = G.Rig.Cam.WorldToScreenPoint(f.at); bool show = s.z > 0.2f; if (!show) { f.r.anchoredPosition = new Vector2(-500f, -500f); return; } float k = f.age / f.life, near = Mathf.Clamp(14f / Mathf.Max(5f, s.z), 0.62f, 1.15f), punch = f.word ? Mathf.LerpUnclamped(0.3f, 1f, Back(Mathf.Clamp01(f.age * 7f))) : Mathf.LerpUnclamped(0.5f, 1f, Back(Mathf.Clamp01(f.age * 8f))); float wide = Screen.width / Ui.Unit, half = f.word ? 60f : Mathf.Min(wide * 0.45f, 10f + f.t.text.Length * 5.9f * f.size * near), x = Mathf.Clamp(s.x / Ui.Unit, half, wide - half), y = Mathf.Clamp(s.y / Ui.Unit, 40f, Screen.height / Ui.Unit - 40f);
            f.home = Mathf.Min(Screen.height / Ui.Unit - 26f, y + (f.word ? 10f * k : 54f * (1f - (1f - k) * (1f - k)))); f.r.anchoredPosition = new Vector2(x, f.home + f.lift); f.r.localScale = Vector3.one * (f.size * near * punch); f.r.localRotation = Quaternion.Euler(0f, 0f, f.tilt); Color c = f.t.color; c.a = 1f - M.Smooth(0.62f, 1f, k); f.t.color = c;
        }
        static float High(Floater f) { return (f.word ? 19f : 11.5f * f.size) + Wide(f) * Mathf.Abs(f.tilt) * 0.0095f; }
        static float Wide(Floater f) { return f.t.text.Length * (f.word ? 10.5f : 5.4f * f.size); }
        readonly List<Floater> stack = new List<Floater>();
        /// <summary>Pop-ups and comic words never print over each other or over the two headlines. Those born in the upper part of the screen
        /// slide below whatever is in their way, those born near the bottom climb above it, and once in a column they keep their order.</summary>
        void Spread(float dt)
        {
            float h = Ui.Height, w = Ui.Width, mid = w * 0.5f, floor = h * 0.42f; bool tall = Ui.Tall; stack.Clear();
            foreach (var f in floats)
            {
                if (f.age >= f.life || f.r.anchoredPosition.x < -400f) continue; if (f.home < 132f && f.r.anchoredPosition.x > w - 210f) f.home = 132f; // clear of the buttons
                if (f.fresh) { f.low = f.home < floor; f.at_ = f.home; } int k = stack.Count; stack.Add(f); while (k > 0 && Later(stack[k - 1], f)) { stack[k] = stack[k - 1]; k--; } stack[k] = f;
            }
            for (int i = 0; i < stack.Count; i++)
            {
                var f = stack[i]; float x = f.r.anchoredPosition.x, y = f.home, wide = Wide(f), high = High(f);
                for (int pass = 0; pass < 2; pass++)
                {
                    for (int k = 0; k < 2; k++)
                    {
                        if (k == 0 ? noticeT >= 1.3f : bannerT >= 1.9f) continue; var line = k == 0 ? noticeT_ : bannerT_; float at = h - (k == 0 ? h * (tall ? 0.255f : 0.17f) + 15f : h * (tall ? 0.18f : 0.24f) + 26f), need = high + (k == 0 ? 13f : 19f);
                        if (Mathf.Abs(y - at) < need && Mathf.Abs(x - mid) < wide + line.text.Length * line.fontSize * 0.34f) y = at - need;
                    }
                    for (int j = 0; j < i; j++) { var g = stack[j]; float need = high + High(g); if (Mathf.Abs(x - g.r.anchoredPosition.x) < wide + Wide(g) && (f.low == g.low ? (f.low ? y < g.at_ + need : y > g.at_ - need) : Mathf.Abs(y - g.at_) < need)) y = g.at_ + (f.low ? need : -need); }
                }
                y = Mathf.Min(y, h - 26f); f.at_ = y; f.lift = f.fresh ? y - f.home : M.Ease(f.lift, y - f.home, 26f, dt); f.fresh = false; f.r.anchoredPosition = new Vector2(x, f.home + f.lift);
                if (f.home + f.lift < 124f && x + wide > w - 208f) { Color c = f.t.color; c.a = 0f; f.t.color = c; } // nothing covers the buttons
            }
        }
        /// <summary>The upper ones from the top down, then the lower ones from the bottom up.</summary>
        static bool Later(Floater a, Floater b) { return a.low != b.low ? a.low : a.low ? a.at_ > b.at_ : a.at_ < b.at_; }
        static float Back(float t) { t -= 1f; return 1f + t * t * (2.7f * t + 1.7f); }

        void Plasters(int n, bool snap) { for (int i = 0; i < 4; i++) { bool on = i < n; plaster[i].gameObject.SetActive(on); if (snap) { tear[i] = 99f; torn[i, 0].gameObject.SetActive(false); torn[i, 1].gameObject.SetActive(false); } else if (!on && i < lastOuch) { tear[i] = 0f; torn[i, 0].gameObject.SetActive(true); torn[i, 1].gameObject.SetActive(true); Sound.Flat("breaks/crash_paper_01", 0.5f, 1.4f); } else if (on && i >= lastOuch) { torn[i, 0].gameObject.SetActive(false); torn[i, 1].gameObject.SetActive(false); plaster[i].rectTransform.localScale = Vector3.one * 1.5f; } } lastOuch = n; }

        /// <summary>Every frame of a live run.</summary>
        public void Tick(HeroRun run, Arena arena)
        {
            shownScore = shownScore + (run.Score.Total - shownScore) * (1f - Mathf.Exp(-11f * Time.unscaledDeltaTime)); if (run.Score.Total - shownScore < 1f) shownScore = run.Score.Total; score.text = M.Num((long)shownScore); if (run.Ouch != lastOuch) Plasters(run.Ouch, false);
            int c = run.Score.Combo; bool on = c >= 2; if (combo.gameObject.activeSelf != on) combo.gameObject.SetActive(on); if (on) { string x = "x" + Score.Mult(run.Score.Multiplier); if (comboX.text != x) { comboX.text = x; comboPunch = 1f; comboX.color = Color.Lerp(M.Hex(0xffd166), M.Hex(0xff4d5e), Mathf.InverseLerp(2f, 12f, run.Score.Multiplier)); } comboN.text = c + " HITS"; Ui.Put(comboFill.rectTransform, 0f, 41f, Mathf.Max(7f, 150f * run.Score.ComboLeft(OuchGame.Clock)), 7f); }
            bool grace = run.Grace >= 0f; if (timer.gameObject.activeSelf != grace) timer.gameObject.SetActive(grace); if (grace) { timerV.text = Mathf.Max(0f, run.Grace).ToString("0.0"); float w = timer.sizeDelta.x - 28f; Ui.Put(timerFill.rectTransform, 14f, 47f, Mathf.Max(5f, w * run.Grace / OuchGame.Tune.graceSeconds), 5f); timer.anchoredPosition = new Vector2(timer.anchoredPosition.x, -(arena != null ? 188f : 84f) - 29f); } grabRing.fillAmount = run.GrabLeft; gripA = M.Ease(gripA, run.Holding ? 1f : 0f, 12f, Time.unscaledDeltaTime); grab.transform.localScale = Vector3.one * (1f + 0.08f * gripA); ArenaTick(arena);
            float fast = run.Airborne ? M.Smooth(19f, 40f, run.G.Hero.Velocity.magnitude) : 0f; speedA = M.Ease(speedA, fast, 6f, Time.unscaledDeltaTime); speed.color = new Color(1f, 1f, 1f, speedA * 0.34f); speed.transform.localScale = Vector3.one * (1.04f + 0.03f * Mathf.Sin(Time.unscaledTime * 31f)); Vector2 a, b; bool st = run.Airborne && G.Steering(out a, out b); if (!st) a = b = Vector2.zero; else G.Steering(out a, out b); if (stick.gameObject.activeSelf != st) { stick.gameObject.SetActive(st); knob.gameObject.SetActive(st); } if (st) { Vector2 p = a / Ui.Unit, d = Vector2.ClampMagnitude((b - a) / Ui.Unit, 62f); stick.anchoredPosition = p; knob.anchoredPosition = p + d; }
        }
        void ArenaTick(Arena a)
        {
            bool on = a != null; if (arenaCard.gameObject.activeSelf != on) arenaCard.gameObject.SetActive(on); if (!on) return; float[] m = a.Medals; int have = Arena.Medal(a.D, a.Value); string[] names = { "BRONZE", "SILVER", "GOLD" }; arenaName.text = a.D.name; arenaGoal.text = a.OneShot ? a.D.goal : have >= 3 ? "GOLD IN HAND" : names[have] + " AT " + Arena.Format(a.D, m[have]) + (a.D.launches > 1 ? "   THROW " + Mathf.Min(a.Throw + (aiming ? 1 : 0), a.D.launches) + "/" + a.D.launches : ""); arenaValue.text = Arena.Format(a.D, a.Value); arenaTime.text = a.TimeLeft.ToString("0.0"); arenaTime.color = a.TimeLeft < 10f ? M.Hex(0xff5a6e) : teal; float w = arenaCard.sizeDelta.x - 24f; Ui.Put(arenaFill.rectTransform, 12f, 76f, Mathf.Max(6f, w * Mathf.Clamp01(a.TimeLeft / Mathf.Max(1f, a.D.time))), 6f);
        }
        public void Power(float p, float pitch, float yaw)
        {
            bool on = p > 0.03f; if (power.gameObject.activeSelf != on) { power.gameObject.SetActive(on); hint.gameObject.SetActive(!on && aiming); } if (!on) return; if (briefT > 0.4f) briefT = 0.4f; Color c = Color.Lerp(M.Hex(0x7df0c6), Color.Lerp(M.Hex(0xffd75e), M.Hex(0xff4d5e), M.Smooth(0.6f, 1f, p)), M.Smooth(0.1f, 0.6f, p)); powerFill.color = c; Ui.Put(powerFill.rectTransform, 2f, 22f, Mathf.Max(8f, 216f * p), 8f); powerT.text = Mathf.RoundToInt(p * 100f) + "%   " + Mathf.RoundToInt(pitch * Mathf.Rad2Deg) + "\u00b0"; power.localScale = Vector3.one * (p > 0.97f ? 1f + 0.02f * Mathf.Sin(Time.unscaledTime * 40f) : 1f);
        }

        void Update()
        {
            if (built != Ui.Version) { bool t = teach, br = briefT > 0f && brief.gameObject.activeSelf, rp = replay.gameObject.activeSelf; Build(); if (t) Teach(); if (br) Brief(briefName, briefText); replay.gameObject.SetActive(rp); } float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime);
            foreach (var f in floats) { if (f.age >= f.life) continue; f.age += dt * Mathf.Lerp(0.6f, 1f, Time.timeScale); if (f.age >= f.life) { f.t.gameObject.SetActive(false); continue; } Place(f); } Spread(dt); scorePunch = M.Ease(scorePunch, 0f, 9f, dt); score.transform.localScale = Vector3.one * (1f + 0.14f * scorePunch); comboPunch = M.Ease(comboPunch, 0f, 8f, dt); comboX.transform.localScale = Vector3.one * (1f + 0.35f * comboPunch);
            if (flashA > 0f) { flashA = Mathf.Max(0f, flashA - dt * 1.4f); var c = flash.color; c.a = flashA; flash.color = c; } if (flareA > 0.001f) { flareA = M.Ease(flareA, 0f, 4f, dt); flare.color = new Color(1f, 0.32f, 0.12f, flareA); }
            for (int i = 0; i < 4; i++) { if (plaster[i].rectTransform.localScale.x > 1.001f) plaster[i].rectTransform.localScale = Vector3.one * M.Ease(plaster[i].rectTransform.localScale.x, 1f, 9f, dt); if (tear[i] > 0.7f) continue; tear[i] += dt; float k = tear[i] / 0.7f, home = plaster[i].rectTransform.anchoredPosition.x, y = plaster[i].rectTransform.anchoredPosition.y; for (int s = 0; s < 2; s++) { float sg = s == 0 ? -1f : 1f; torn[i, s].anchoredPosition = new Vector2(home + sg * 14f * k, y - 26f * k * k); torn[i, s].localRotation = Quaternion.Euler(0f, 0f, -sg * 60f * k); torn[i, s].GetComponent<Image>().color = new Color(1f, 1f, 1f, 1f - k); if (tear[i] > 0.7f) torn[i, s].gameObject.SetActive(false); } }
            if (noticeT < 1.5f) { noticeT += dt; float a = 1f - M.Smooth(1.05f, 1.5f, noticeT); Alpha(noticeT_, a); noticeR.localScale = Vector3.one * Mathf.LerpUnclamped(0.6f, 1f, Back(Mathf.Clamp01(noticeT * 7f))); if (noticeT >= 1.5f) noticeR.gameObject.SetActive(false); } if (bannerT < 2.1f) { bannerT += dt; Alpha(bannerT_, 1f - M.Smooth(1.6f, 2.1f, bannerT)); bannerR.localScale = Vector3.one * Mathf.LerpUnclamped(1.8f, 1f, Back(Mathf.Clamp01(bannerT * 5f))); if (bannerT >= 2.1f) bannerR.gameObject.SetActive(false); }
            if (xrayT < 2.4f) { xrayT += dt; Ui.Group(xray).alpha = Mathf.Clamp01(xrayT * 9f) * (1f - M.Smooth(1.9f, 2.4f, xrayT)); if (bones[xrayPart] != null) { float b = 0.5f + 0.5f * Mathf.Sin(xrayT * 22f); Color c = BoneColor(G.Run.Hurt.Level[xrayPart]); bones[xrayPart].color = Color.Lerp(c, Color.white, b * Mathf.Clamp01(1.2f - xrayT)); } if (xrayT >= 2.4f) xray.gameObject.SetActive(false); }
            if (teach) { teachT += dt; float k = Mathf.Repeat(teachT, 1.9f), d = M.Smooth(0.25f, 1.05f, k) * 110f; hand.anchoredPosition = new Vector2(150f, -64f - d); hand.GetComponent<Image>().color = new Color(1f, 1f, 1f, k < 1.25f ? 1f : 1f - (k - 1.25f) / 0.4f); } if (briefT > 0f && brief.gameObject.activeSelf) { briefT -= dt; Ui.Group(brief).alpha = Mathf.Clamp01(briefT * 2.5f); if (briefT <= 0f) brief.gameObject.SetActive(false); }
        }
        static void Alpha(Text t, float a) { var c = t.color; c.a = a; t.color = c; }
    }
}

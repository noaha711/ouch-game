// CHALLENGE ARENA: fifteen mini-games on the real maps, driven by challenges.json.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    [Serializable] public class MarkerDef { public string kind; public float x, y, z, r; public int index; }
    [Serializable] public class ArenaDef { public string id, cup, cupName, level, name, tagline, brief, hint, mode, kind, unit, goal, layout; public int lower, launches, frames; public float bronze, silver, gold, time, atX, atZ, radius, pinScale, zoneX, zoneZ, zoneR, perMetre, freeMetres; public MarkerDef[] markers; }
    [Serializable] public class ArenaFile { public ArenaDef[] list; }

    public sealed class Arena
    {
        static ArenaDef[] all; public static ArenaDef[] All { get { if (all == null) { var t = Resources.Load<TextAsset>("Ouch/Data/challenges"); all = t != null ? JsonUtility.FromJson<ArenaFile>(t.text).list : new ArenaDef[0]; } return all; } }
        public ArenaDef D { get; private set; } readonly OuchGame g; readonly Transform root; readonly List<Pin> pins = new List<Pin>(); readonly List<Transform> marks = new List<Transform>(); readonly List<Target> targets = new List<Target>();
        public float TimeLeft { get; private set; } public int Throw { get; private set; } public float Value { get; private set; } public bool Finished { get; private set; } bool started; int nextMark, chain, bumpChain; float bumpAt = -9f; readonly List<int[]> frames = new List<int[]>(); int frameBall; bool keepPins;
        sealed class Pin { public Rigidbody rb; public Vector3 home; public bool down; } sealed class Target { public Transform t; public int pts; public bool hit; public Collider c; public Rigidbody rb; public Vector3 home; }

        public static Arena Create(OuchGame g, ArenaDef d) { var a = new Arena(g, d); a.Restart(); return a; }
        Arena(OuchGame game, ArenaDef d) { g = game; D = d; root = new GameObject("Arena").transform; ClearSpace(); }
        /// <summary>The prize wheel: no second goes.</summary>
        public bool OneShot { get { return D.mode == "wheel"; } }
        /// <summary>At the wheel every pull has a fair chance: the weakest reaches its foot, the strongest its top.</summary>
        public float Power(float p) { return OneShot ? Mathf.Lerp(WeakPull, FullPull, p) : p; }
        public float Yaw(float y) { return OneShot ? y * 0.6f : y; }
        public static float WeakPull = 0.72f, FullPull = 0.94f;
        public float SpeedFactor { get { return OneShot ? 0.92f : D.mode == "pin" ? D.level == "themepark" ? 0.56f : 0.72f : 1f; } }
        public float Pitch(float p) { return OneShot ? Mathf.Clamp(0.48f + (p - OuchGame.Tune.pitchBase) * 0.6f, 0.12f, 0.95f) : D.mode == "pin" ? Mathf.Clamp(0.28f + (p - OuchGame.Tune.pitchBase) * 0.33f, 0.04f, 0.46f) : p; }
        public bool KeepScore { get { return D.launches > 1 && Throw > 0 && D.kind != "ring" && D.kind != "splash"; } }
        public bool KeepPins { get { return keepPins; } }
        public float[] Medals { get { return new[] { D.bronze, D.silver, D.gold }; } }
        public static int Medal(ArenaDef d, float v) { if (d.lower != 0) return v <= 0f ? 0 : v <= d.gold ? 3 : v <= d.silver ? 2 : v <= d.bronze ? 1 : 0; return v >= d.gold ? 3 : v >= d.silver ? 2 : v >= d.bronze ? 1 : 0; }
        public static string Format(ArenaDef d, float v) { return d.unit == "M" ? v <= 0f ? "-" : v.ToString("0.0") + " m" : d.unit == "M/S" ? v.ToString("0.0") + " m/s" : d.unit == "BUCKS" ? M.Num((long)v) + " bucks" : M.Num((long)v) + (d.unit == "TARGETS" ? "" : " pts"); }

        public void Restart() { TimeLeft = D.time; Throw = 0; Value = 0f; Finished = started = false; nextMark = chain = bumpChain = 0; frames.Clear(); frameBall = 0; keepPins = false; Build(); }
        public void Respawn() { if (!keepPins) Build(); }
        public void NextThrow(HeroRun run) { long keep = run.Score.Total; run.Prepare(); run.Score.Add(keep); }
        void Wipe() { for (int i = root.childCount - 1; i >= 0; i--) UnityEngine.Object.Destroy(root.GetChild(i).gameObject); pins.Clear(); marks.Clear(); targets.Clear(); wheel = null; wheelBody = null; stuck = false; }
        public void Clear() { if (root != null) UnityEngine.Object.Destroy(root.gameObject); foreach (var p in g.World.Props) if (p != null) p.gameObject.SetActive(true); }

        /// <summary>Moves street furniture out of the play area for lane games.</summary>
        void ClearSpace()
        {
            if (string.IsNullOrEmpty(D.layout)) return; float r = D.layout == "pins" || OneShot ? 7f : D.layout == "ring" ? 3f : 9f; Vector3 c = new Vector3(D.atZ, 0f, D.atX); bool lane = D.layout == "pins" || OneShot; Vector3 s = g.World.Def.sling;
            foreach (var p in g.World.Props) { Vector3 q = p.transform.position; if (p.Moving && !lane) continue; bool inside = M.Flat(q - c).magnitude < r || lane && Mathf.Abs(q.x) < 3.4f && q.z > s.z && q.z < c.z + 8f; if (inside && q.y < 6f) p.gameObject.SetActive(false); }
        }
        GameObject Box(string n, Vector3 p, Vector3 s, Color c, bool dynamic, float mass, bool round = false)
        {
            var go = new GameObject(n) { layer = Layers.Props }; go.transform.SetParent(root, false); go.transform.position = p; var vis = new GameObject("mesh") { layer = Layers.Props }; vis.transform.SetParent(go.transform, false); vis.transform.localScale = s; vis.AddComponent<MeshFilter>().sharedMesh = round ? Assets.Drum : Assets.Cube; var r = vis.AddComponent<MeshRenderer>(); var m = new Material(Assets.Shader("World")); m.SetFloat("_Dynamic", 1f); m.SetColor("_Tint", c); r.sharedMaterial = m;
            if (round) { var cc = go.AddComponent<CapsuleCollider>(); cc.radius = s.x * 0.5f; cc.height = s.y; } else go.AddComponent<BoxCollider>().size = s; if (dynamic) { var rb = go.AddComponent<Rigidbody>(); rb.mass = mass; rb.SetDamping(0.05f, 0.25f); } return go;
        }
        Transform Ring(Vector3 p, float r, Color c, bool flat, string tex = "Fx/hoop") { var go = new GameObject("mark") { layer = Layers.Zone }; go.transform.SetParent(root, false); go.transform.position = p; go.transform.rotation = flat ? Quaternion.Euler(90f, 0f, 0f) : Quaternion.identity; go.transform.localScale = Vector3.one * (r * 2.25f); go.AddComponent<MeshFilter>().sharedMesh = Assets.Quad; var m = new Material(Assets.Shader("Particle")); m.SetTexture("_MainTex", Assets.Tex(tex)); m.SetFloat("_Add", 1f); m.SetColor("_Tint", c * 1.7f); m.SetFloat("_Cull", 0f); var mr = go.AddComponent<MeshRenderer>(); mr.sharedMaterial = m; mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; return go.transform; }

        void Build()
        {
            Wipe(); Vector3 c = new Vector3(D.atZ, 0f, D.atX); float y = Ground(c);
            switch (D.layout)
            {
                case "pins": { float k = D.pinScale; int n = 0; for (int row = 0; row < 4; row++) for (int i = 0; i <= row; i++) { Vector3 p = new Vector3(c.x + (i - row * 0.5f) * 0.92f * k, y + 0.62f * k, c.z + row * 0.8f * k); var go = Box("pin" + n++, p, new Vector3(0.34f * k, 1.24f * k, 0.34f * k), row % 2 == 0 ? new Color(0.92f, 0.9f, 0.86f) : new Color(0.9f, 0.86f, 0.8f), true, 7f, true); var band = new GameObject("band"); band.transform.SetParent(go.transform, false); band.transform.localPosition = Vector3.up * 0.3f * k; band.transform.localScale = new Vector3(0.36f * k, 0.12f * k, 0.36f * k); band.AddComponent<MeshFilter>().sharedMesh = Assets.Drum; var m = new Material(Assets.Shader("World")); m.SetFloat("_Dynamic", 1f); m.SetColor("_Tint", new Color(0.7f, 0.04f, 0.06f)); band.AddComponent<MeshRenderer>().sharedMaterial = m; pins.Add(new Pin { rb = go.GetComponent<Rigidbody>(), home = p }); } break; }
                case "wheel": BuildWheel(new Vector3(c.x, y, c.z)); break;
                case "hunt": { var rnd = new System.Random(7); for (int i = 0; i < 8; i++) { bool gold = i == 7, hid = i % 3 == 2; Vector3 p = c + new Vector3((float)(rnd.NextDouble() * 13.0 - 6.5), 0f, i * 3.4f - 9f); Panel(p, gold ? 500 : hid ? 350 : 200, gold ? M.Hex(0xffc83a) : hid ? M.Hex(0x9a5cff) : M.Hex(0xe8402e)); } break; }
                case "park-boards": for (int i = 0; i < 7; i++) Panel(new Vector3(c.x + 11.6f, 0f, c.z + 2f + i * 4.1f), 1, i % 2 == 0 ? M.Hex(0xe8402e) : M.Hex(0x2f8fe8)); break;
                case "barrels": for (int i = 0; i < 11; i++) { float a = i * Mathf.PI * 2f / 10f, r = i == 10 ? 0f : 4.4f; var p = c + new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r); p.y = Ground(p) + 0.55f; var go = Box("barrel", p, new Vector3(0.72f, 1.1f, 0.72f), M.Hex(0xc8281e), true, 24f, true); targets.Add(new Target { t = go.transform, pts = 200, c = go.GetComponent<Collider>(), rb = go.GetComponent<Rigidbody>(), home = p }); } break;
                case "bumpers": for (int i = 0; i < 9; i++) { Vector3 p = c + new Vector3(((i * 5) % 9 - 4f) * 1.55f, 0f, (i - 4f) * 2.7f); p.y = Ground(p) + 0.7f; var go = Box("bumper", p, new Vector3(1.5f, 1.4f, 1.5f), i % 2 == 0 ? M.Hex(0xff4d8d) : M.Hex(0x3ad6cf), false, 0f, true); targets.Add(new Target { t = go.transform, pts = 100, c = go.GetComponent<Collider>(), home = p }); } if (D.zoneR > 0f) marks.Add(Ring(new Vector3(D.zoneZ, 0.12f, D.zoneX), D.zoneR, M.Hex(0xffd75e), true, "Fx/target")); break;
                case "ring": marks.Add(Ring(new Vector3(c.x, y + 0.14f, c.z), D.radius, M.Hex(0xffd75e), true, "Fx/target")); marks.Add(Ring(new Vector3(c.x, y + 0.13f, c.z), D.radius * 2.4f, M.Hex(0xff4d5e), true)); break;
            }
            if (D.markers != null) foreach (var k in D.markers) { bool pad = k.kind == "pad", buoy = k.kind == "buoy"; marks.Add(Ring(new Vector3(k.z, pad ? 0.14f : buoy ? 0.5f : k.y, k.x), k.r, pad ? M.Hex(0x7df0c6) : buoy ? M.Hex(0xff8a3c) : M.Hex(0x7dd3ff), pad || buoy, pad || buoy ? "Fx/target" : "Fx/hoop")); }
        }
        // ---- the prize wheel
        const float WheelR = 5.3f; Transform wheel; Rigidbody wheelBody; float wheelTurn, stuckAt; bool stuck;
        void BuildWheel(Vector3 at)
        {
            Vector3 hub = at + Vector3.up * (WheelR + 0.75f); foreach (float s in new[] { -1f, 1f }) { var leg = Box("post", new Vector3(at.x + s * 2.2f, at.y + 3.1f, at.z + 0.75f), new Vector3(0.42f, 6.6f, 0.42f), M.Hex(0x3a2f38), false, 0f); leg.transform.rotation = Quaternion.Euler(0f, 0f, s * 14f); }
            Box("foot", at + new Vector3(0f, 0.2f, 0.75f), new Vector3(7.6f, 0.4f, 1.5f), M.Hex(0x5a2430), false, 0f); var axle = Box("axle", hub + Vector3.forward * 0.45f, new Vector3(0.7f, 0.7f, 0.7f), M.Hex(0xd9a441), false, 0f); axle.transform.rotation = Quaternion.Euler(0f, 0f, 45f);
            var go = new GameObject("wheel") { layer = Layers.Props }; wheel = go.transform; wheel.SetParent(root, false); wheel.position = hub; wheelBody = go.AddComponent<Rigidbody>(); wheelBody.isKinematic = true; wheelBody.mass = 400f; wheelBody.interpolation = RigidbodyInterpolation.Interpolate;
            for (int i = 0; i < 3; i++) { var b = new GameObject("face") { layer = Layers.Props }; b.transform.SetParent(wheel, false); b.transform.localRotation = Quaternion.Euler(0f, 0f, i * 60f); b.AddComponent<BoxCollider>().size = new Vector3(WheelR * 1.94f, WheelR, 0.3f); }
            for (int k = 0; k < 2; k++) { var f = new GameObject(k == 0 ? "front" : "back") { layer = Layers.Props }; f.transform.SetParent(wheel, false); f.transform.localPosition = Vector3.forward * (k == 0 ? -0.17f : 0.17f); f.transform.localRotation = k == 0 ? Quaternion.identity : Quaternion.Euler(0f, 180f, 0f); f.transform.localScale = Vector3.one * (WheelR * 2f); f.AddComponent<MeshFilter>().sharedMesh = Assets.Quad; var m = new Material(Assets.Shader("Cutout")); m.SetTexture("_MainTex", Assets.Tex("Ui/wheel")); m.SetFloat("_Dynamic", 1f); if (k == 1) m.SetColor("_Tint", new Color(0.25f, 0.22f, 0.24f)); f.AddComponent<MeshRenderer>().sharedMaterial = m; }
            var glow = Ring(hub + Vector3.back * 0.3f, WheelR * 0.985f, M.Hex(0xffc23a) * 0.5f, false); marks.Add(glow);
        }
        /// <summary>Keeps the wheel turning, also while aiming.</summary>
        public void Idle(float dt) { if (wheel == null || stuck) return; wheelTurn = Mathf.Repeat(wheelTurn - dt * 38f, 360f); wheelBody.MoveRotation(Quaternion.Euler(0f, 0f, wheelTurn)); }
        void HitWheel(Vector3 at)
        {
            if (stuck) return; stuck = true; stuckAt = OuchGame.Clock; Vector3 lp = Quaternion.Inverse(wheel.rotation) * (at - wheel.position); int i = (int)(Mathf.Repeat(Mathf.Atan2(lp.x, lp.y) * Mathf.Rad2Deg + 15f, 360f) / 30f) % Daily.Prizes.Length; Value = Daily.Prizes[i]; bool jackpot = Value >= 4000f;
            foreach (int b in Actor.BodyParts) { var rb = g.Hero.Bodies[b]; rb.SetVel(rb.Vel() * 0.06f); rb.SetSpin(rb.angularVelocity * 0.1f); } g.Hud.Banner(jackpot ? "JACKPOT!!  +" + M.Num((long)Value) : "+" + M.Num((long)Value) + " BUCKS", M.Hex(jackpot ? 0xffd23f : 0x7df0c6)); g.Hud.Word("SPLAT!", at + Vector3.back + Vector3.up, M.Hex(0xffb02e)); Sound.Thump(3, at); Sound.Flat("cash/cash_stack_01", 1f); if (jackpot) Sound.Voice("yell", g.Flyer, at, 1f, 0f); g.Rig.Shake(0.6f); Fx.Confetti(at + Vector3.back, jackpot ? 160 : 60); g.Run.Active();
        }
        void Panel(Vector3 p, int pts, Color c) { p.y = Ground(p) + 1.05f; var go = Box("target", p, new Vector3(1.25f, 1.25f, 0.14f), c, true, 9f); var face = Ring(Vector3.zero, 0.5f, Color.white, false, "Fx/target"); face.SetParent(go.transform, false); face.localPosition = new Vector3(0f, 0f, -0.09f); face.localRotation = Quaternion.identity; go.GetComponent<Rigidbody>().constraints = RigidbodyConstraints.FreezeAll; targets.Add(new Target { t = go.transform, pts = pts, c = go.GetComponent<Collider>(), rb = go.GetComponent<Rigidbody>(), home = p }); }
        static float Ground(Vector3 p) { RaycastHit h; return Physics.Raycast(new Vector3(p.x, 12f, p.z), Vector3.down, out h, 20f, 1 << Layers.World, QueryTriggerInteraction.Ignore) ? h.point.y : 0f; }

        // ------------------------------------------------------------------ rules
        public void Fired() { Throw++; started = true; if (D.mode == "air") nextMark = 0; }
        void Pts(float v, string text, Vector3 at, Color c) { Value += v; g.Hud.Pop(text, at, c, 1.15f); Sound.Ui("ui_confirmation_001", 0.7f, 1f + chain * 0.05f); g.Run.Active(); }
        public void Step(HeroRun run, float dt)
        {
            if (started && !Finished) { TimeLeft = Mathf.Max(0f, TimeLeft - dt); if (TimeLeft <= 0f) { run.Finish("TIME"); return; } } Vector3 p = g.Hero.Centre; Idle(dt); if (stuck && OuchGame.Clock - stuckAt > 2.4f) { run.Finish("PRIZE"); return; }
            foreach (var n in pins) if (!n.down && n.rb != null && Vector3.Dot(n.rb.rotation * Vector3.up, Vector3.up) < 0.72f) { n.down = true; Sound.Any("impacts/impactWood_heavy_", 3, n.rb.position, 0.9f, 1.2f, 0.03f, "000", 0); run.Active(); }
            foreach (var t in targets) { if (t.hit || t.t == null) continue; if (D.layout == "bumpers") { if (M.Flat(p - t.t.position).magnitude < 1.35f && p.y < t.home.y + 1.5f && OuchGame.Clock - bumpAt > 0.12f) Bump(t, p); } }
            if (D.kind == "score" && string.IsNullOrEmpty(D.mode)) Value = run.Score.Total;
            if (D.markers != null && nextMark < D.markers.Length) for (int i = 0; i < D.markers.Length && i < marks.Count; i++) { var k = D.markers[i]; if (i < nextMark || marks[i] == null || !marks[i].gameObject.activeSelf) continue; Vector3 c = marks[i].position; bool pad = k.kind == "pad"; float d = pad || k.kind == "buoy" ? M.Flat(p - c).magnitude : (p - c).magnitude; if (d > k.r + 0.4f || pad && (run.Airborne || p.y > 3f)) continue; bool order = i == nextMark; chain = order ? chain + 1 : 0; Pts(pad ? 900f : 400f + (order ? 150f * chain : 0f), pad ? "LANDED IT! +900" : (order ? "IN ORDER +" : "+") + (400 + (order ? 150 * chain : 0)), c, M.Hex(0x7df0c6)); marks[i].gameObject.SetActive(false); nextMark = Mathf.Max(nextMark, i + 1); Fx.Confetti(c, 18); }
            for (int i = 0; i < marks.Count; i++) if (marks[i] != null && marks[i].gameObject.activeSelf) marks[i].Rotate(0f, 0f, dt * 24f, Space.Self); if (started && run.Airborne == false && run.LiveTime > 3.5f && g.Hero.MeanVelocity.magnitude < 0.5f && !run.Wet && run.Ouch <= 0) run.Finish("REST");
        }
        void Bump(Target t, Vector3 p) { bumpChain = OuchGame.Clock - bumpAt < 3f ? bumpChain + 1 : 0; bumpAt = OuchGame.Clock; Vector3 d = M.Flat(p - t.t.position).normalized; float v = Mathf.Clamp(g.Hero.Velocity.magnitude * 0.8f + 6f, 9f, 17f); g.Hero.Push(d * v + Vector3.up * 5.5f - g.Hero.Velocity); int pts = 100 * (1 << Mathf.Min(5, bumpChain)); chain = bumpChain; Pts(pts, "BUMP +" + pts, t.t.position + Vector3.up, M.Hex(0xff9ac4)); Sound.Any("body/body_bounce_", 2, p, 1f, 1.3f); Fx.Impact(t.t.position + d * 0.8f, 2, M.Hex(0xff9ac4), true); g.Rig.Shake(0.25f); }
        Target Hit(Collider c) { foreach (var t in targets) if (t.c == c && !t.hit) return t; return null; }
        /// <summary>A body part touched arena furniture. True when it was ours.</summary>
        public bool Touch(Collider c, Vector3 v, Vector3 at)
        {
            if (wheel != null && c.transform.IsChildOf(wheel)) { HitWheel(at); return true; } var t = Hit(c); if (t == null) { foreach (var n in pins) if (n.rb != null && c.attachedRigidbody == n.rb) { n.rb.AddForceAtPosition(M.Flat(v) * 2.2f, at, ForceMode.Impulse); return true; } return false; } if (D.layout == "bumpers") return true; if (v.magnitude < 2f) return true; t.hit = true;
            if (D.layout == "barrels") { Boom(t, 0); return true; } if (t.rb != null) { t.rb.constraints = RigidbodyConstraints.None; t.rb.AddForceAtPosition(v * 6f, at, ForceMode.Impulse); } chain++; Pts(t.pts, D.unit == "TARGETS" ? "TARGET " + (Value + 1) : "+" + t.pts, at + Vector3.up, M.Hex(0xffd75e)); Sound.Any("breaks/brk_wood_breaking_", 3, at, 0.9f); Fx.Impact(at, 2, Color.white, false); return true;
        }
        void Boom(Target t, int depth) { Vector3 p = t.t.position; t.hit = true; t.t.gameObject.SetActive(false); chain = depth; Pts(200 + depth * 60, depth > 0 ? "CHAIN x" + (depth + 1) : "BOOM!", p + Vector3.up, M.Hex(0xffb02e)); Fx.Explosion(p, 1f, M.Hex(0xfff0c0), M.Hex(0xff6a1e), new[] { M.Hex(0x8a1c14), M.Hex(0x14161a) }); Sound.Explosion(p, 1f); g.Rig.Shake(0.7f); foreach (int i in Actor.BodyParts) { Vector3 d = g.Hero.Bodies[i].position - p; if (d.magnitude < 5f) g.Hero.Bodies[i].AddForce((d.normalized + Vector3.up * 0.7f) * 13f * (1f - d.magnitude / 5f), ForceMode.VelocityChange); } foreach (var o in targets) if (!o.hit && (o.t.position - p).magnitude < 4.7f) { o.hit = true; g.StartCoroutine(Later(o, depth + 1)); } }
        System.Collections.IEnumerator Later(Target o, int depth) { yield return new WaitForSeconds(0.13f); if (root != null && o.t != null && o.t.gameObject.activeSelf) Boom(o, depth); }
        public void OnBeat(string kind, Vector3 at) { } public void OnWorldHit(Vector3 at, float closing) { if (D.kind == "ring" && D.level != "waterpark") RingScore(at); } public void OnNpc(Npc n) { if (D.mode == "hunt") Pts(50, "+50", n.transform.position + Vector3.up * 2f, Color.white); }
        public void OnProp(Prop p, float speed) { } public void OnSmash(Prop p) { if (D.mode == "blast" || D.mode == "bumper") Pts(60, "+60", p.transform.position + Vector3.up, Color.white); } public void OnBoom(Prop p, int depth) { if (D.mode == "blast") Pts(150 + depth * 50, "+" + (150 + depth * 50), p.transform.position + Vector3.up * 2f, M.Hex(0xffb02e)); }
        public void OnWater(Vector3 at, float fall) { if (D.kind == "splash") { if (fall > Value) { Value = fall; g.Hud.Banner(fall.ToString("0.0") + " M/S SPLASH", M.Hex(0x7dd3ff)); } g.Run.Finish("SPLASH"); } else if (D.kind == "ring" && D.level == "waterpark") RingScore(at); }
        void RingScore(Vector3 at) { float d = M.Flat(at - new Vector3(D.atZ, 0f, D.atX)).magnitude; if (Value <= 0f || d < Value) Value = Mathf.Max(0.1f, d); g.Hud.Banner(d.ToString("0.0") + " m FROM THE MIDDLE", d < D.gold ? M.Hex(0xffd75e) : Color.white); g.Run.Finish("LANDED"); }

        /// <summary>True when another throw follows straight away.</summary>
        public bool AfterThrow(HeroRun run)
        {
            if (OneShot) { if (Value <= 0f) Value = Daily.Prizes[0]; Finish(); return false; } if (D.mode == "air") { int m = Mathf.RoundToInt(Mathf.Max(0f, run.Score.MaxDistance - D.freeMetres) * D.perMetre); Value += m; }
            if (D.mode == "bumper" && D.zoneR > 0f && M.Flat(g.Hero.Centre - new Vector3(D.zoneZ, 0f, D.zoneX)).magnitude < D.zoneR + 0.5f) Pts(1000, "BONUS ZONE +1000", g.Hero.Centre + Vector3.up, M.Hex(0xffd75e));
            if (D.mode == "pin") Bowl(); if (TimeLeft <= 0f || Throw >= D.launches) { Finish(); return false; } return true;
        }
        void Bowl()
        {
            int down = 0; foreach (var n in pins) if (n.down) down++; if (frameBall == 0) { frames.Add(new[] { down, 0 }); if (down >= 10) { g.Hud.Banner("STRIKE!", M.Hex(0xffd75e)); keepPins = false; if (Throw % 2 == 1) Throw++; } else { frameBall = 1; keepPins = true; foreach (var n in pins) if (n.down && n.rb != null) n.rb.gameObject.SetActive(false); } } else { frames[frames.Count - 1][1] = down - frames[frames.Count - 1][0]; if (down >= 10) g.Hud.Banner("SPARE!", M.Hex(0x7df0c6)); frameBall = 0; keepPins = false; }
            float v = 0f; for (int i = 0; i < frames.Count; i++) { int a = frames[i][0], b = frames[i][1]; bool strike = a >= 10, spare = !strike && a + b >= 10; v += a + b; if (strike) v += i > 0 && frames[i - 1][0] >= 10 ? 10 : 5; else if (spare) v += 3; } Value = v;
        }
        void Finish()
        {
            if (Finished) return; Finished = true; if (OneShot) { Reward = (int)Value; Won = 0; NewBest = false; Progress.Data.bucks += Reward; Progress.Count("dailyRuns", 1); Progress.Save(); return; } Progress.Count("arenaRuns", 1); int medal = Medal(D, Value), was = (int)Progress.Get("medal." + D.id); long stored = (long)(Value * 100f), best = Progress.Get("arena." + D.id); bool better = Value > 0f && (best == 0 || (D.lower != 0 ? stored < best : stored > best)); if (better) Progress.Set("arena." + D.id, stored); NewBest = better; Reward = 0; if (medal > was) { Progress.Set("medal." + D.id, medal); for (int m = was + 1; m <= medal; m++) Reward += m == 1 ? 180 : m == 2 ? 270 : 450; Progress.Data.bucks += Reward; } Won = medal; Trophies.Check(); Progress.Save();
        }
        public bool NewBest { get; private set; } public int Reward { get; private set; } public int Won { get; private set; }
    }
}

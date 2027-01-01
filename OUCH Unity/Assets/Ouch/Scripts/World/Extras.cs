// Everything that flies, trots or drips: news helicopters, dragons, birds,
// fairies, cats and dogs, and the tipping bucket. Placed by Data/extras.json.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    [Serializable] public class HeliSpot { public float x, z, r, h, speed, phase, dir; }
    [Serializable] public class DragonSpot { public string mesh; public float speed, scale, start; public float[] pts; }
    [Serializable] public class PetSpot { public string mesh; public float speed, start; public int points; public float[] loop; }
    [Serializable] public class FairySpot { public string id; public float x, z, r, y, rise, speed; }
    [Serializable] public class BucketSpot { public float x, z, r, top; }
    [Serializable] public class ExtraSet { public string level, bird; public int birds; public float birdX, birdZ, birdR, birdH; public HeliSpot[] helis; public DragonSpot[] dragons; public PetSpot[] pets; public FairySpot[] fairies; public BucketSpot[] buckets; }
    [Serializable] public class ExtraFile { public ExtraSet[] sets; }

    public sealed class Extras : MonoBehaviour
    {
        static MeshPack pack;
        static readonly Dictionary<Collider, Extra> lookup = new Dictionary<Collider, Extra>();
        readonly List<Extra> all = new List<Extra>();
        LevelWorld world;

        /// <summary>The helicopter, dragon or pet behind a collider, if there is one.</summary>
        public static Extra Of(Collider c) { Extra e; return c != null && lookup.TryGetValue(c, out e) ? e : null; }
        public static void Know(Collider c, Extra e) { lookup[c] = e; }

        public void Init(LevelWorld w)
        {
            world = w; if (pack == null || !pack.Alive) pack = MeshPack.Load("Ouch/Levels/extras_mesh");
            var t = Resources.Load<TextAsset>("Ouch/Data/extras"); if (pack == null || t == null) return;
            ExtraSet set = null; foreach (var s in JsonUtility.FromJson<ExtraFile>(t.text).sets) if (s.level == w.Id) set = s;
            if (set == null) return;
            foreach (var s in set.helis) all.Add(new Heli(this, s));
            foreach (var s in set.dragons) all.Add(new Dragon(this, s));
            foreach (var s in set.pets) all.Add(new Pet(this, s));
            foreach (var s in set.fairies) all.Add(new Fairy(this, s));
            foreach (var s in set.buckets) all.Add(new Bucket(this, s, w));
            int birds = OuchGame.LowPower ? set.birds / 2 : set.birds;
            for (int i = 0; i < birds; i++) all.Add(new Bird(this, set, i));
        }
        public void ResetAll() { for (int i = 0; i < all.Count; i++) all[i].Reset(); }
        /// <summary>A blast nearby: pets run for it, birds scatter, anything flying low comes down.</summary>
        public void Shock(Vector3 at, float radius, HeroRun run) { for (int i = 0; i < all.Count; i++) if ((all[i].Pos - at).sqrMagnitude < radius * radius) all[i].Shocked(at, run); }
        void FixedUpdate() { if (OuchGame.I == null) return; float dt = Time.fixedDeltaTime; for (int i = 0; i < all.Count; i++) all[i].Fixed(dt); }
        void Update()
        {
            if (OuchGame.I == null || OuchGame.I.Rig == null) return; float dt = Time.deltaTime; Vector3 cam = OuchGame.I.Rig.transform.position;
            for (int i = 0; i < all.Count; i++) all[i].Draw(dt, (all[i].Pos - cam).sqrMagnitude);
        }
        void OnDestroy() { lookup.Clear(); }

        public Transform Part(string mesh, Transform parent, Vector3 at, int layer) { var t = pack.Spawn(pack.Find(mesh), parent, mesh, true, layer).transform; t.localPosition = at; return t; }
        public Transform Root(string name) { var t = new GameObject(name).transform; t.SetParent(transform, false); return t; }
        /// <summary>The run in progress, or null when nobody is flying.</summary>
        public static HeroRun Live { get { var g = OuchGame.I; return g != null && g.Phase == Phase.Live ? g.Run : null; } }
    }

    public abstract class Extra
    {
        protected readonly Extras owner; public Vector3 Pos; protected Rigidbody body;
        protected Extra(Extras o) { owner = o; }
        public virtual void Struck(HeroRun run, int part, Vector3 v, Vector3 at) { }
        public virtual void Shocked(Vector3 at, HeroRun run) { }
        public virtual void Fixed(float dt) { }
        public virtual void Draw(float dt, float far) { }
        public virtual void Reset() { }
        protected Rigidbody Solid(Transform root, Collider c)
        {
            Compat.Surface(c, 0.4f, 0.2f); Extras.Know(c, this); body = root.gameObject.AddComponent<Rigidbody>(); body.isKinematic = true; body.interpolation = RigidbodyInterpolation.Interpolate; return body;
        }
        protected static float Near(HeroRun run, Vector3 p)
        {
            var h = run.G.Hero; if (h == null || !h.Limp) return 1e9f; float best = 1e9f; foreach (int i in Actor.BodyParts) best = Mathf.Min(best, (h.Bodies[i].position - p).sqrMagnitude); return Mathf.Sqrt(best);
        }
    }

    // ---------------------------------------------------------------- helicopter
    public sealed class Heli : Extra
    {
        readonly HeliSpot s; readonly Transform root, rotor, tail; Vector3 vel; float yaw, roll, spin = 26f, crash = -1f, smoke; bool gone, placed;
        public Heli(Extras o, HeliSpot spot) : base(o)
        {
            s = spot; root = o.Root("News helicopter"); o.Part("heli_body", root, Vector3.zero, Layers.World); rotor = o.Part("heli_rotor", root, new Vector3(0f, 1.1f, -0.2f), Layers.World); tail = o.Part("heli_tail", root, new Vector3(0.2f, 1f, -3.62f), Layers.World);
            root.gameObject.layer = Layers.Traffic; var c = root.gameObject.AddComponent<BoxCollider>(); c.center = new Vector3(0f, 0.05f, -0.1f); c.size = new Vector3(1.5f, 1.6f, 3f); Solid(root, c); Fixed(0f);
        }
        public override void Fixed(float dt)
        {
            if (gone) return;
            if (crash < 0f)
            {
                float a = s.phase + OuchGame.Clock * s.speed * s.dir; Pos = new Vector3(s.x + Mathf.Sin(a) * s.r, s.h + Mathf.Sin(a * 2.1f) * 0.55f, s.z + Mathf.Cos(a) * s.r); vel = new Vector3(Mathf.Cos(a), 0f, -Mathf.Sin(a)) * (s.r * s.speed * s.dir); yaw = Mathf.Atan2(vel.x, vel.z) * Mathf.Rad2Deg; roll = -13f * s.dir;
            }
            else
            {
                crash += dt; vel.y -= 15f * dt; Pos += vel * dt; yaw += 210f * dt; roll += 95f * dt; spin = Mathf.Max(0f, spin - 9f * dt); smoke -= dt;
                if (smoke <= 0f) { smoke = 0.05f; Fx.Flame(Pos + Vector3.up * 0.6f, vel * 0.2f, 0.9f); Fx.Dust(Pos + Vector3.up * 0.7f, new Color(0.13f, 0.12f, 0.12f), 1, 1.5f, 0.6f, 1.6f); }
                RaycastHit h; if (Physics.Raycast(Pos, Vector3.down, out h, 1.3f, 1 << Layers.World, QueryTriggerInteraction.Ignore) || Pos.y < 1.2f || crash > 6f) { Land(); return; }
            }
            var q = Quaternion.Euler(7f, yaw, roll); if (placed && dt > 0f) { body.MovePosition(Pos); body.MoveRotation(q); } else { body.position = Pos; body.rotation = q; root.SetPositionAndRotation(Pos, q); placed = true; }
        }
        public override void Draw(float dt, float far) { if (gone || far > 90000f) return; rotor.Rotate(0f, spin * dt * Mathf.Rad2Deg, 0f); tail.Rotate(spin * 2.4f * dt * Mathf.Rad2Deg, 0f, 0f); }
        void Down(HeroRun run, Vector3 v)
        {
            if (crash >= 0f || gone) return; crash = 0f; vel = vel * 0.8f + v * 0.18f + Vector3.up * 1.5f; Sound.Any("dst/dst_bend_", 2, Pos, 1f); Sound.Any("breaks/crash_metal_", 6, Pos, 1f); Fx.Explosion(Pos, 0.7f, M.Hex(0xfff0c0), M.Hex(0xff6a1e), new[] { M.Hex(0x243b52), M.Hex(0x14161a) });
            if (run == null) return; run.Beat("helicopter", 20000, "CHOPPER DOWN!", Pos, M.Hex(0xffd75e)); run.G.Hud.Banner("BREAKING NEWS", M.Hex(0xff8a5c)); Progress.Count("helicopter", 1); if (run.Score.Npcs > 0) Progress.Count("seqSky", 1);
        }
        public override void Struck(HeroRun run, int part, Vector3 v, Vector3 at) { if ((v - vel).magnitude > 3f) Down(run, v); }
        public override void Shocked(Vector3 at, HeroRun run) { Down(run, (Pos - at).normalized * 8f); }
        void Land() { gone = true; var run = Extras.Live; Fx.Explosion(Pos, 1.8f, M.Hex(0xfff0c0), M.Hex(0xff6a1e), new[] { M.Hex(0x243b52), M.Hex(0x14161a), M.Hex(0xc23b2c) }); Sound.Explosion(Pos, 1.7f); if (run != null) { run.G.Rig.Shake(Mathf.Clamp01(1.3f - (Pos - run.G.Hero.Centre).magnitude * 0.02f)); run.Shock(Pos, 7.5f, 8.5f, 22f, null, 0); } root.gameObject.SetActive(false); }
        public override void Reset() { gone = false; crash = -1f; spin = 26f; placed = false; root.gameObject.SetActive(true); Fixed(0f); }
    }

    // ---------------------------------------------------------------- dragon
    public sealed class Dragon : Extra
    {
        const int Steps = 480; readonly DragonSpot s; readonly Vector3[] path = new Vector3[Steps]; readonly float length; readonly Transform root, jaw; readonly Transform[] wing = new Transform[4], chain; readonly float[] offset, size; float at, flap, wobble, breath = 6f, coolHit = -9f, burnt = -9f; bool placed;
        public Dragon(Extras o, DragonSpot spot) : base(o)
        {
            s = spot; int n = s.pts.Length / 3; var p = new Vector3[n]; for (int i = 0; i < n; i++) p[i] = new Vector3(s.pts[i * 3], s.pts[i * 3 + 1], s.pts[i * 3 + 2]);
            // even steps along a closed smooth curve
            var fine = new Vector3[n * 64]; for (int i = 0; i < n; i++) for (int k = 0; k < 64; k++) { float t = k / 64f, t2 = t * t, t3 = t2 * t; Vector3 a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n]; fine[i * 64 + k] = 0.5f * ((2f * b) + (c - a) * t + (2f * a - 5f * b + 4f * c - d) * t2 + (3f * b - a - 3f * c + d) * t3); }
            float sum = 0f; for (int i = 0; i < fine.Length; i++) sum += (fine[(i + 1) % fine.Length] - fine[i]).magnitude; length = sum; float step = sum / Steps, walked = 0f; int j = 0; for (int i = 0; i < Steps; i++) { float want = i * step; while (true) { Vector3 a = fine[j % fine.Length], b = fine[(j + 1) % fine.Length]; float l = (b - a).magnitude; if (walked + l >= want || j > fine.Length * 2) { path[i] = Vector3.Lerp(a, b, l > 0f ? (want - walked) / l : 0f); break; } walked += l; j++; } }
            root = o.Root("Dragon " + s.mesh); root.localScale = Vector3.one * s.scale; root.gameObject.layer = Layers.Traffic; o.Part(s.mesh + "_body", root, Vector3.zero, Layers.World);
            for (int k = 0; k < 2; k++) { string side = k == 0 ? "L" : "R"; float x = k == 0 ? -1f : 1f; wing[k] = o.Part(s.mesh + "_wing" + side, root, new Vector3(x * 0.5f, 0.32f, 0.25f), Layers.World); wing[k + 2] = o.Part(s.mesh + "_wing" + side + "2", wing[k], new Vector3(x * 1.9f, 0f, 0f), Layers.World); }
            offset = new[] { 1.45f, 2.12f, 2.72f, 3.2f, -1.95f, -2.65f, -3.3f, -3.9f, -4.45f, -4.95f, -5.2f }; size = new[] { 1f, 0.86f, 0.76f, 1f, 0.95f, 0.85f, 0.74f, 0.62f, 0.5f, 0.38f, 1f }; chain = new Transform[offset.Length];
            for (int i = 0; i < chain.Length; i++) { chain[i] = o.Part(s.mesh + (i == 3 ? "_head" : i == chain.Length - 1 ? "_tip" : "_link"), o.Root("link"), Vector3.zero, Layers.World); chain[i].localScale = Vector3.one * (size[i] * s.scale); }
            jaw = o.Part(s.mesh + "_jaw", chain[3], new Vector3(0f, -0.14f, 0.1f), Layers.World); var c0 = root.gameObject.AddComponent<CapsuleCollider>(); c0.direction = 2; c0.radius = 0.7f; c0.height = 3.6f; Solid(root, c0); at = s.start * length; Fixed(0f);
        }
        Vector3 Path(float d) { float f = Mathf.Repeat(d / length, 1f) * Steps; int i = (int)f % Steps; return Vector3.Lerp(path[i], path[(i + 1) % Steps], f - (int)f); }
        /// <summary>A place on the body: metres ahead of (or behind) the shoulders.</summary>
        void Along(float off, out Vector3 p, out Quaternion q)
        {
            float d = at + off * s.scale, sway = Mathf.Sin(flap * 0.5f - off * 0.75f) * Mathf.Abs(off) * 0.075f * s.scale; p = Path(d); Vector3 dir = Path(d + 1.2f) - Path(d - 1.2f); q = Quaternion.LookRotation(dir); p += Vector3.up * (sway + Mathf.Sin(flap) * 0.16f * s.scale) + q * Vector3.right * (sway * 0.6f); if (off > 0f) p += Vector3.up * (off * 0.15f * s.scale);
        }
        public override void Fixed(float dt)
        {
            at += s.speed * dt; wobble = M.Ease(wobble, 0f, 1.6f, dt); Vector3 p, a, b; Quaternion q; Along(0f, out p, out q); a = Path(at + 7f) - Path(at); b = Path(at) - Path(at - 7f); float bank = Mathf.Clamp(Vector3.SignedAngle(M.Flat(b), M.Flat(a), Vector3.up) * 1.7f, -38f, 38f); q *= Quaternion.Euler(0f, 0f, -bank + Mathf.Sin(wobble * 9f) * wobble * 40f); Pos = p;
            if (placed && dt > 0f) { body.MovePosition(p); body.MoveRotation(q); } else { body.position = p; body.rotation = q; root.SetPositionAndRotation(p, q); placed = true; }
            var run = Extras.Live; breath -= dt; if (breath < -1.5f) breath = UnityEngine.Random.Range(7f, 13f); if (breath < 0f) { Vector3 m = Mouth, f = chain[3].forward; Fx.Flame(m, f * (15f + s.speed) + UnityEngine.Random.insideUnitSphere * 1.6f, 1.15f * s.scale); if (run != null && OuchGame.Clock - burnt > 4f && Near(run, m + f * 4f * s.scale) < 2.6f * s.scale) { burnt = OuchGame.Clock; run.Beat("fire", 2500, "FLAME GRILLED!", m + f * 4f, M.Hex(0xff8a3d)); run.G.Hero.Push(f * 9f + Vector3.up * 5f); Sound.Voice("yell", run.G.Flyer, m, 1f, 0f); } }
        }
        Vector3 Mouth { get { return chain[3].TransformPoint(new Vector3(0f, -0.05f, 1.15f)); } }
        public override void Draw(float dt, float far)
        {
            float glide = M.Smooth(-0.35f, 0.45f, Mathf.Sin(at * 0.045f)), rate = Mathf.Lerp(2.2f, 5.4f, glide), amp = Mathf.Lerp(9f, 36f, glide); flap += rate * dt; if (far > 160000f) return;
            for (int k = 0; k < 2; k++) { float x = k == 0 ? -1f : 1f, up = Mathf.Sin(flap) * amp + 8f, tip = Mathf.Sin(flap - 0.95f) * amp * 0.9f - 6f; wing[k].localRotation = Quaternion.Euler(0f, 0f, x * up); wing[k + 2].localRotation = Quaternion.Euler(0f, x * 5f, x * tip); }
            for (int i = 0; i < chain.Length; i++) { Vector3 p; Quaternion q; Along(offset[i], out p, out q); if (i == 3) q *= Quaternion.Euler(8f + Mathf.Sin(flap * 0.4f) * 6f, Mathf.Sin(flap * 0.23f) * 14f, 0f); chain[i].SetPositionAndRotation(p, q); } jaw.localRotation = Quaternion.Euler(breath < 0f ? 26f : 5f + 3f * Mathf.Sin(flap * 0.7f), 0f, 0f);
        }
        public override void Struck(HeroRun run, int part, Vector3 v, Vector3 at_)
        {
            if (OuchGame.Clock - coolHit < 1.2f) return; coolHit = OuchGame.Clock; wobble = 1f; run.Beat("dragon", 6000, "DRAGON SLAPPED!", at_, M.Hex(0x8ee04a)); run.G.Hero.Push(root.forward * s.speed * 0.8f + Vector3.up * 9f); run.G.Rig.Shake(0.5f); Sound.Any("impacts/impactPunch_heavy_", 3, at_, 1f, 0.7f, 0.05f, "000", 0); Sound.Any("air/air_flap_", 2, at_, 1f, 0.6f); breath = Mathf.Min(breath, 0.4f);
        }
        public override void Reset() { wobble = 0f; }
    }

    // ---------------------------------------------------------------- birds
    public sealed class Bird : Extra
    {
        readonly ExtraSet s; readonly Transform root, left, right; readonly float a0, r, h, rate, size; float t, fear, flap; Vector3 fall; bool hit;
        public Bird(Extras o, ExtraSet set, int i) : base(o)
        {
            s = set; var rnd = new System.Random(17 + i * 31); float k = (float)rnd.NextDouble(); a0 = i * 0.23f + k * 0.35f; r = set.birdR * (0.72f + 0.5f * (float)rnd.NextDouble()); h = set.birdH + (k - 0.5f) * 4.5f; rate = 5.2f / r * (0.92f + 0.16f * k); size = 1.35f + 0.4f * k; t = i * 1.7f;
            root = o.Root("Bird"); root.localScale = Vector3.one * size; o.Part(set.bird + "_body", root, Vector3.zero, Layers.Small); left = o.Part(set.bird + "_wingL", root, new Vector3(-0.05f, 0.03f, 0.02f), Layers.Small); right = o.Part(set.bird + "_wingR", root, new Vector3(0.05f, 0.03f, 0.02f), Layers.Small);
        }
        public override void Fixed(float dt)
        {
            if (hit) { if (Pos.y < 0.15f) return; fall.y -= 11f * dt; Pos += fall * dt; return; }
            t += dt * (1f + fear * 1.4f); fear = Mathf.Max(0f, fear - dt * 0.35f); float a = a0 + t * rate, e = 0.55f; Pos = new Vector3(s.birdX + Mathf.Sin(a) * r * e + Mathf.Sin(t * 0.61f + a0 * 9f) * 1.3f, h + Mathf.Sin(t * 0.83f + a0 * 5f) * 1.2f + fear * 5f, s.birdZ + Mathf.Cos(a) * r + Mathf.Sin(t * 0.47f + a0 * 7f) * 1.5f);
            var run = Extras.Live; if (run == null || (run.G.Hero.Centre - Pos).sqrMagnitude > 4f || Near(run, Pos) > 0.6f) return;
            hit = true; fall = run.G.Hero.Velocity * 0.5f + Vector3.up * 2.5f; run.Beat("bird", 3000, "BIRD STRIKE!", Pos, M.Hex(0x9be7ff)); Fx.Feathers(Pos, 16, s.bird == "gull" ? new Color(0.95f, 0.96f, 0.98f) : new Color(0.5f, 0.55f, 0.62f)); Sound.Any("air/air_flap_", 2, Pos, 1f, 1.4f);
        }
        public override void Shocked(Vector3 at, HeroRun run) { fear = 1f; }
        public override void Draw(float dt, float far)
        {
            if (far > 40000f) return; Vector3 d = Pos - root.position; if (hit) { root.SetPositionAndRotation(Pos, root.rotation * Quaternion.Euler(420f * dt, 0f, 260f * dt)); return; }
            float glide = M.Smooth(-0.2f, 0.5f, Mathf.Sin(t * 0.9f + a0 * 11f)) + fear; flap += dt * Mathf.Lerp(6f, 17f, Mathf.Clamp01(glide)); float up = Mathf.Sin(flap) * Mathf.Lerp(7f, 44f, Mathf.Clamp01(glide)) + 9f; left.localRotation = Quaternion.Euler(0f, 0f, -up); right.localRotation = Quaternion.Euler(0f, 0f, up); root.position = Pos; if (d.sqrMagnitude > 1e-6f) root.rotation = Quaternion.Slerp(root.rotation, Quaternion.LookRotation(d), 1f - Mathf.Exp(-6f * dt));
        }
        public override void Reset() { hit = false; }
    }

    // ---------------------------------------------------------------- fairies
    public sealed class Fairy : Extra
    {
        readonly FairySpot s; readonly Transform root, left, right; readonly float a0; readonly Color tint; float drop; bool hit; Vector3 was;
        public Fairy(Extras o, FairySpot spot) : base(o) { s = spot; a0 = s.x * 0.37f + s.z; tint = Color.HSVToRGB(Mathf.Repeat(a0 * 0.13f, 1f), 0.45f, 1f); root = o.Root("Fairy " + s.id); root.localScale = Vector3.one * 1.8f; o.Part("fairy_body", root, Vector3.zero, Layers.Small); left = o.Part("fairy_wingL", root, Vector3.zero, Layers.Small); right = o.Part("fairy_wingR", root, Vector3.zero, Layers.Small); }
        public override void Fixed(float dt)
        {
            if (hit) return; float a = a0 + OuchGame.Clock * s.speed / s.r; Pos = new Vector3(s.x + Mathf.Sin(a) * s.r, s.y + Mathf.Sin(a * 2.7f + a0) * s.rise, s.z + Mathf.Cos(a) * s.r); var run = Extras.Live; if (run == null || (run.G.Hero.Centre - Pos).sqrMagnitude > 6f || Near(run, Pos) > 0.95f) return;
            hit = true; root.gameObject.SetActive(false); run.Beat("fairy", 1200, "FAIRY DUST!", Pos, tint); for (int i = 0; i < 26; i++) Fx.Mote(Pos, UnityEngine.Random.insideUnitSphere * 5f, UnityEngine.Random.Range(0.12f, 0.35f), UnityEngine.Random.Range(0.5f, 1.2f), tint); Sound.Ui("ui_confirmation_001", 0.8f, 1.7f);
        }
        public override void Draw(float dt, float far)
        {
            if (hit || far > 22500f) return; Vector3 d = Pos - was; was = Pos; root.position = Pos; if (M.Flat(d).sqrMagnitude > 1e-6f) root.rotation = Quaternion.Slerp(root.rotation, Quaternion.LookRotation(M.Flat(d)) * Quaternion.Euler(28f, 0f, 0f), 0.15f); float f = Mathf.Sin(Time.time * 46f + a0) * 34f; left.localRotation = Quaternion.Euler(0f, f, 0f); right.localRotation = Quaternion.Euler(0f, -f, 0f);
            drop -= dt; if (drop > 0f) return; drop = 0.07f; Fx.Mote(Pos, UnityEngine.Random.insideUnitSphere * 0.4f + Vector3.down * 0.5f, UnityEngine.Random.Range(0.14f, 0.3f), 0.9f, tint);
        }
        public override void Reset() { hit = false; root.gameObject.SetActive(true); }
    }

    // ---------------------------------------------------------------- cats and dogs
    public sealed class Pet : Extra
    {
        readonly PetSpot s; readonly Transform root, trunk, head, tail; readonly Transform[] leg = new Transform[4]; readonly bool dog; readonly float height, length; float walked, pause, speed, yaw, gait, hurt = -1f, scared; readonly float seed; bool placed;
        public Pet(Extras o, PetSpot spot) : base(o)
        {
            s = spot; dog = s.mesh.StartsWith("dog"); root = o.Root(dog ? "Dog" : "Cat"); trunk = o.Part(s.mesh + "_body", root, Vector3.zero, Layers.Small); head = o.Part(s.mesh + "_head", trunk, dog ? new Vector3(0f, 0.72f, 0.47f) : new Vector3(0f, 0.475f, 0.29f), Layers.Small); tail = o.Part(s.mesh + "_tail", trunk, dog ? new Vector3(0f, 0.53f, -0.45f) : new Vector3(0f, 0.375f, -0.27f), Layers.Small);
            height = dog ? 0.385f : 0.285f; for (int i = 0; i < 4; i++) { float x = i % 2 == 0 ? -1f : 1f; leg[i] = o.Part(s.mesh + "_leg", trunk, new Vector3(x * (dog ? 0.085f : 0.055f), height, i < 2 ? (dog ? 0.26f : 0.16f) : (dog ? -0.33f : -0.22f)), Layers.Small); }
            root.gameObject.layer = Layers.Walker; var c = root.gameObject.AddComponent<CapsuleCollider>(); c.direction = 2; c.radius = dog ? 0.2f : 0.13f; c.height = dog ? 0.95f : 0.62f; c.center = new Vector3(0f, dog ? 0.42f : 0.3f, 0.02f); Solid(root, c); body.mass = dog ? 18f : 5f; body.SetDamping(0.1f, 0.6f); length = Loop(0f, out Pos, out yaw); seed = s.start * 37f; Reset();
        }
        /// <summary>Walks the closed loop; returns its length.</summary>
        float Loop(float d, out Vector3 p, out float heading)
        {
            int n = s.loop.Length / 2; float sum = 0f; for (int i = 0; i < n; i++) sum += Seg(i).magnitude; d = Mathf.Repeat(d, Mathf.Max(0.01f, sum)); p = Vector3.zero; heading = 0f; for (int i = 0; i < n; i++) { Vector3 e = Seg(i); float l = e.magnitude; if (d > l && i < n - 1) { d -= l; continue; } p = new Vector3(s.loop[i * 2], 0f, s.loop[i * 2 + 1]) + e * (d / Mathf.Max(0.01f, l)); heading = Mathf.Atan2(e.x, e.z) * Mathf.Rad2Deg; break; } return sum;
        }
        Vector3 Seg(int i) { int n = s.loop.Length / 2, j = (i + 1) % n; return new Vector3(s.loop[j * 2] - s.loop[i * 2], 0f, s.loop[j * 2 + 1] - s.loop[i * 2 + 1]); }
        public override void Fixed(float dt)
        {
            if (hurt >= 0f) { hurt += dt; Pos = root.position; return; } scared = Mathf.Max(0f, scared - dt); pause -= dt; if (pause < -9f - seed % 5f && scared <= 0f) pause = 2.2f; float want = pause > 0f && scared <= 0f ? 0f : s.speed * (scared > 0f ? 1.9f : 1f); speed = M.Ease(speed, want, 4f, dt); walked += speed * dt; float heading; Vector3 p; Loop(walked, out p, out heading); p += Quaternion.Euler(0f, heading, 0f) * Vector3.right * (Mathf.Sin(walked * 0.35f + seed) * 0.4f); yaw = Mathf.LerpAngle(yaw, heading, 1f - Mathf.Exp(-5f * dt)); Pos = p; var q = Quaternion.Euler(0f, yaw, 0f);
            if (placed) { body.MovePosition(p); body.MoveRotation(q); } else { body.position = p; body.rotation = q; root.SetPositionAndRotation(p, q); placed = true; }
        }
        public override void Draw(float dt, float far)
        {
            if (far > 6400f) return; float t = Time.time + seed;
            if (hurt >= 0f) { float k = Mathf.Clamp01(1f - hurt / 3.5f); for (int i = 0; i < 4; i++) leg[i].localRotation = Quaternion.Euler(Mathf.Sin(t * 23f + i * 1.9f) * 70f * k + (i < 2 ? -20f : 24f), 0f, (i % 2 == 0 ? -1f : 1f) * 24f); head.localRotation = Quaternion.Euler(Mathf.Sin(t * 13f) * 30f * k + 16f, Mathf.Sin(t * 9f) * 24f * k, 0f); tail.localRotation = Quaternion.Euler(Mathf.Sin(t * 19f) * 40f * k, 0f, 0f); return; }
            gait += speed * dt * (dog ? 7.6f : 10.5f); float run = Mathf.Clamp01(speed / 1.2f), swing = Mathf.Lerp(12f, 36f, Mathf.InverseLerp(0f, 4f, speed)) * run; for (int i = 0; i < 4; i++) { float ph = gait + (i == 0 || i == 3 ? 0f : Mathf.PI); leg[i].localRotation = Quaternion.Euler(Mathf.Sin(ph) * swing, 0f, 0f); }
            trunk.localPosition = Vector3.up * (Mathf.Abs(Mathf.Sin(gait)) * 0.025f * run); trunk.localRotation = Quaternion.Euler(Mathf.Sin(gait * 2f) * 1.5f * run, 0f, 0f); bool sniff = speed < 0.3f; head.localRotation = Quaternion.Euler(sniff ? 34f + Mathf.Sin(t * 7f) * 4f : Mathf.Sin(gait) * 3f, sniff ? Mathf.Sin(t * 1.3f) * 28f : Mathf.Sin(t * 0.7f) * 12f, 0f); tail.localRotation = Quaternion.Euler(0f, 0f, Mathf.Sin(t * (dog ? 13f : 2.4f)) * (dog ? 26f : 16f));
        }
        void Fly(Vector3 v, HeroRun run)
        {
            if (hurt >= 0f) return; hurt = 0f; root.gameObject.layer = Layers.Crowd; body.isKinematic = false; body.SetVel(v); body.SetSpin(UnityEngine.Random.insideUnitSphere * 12f); body.WakeUp(); Fx.Feathers(root.position + Vector3.up * 0.4f, 7, new Color(0.8f, 0.72f, 0.62f)); if (run == null) return; run.Beat("animal", s.points, dog ? "BAD DOG!" : "CATASTROPHE!", root.position, M.Hex(0xffc83a)); Progress.Count("animal", 1);
        }
        public override void Struck(HeroRun run, int part, Vector3 v, Vector3 at) { if (v.magnitude > 1.5f) Fly(Vector3.ClampMagnitude(v * 0.8f, 14f) + Vector3.up * 3.5f, run); }
        public override void Shocked(Vector3 at, HeroRun run) { Vector3 d = root.position - at; if (d.magnitude < 5f) Fly(d.normalized * 8f + Vector3.up * 6f, run); else scared = 6f; }
        public override void Reset() { if (!body.isKinematic) { body.SetVel(Vector3.zero); body.SetSpin(Vector3.zero); body.isKinematic = true; } root.gameObject.layer = Layers.Walker; hurt = -1f; scared = 0f; placed = false; walked = s.start * length; pause = -seed % 7f; speed = s.speed; float h; Loop(walked, out Pos, out h); yaw = h; Fixed(0f); }
    }

    // ---------------------------------------------------------------- the tipping bucket
    public sealed class Bucket : Extra
    {
        readonly BucketSpot s; readonly Mover drum; bool pouring; float pourT, cool = -9f;
        public Bucket(Extras o, BucketSpot spot, LevelWorld w) : base(o) { s = spot; Pos = new Vector3(s.x, s.top, s.z); float best = 9f; foreach (var m in w.Movers) { float d = (m.transform.position - Pos).sqrMagnitude; if (d < best) { best = d; drum = m; } } }
        public override void Fixed(float dt)
        {
            bool tipped = drum != null ? drum.transform.up.y < 0.72f : Mathf.Repeat(OuchGame.Clock, 8.4f) > 7.4f; if (tipped && !pouring) { pourT = 0f; Sound.Splash(Pos, 1.9f); Sound.Any("wp/wp_crash_", 2, Pos, 0.8f); } pouring = tipped; if (!pouring || pourT > 1.1f) return; pourT += dt; Vector3 ground = new Vector3(s.x, 0.1f, s.z); if (UnityEngine.Random.value < dt * 90f) Fx.Spray(Pos + UnityEngine.Random.insideUnitSphere * 1.1f, Vector3.down * 5f, new Color(0.84f, 0.95f, 1f, 0.9f)); if (UnityEngine.Random.value < dt * 9f) Fx.Splash(ground + UnityEngine.Random.insideUnitSphere * 0.8f, 1.5f);
            var run = Extras.Live; if (run == null) return; Vector3 c = run.G.Hero.Centre, d = M.Flat(c - ground); if (d.magnitude > s.r || c.y > s.top) return; run.G.Hero.Push((Vector3.down * 9f + d.normalized * 3f) * dt); if (OuchGame.Clock - cool < 3f) return; cool = OuchGame.Clock; run.Beat("bucket", 1000, "DUMPED!", c, M.Hex(0x7dd3ff)); Progress.Count("bucket", 1); Sound.Voice("surprise", run.G.Flyer, c, 0.9f, 0f);
        }
    }
}

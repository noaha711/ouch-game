// Dust, sparks, fire, splashes, shattering props and the pool of flying bits.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public sealed class Fx : MonoBehaviour
    {
        static Fx me; ParticleSystem smoke, fire, spark, drop, star, ring, confetti, glow, work, mist, foam; readonly List<Bit> bits = new List<Bit>(); int nextBit; Material chunkMat, glassMat; MaterialPropertyBlock block; float flash; Vector3 flashPos; Color flashCol; readonly List<Blast> blasts = new List<Blast>();
        static readonly int IdTint = Shader.PropertyToID("_Tint"), IdFlashPos = Shader.PropertyToID("_OuchFlashPos"), IdFlashCol = Shader.PropertyToID("_OuchFlashCol");
        sealed class Bit { public GameObject go; public Rigidbody rb; public MeshFilter mf; public MeshRenderer mr; public BoxCollider bc; public float die, size; }
        struct Blast { public Vector3 p; public float t, scale; }

        public static void Create(Transform parent)
        {
            var go = new GameObject("Fx"); go.transform.SetParent(parent, false); me = go.AddComponent<Fx>(); me.block = new MaterialPropertyBlock();
            me.smoke = me.System("Smoke", "Fx/smoke", false, 600, ParticleSystemRenderMode.Billboard); me.fire = me.System("Fire", "Fx/fire", true, 300, ParticleSystemRenderMode.Billboard); me.spark = me.System("Spark", "Fx/spark", true, 700, ParticleSystemRenderMode.Stretch); me.drop = me.System("Drop", "Fx/drop", false, 900, ParticleSystemRenderMode.Stretch, 1.6f);
            me.star = me.System("Star", "Fx/star", true, 60, ParticleSystemRenderMode.Billboard); me.ring = me.System("Ring", "Fx/ring", true, 40, ParticleSystemRenderMode.HorizontalBillboard); me.confetti = me.System("Confetti", "Fx/confetti", false, 400, ParticleSystemRenderMode.Billboard); me.glow = me.System("Glow", "Fx/soft", true, 120, ParticleSystemRenderMode.Billboard); me.work = me.System("Fireworks", "Fx/spark", true, OuchGame.LowPower ? 800 : 2200, ParticleSystemRenderMode.Stretch);
            me.mist = me.System("Mist", "Fx/soft", false, 220, ParticleSystemRenderMode.Billboard, 1.45f); me.foam = me.System("Foam", "Fx/foam", false, 70, ParticleSystemRenderMode.HorizontalBillboard, 1.45f); Gravity(me.mist, 0.3f); Grow(me.mist, 0.5f, 1.9f, 0.8f); Grow(me.foam, 0.35f, 1.25f, 1f); var dr = me.drop.GetComponent<ParticleSystemRenderer>(); dr.lengthScale = 1.3f; dr.velocityScale = 0.022f;
            Gravity(me.spark, 0.9f); Gravity(me.work, 0.42f); Grow(me.work, 1f, 0.35f, 1f); var slow = me.work.velocityOverLifetime; slow.enabled = true; slow.speedModifier = new ParticleSystem.MinMaxCurve(1f, new AnimationCurve(new Keyframe(0f, 1f), new Keyframe(0.22f, 0.5f), new Keyframe(0.55f, 0.22f), new Keyframe(1f, 0.12f))); Gravity(me.drop, 1.05f); Gravity(me.confetti, 0.16f); Gravity(me.smoke, -0.035f); Gravity(me.fire, -0.08f); Grow(me.smoke, 0.45f, 1.7f, 0.85f); Grow(me.fire, 0.55f, 1.35f, 1f); Grow(me.ring, 0.1f, 1f, 1f); Grow(me.star, 1.2f, 0.2f, 1f); Grow(me.spark, 1f, 0.2f, 1f); Grow(me.glow, 1f, 0.3f, 1f); Grow(me.drop, 1f, 0.6f, 1f); Grow(me.confetti, 1f, 0.8f, 1f);
            var rot = me.confetti.rotationOverLifetime; rot.enabled = true; rot.z = new ParticleSystem.MinMaxCurve(-6f, 6f); var rs = me.smoke.rotationOverLifetime; rs.enabled = true; rs.z = new ParticleSystem.MinMaxCurve(-0.7f, 0.7f);
            me.chunkMat = new Material(Assets.Shader("World")) { name = "Debris" }; me.chunkMat.SetFloat("_Dynamic", 1f); me.glassMat = new Material(Assets.Shader("Glass")) { name = "Glass bits" }; me.glassMat.SetFloat("_Dynamic", 1f); me.glassMat.SetFloat("_Cull", 0f);
        }

        ParticleSystem System(string name, string tex, bool additive, int max, ParticleSystemRenderMode mode, float lit = 1f)
        {
            var go = new GameObject(name); go.transform.SetParent(transform, false); var ps = go.AddComponent<ParticleSystem>(); ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main; main.playOnAwake = false; main.loop = false; main.maxParticles = max; main.simulationSpace = ParticleSystemSimulationSpace.World; main.startSpeed = 0f; main.scalingMode = ParticleSystemScalingMode.Local; var em = ps.emission; em.enabled = false; var sh = ps.shape; sh.enabled = false;
            var r = go.GetComponent<ParticleSystemRenderer>(); r.renderMode = mode; if (mode == ParticleSystemRenderMode.Stretch) { r.lengthScale = 1.6f; r.velocityScale = 0.045f; } r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; r.lightProbeUsage = LightProbeUsage.Off;
            var m = new Material(Assets.Shader("Particle")) { name = name }; m.SetTexture("_MainTex", Assets.Tex(tex)); m.SetFloat("_Add", additive ? 1f : 0f); m.SetFloat("_Lit", additive ? 0f : lit); m.renderQueue = additive ? 3100 : 3050; r.sharedMaterial = m; ps.Play(); return ps;
        }
        static void Gravity(ParticleSystem ps, float g) { var m = ps.main; m.gravityModifier = g; }
        static void Grow(ParticleSystem ps, float from, float to, float fadeFrom)
        {
            var s = ps.sizeOverLifetime; s.enabled = true; s.size = new ParticleSystem.MinMaxCurve(1f, new AnimationCurve(new Keyframe(0f, from), new Keyframe(1f, to)));
            var c = ps.colorOverLifetime; c.enabled = true; var g = new Gradient(); g.SetKeys(new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) }, new[] { new GradientAlphaKey(fadeFrom, 0f), new GradientAlphaKey(fadeFrom * 0.8f, 0.35f), new GradientAlphaKey(0f, 1f) }); c.color = new ParticleSystem.MinMaxGradient(g);
        }
        static void Emit(ParticleSystem ps, Vector3 p, Vector3 v, float size, float life, Color c, float rot = 0f)
        {
            var e = new ParticleSystem.EmitParams { position = p, velocity = v, startSize = size, startLifetime = life, startColor = c, rotation = rot }; ps.Emit(e, 1);
        }
        static Vector3 Rnd { get { return Random.insideUnitSphere; } }

        // ---------------------------------------------------------------- recipes
        public static void Dust(Vector3 p, Color c, int n, float size, float speed, float life = 0.7f)
        {
            if (me == null) return; for (int i = 0; i < n; i++) { Vector3 d = Rnd; d.y = Mathf.Abs(d.y) * 0.6f; Color k = c * Random.Range(0.85f, 1.15f); k.a = Random.Range(0.32f, 0.62f); Emit(me.smoke, p + d * size * 0.35f, d * speed, size * Random.Range(0.7f, 1.4f), life * Random.Range(0.7f, 1.35f), k, Random.Range(0f, 360f)); }
        }
        public static void Impact(Vector3 p, int rank, Color c, bool metal)
        {
            if (me == null) return; Dust(p, Color.Lerp(c, Color.white, 0.5f), 4 + rank * 4, 0.5f + rank * 0.22f, 1.8f + rank * 0.9f, 0.7f + rank * 0.12f); if (rank < 1) return;
            if (metal) for (int i = 0; i < 5 + rank * 6; i++) Emit(me.spark, p, (Rnd + Vector3.up * 0.5f) * (3f + rank * 2.2f), Random.Range(0.05f, 0.11f), Random.Range(0.25f, 0.6f), new Color(1f, 0.75f, 0.35f, 1f));
            if (rank >= 3 && !metal) for (int i = 0; i < rank * 2; i++) Chunk(p + Rnd * 0.2f + Vector3.up * 0.1f, Vector3.one * Random.Range(0.04f, 0.13f), Rnd * 3.2f + Vector3.up * Random.Range(2.4f, 5.2f), c * Random.Range(0.5f, 0.85f), false, 1.1f, true);
            if (rank >= 2) { Emit(me.star, p, Vector3.zero, 0.9f + rank * 0.45f, 0.18f, new Color(1f, 0.95f, 0.8f, 0.95f), Random.Range(0f, 90f)); Emit(me.ring, p, Vector3.zero, 2.2f + rank, 0.32f, new Color(1f, 1f, 1f, 0.35f)); }
        }
        public static void Trail(Vector3 p, Color c) { if (me != null) { c.a = 0.28f; Emit(me.smoke, p + Rnd * 0.15f, Rnd * 0.5f + Vector3.up * 0.4f, Random.Range(0.3f, 0.6f), 0.7f, c, Random.Range(0f, 360f)); } }
        public static void Splash(Vector3 p, float size)
        {
            if (me == null) return; Color water = new Color(0.84f, 0.95f, 1f, 1f); int n = Mathf.RoundToInt(30 + size * 34), jet = Mathf.RoundToInt(5 + size * 13);
            for (int i = 0; i < n; i++) { float a = Random.value * 6.283f, r = Random.Range(0.45f, 1f); Vector3 d = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a)); Emit(me.drop, p + d * 0.35f * size, (d * (r * 2.9f) + Vector3.up * Random.Range(2.2f, 5.6f)) * (0.6f + size * 0.42f), Random.Range(0.05f, 0.16f) * (0.8f + size * 0.35f), Random.Range(0.5f, 1.2f), water); }
            for (int i = 0; i < jet; i++) Emit(me.drop, p + M.Flat(Rnd) * 0.25f * size, M.Flat(Rnd) * 0.9f + Vector3.up * (Random.Range(3.6f, 8.2f) * (0.55f + size * 0.36f)), Random.Range(0.09f, 0.24f) * (0.8f + size * 0.3f), Random.Range(0.7f, 1.4f), water);
            for (int i = 0; i < 5 + size * 5; i++) Emit(me.mist, p + Rnd * 0.45f * size + Vector3.up * 0.2f, Rnd * 1.1f + Vector3.up * (1.3f + size * 1.1f), Random.Range(0.7f, 1.5f) * size, Random.Range(0.5f, 1f), new Color(0.86f, 0.95f, 1f, 0.36f));
            Foam(p, 2f + size * 2.2f, 2.1f); for (int i = 0; i < 2 + size * 2; i++) Foam(p + M.Flat(Rnd) * (0.6f + size * 1.1f), 0.9f + size * Random.Range(0.4f, 1f), Random.Range(1.2f, 2.4f)); Emit(me.ring, p + Vector3.up * 0.06f, Vector3.zero, 2.4f + size * 2f, 0.9f, new Color(0.9f, 0.98f, 1f, 0.5f));
        }
        /// <summary>A patch of churned water that spreads and fades.</summary>
        public static void Foam(Vector3 p, float size, float life) { if (me != null) Emit(me.foam, p + Vector3.up * Random.Range(0.04f, 0.06f), Vector3.zero, size, life, new Color(0.88f, 0.96f, 1f, 0.92f), Random.Range(0f, 360f)); }
        public static void Confetti(Vector3 p, int n) { if (me == null) return; for (int i = 0; i < n; i++) Emit(me.confetti, p + Rnd * 0.5f, Rnd * 5f + Vector3.up * 5f, Random.Range(0.08f, 0.17f), Random.Range(1.6f, 3f), Color.HSVToRGB(Random.value, 0.75f, 1f), Random.Range(0f, 360f)); }
        public static void Spray(Vector3 p, Vector3 v, Color c) { if (me != null) Emit(me.drop, p + Rnd * 0.06f, v + Rnd * 0.7f, Random.Range(0.06f, 0.13f), 0.9f, c); }
        /// <summary>One lick of fire: burning wreckage, dragons.</summary>
        public static void Flame(Vector3 p, Vector3 v, float size) { if (me == null) return; Emit(me.fire, p + Rnd * 0.15f * size, v, size * Random.Range(0.7f, 1.25f), Random.Range(0.3f, 0.6f), Color.Lerp(new Color(1f, 0.92f, 0.7f), new Color(1f, 0.45f, 0.12f), Random.value), Random.Range(0f, 360f)); if (Random.value < 0.35f) Emit(me.smoke, p + v * 0.12f, v * 0.45f + Vector3.up, size * 1.3f, 1f, new Color(0.2f, 0.18f, 0.17f, 0.36f), Random.Range(0f, 360f)); }
        /// <summary>One star of a firework.</summary>
        public static void Star(Vector3 p, Vector3 v, float size, float life, Color c) { if (me != null) Emit(me.work, p, v, size, life, c); }
        /// <summary>Loose bits of something that came apart.</summary>
        public static void Burst(Vector3 p, int n, Vector3 size, Color c, float spread, float up, float life) { if (me == null) return; for (int i = 0; i < n; i++) Chunk(p + Rnd * 0.5f, size * Random.Range(0.6f, 1.25f), Rnd * spread + Vector3.up * (up * Random.Range(0.4f, 1.1f)), c * Random.Range(0.75f, 1.2f), false, life); }
        public static void Feathers(Vector3 p, int n, Color c) { if (me == null) return; for (int i = 0; i < n; i++) Emit(me.confetti, p + Rnd * 0.2f, Rnd * 2.6f + Vector3.up * 1.6f, Random.Range(0.08f, 0.2f), Random.Range(1.2f, 2.4f), c * Random.Range(0.85f, 1.1f), Random.Range(0f, 360f)); }
        public static void Mote(Vector3 p, Vector3 v, float size, float life, Color c) { if (me != null) Emit(me.glow, p, v, size, life, c); }

        public static void Explosion(Vector3 p, float scale, Color hot, Color mid, Color[] chunks)
        {
            if (me == null) return; me.flash = 1f; me.flashPos = p + Vector3.up * 0.8f; me.flashCol = Color.Lerp(hot, mid, 0.4f) * (3.4f * scale); me.blasts.Add(new Blast { p = p, t = 0f, scale = scale });
            Emit(me.star, p + Vector3.up * 0.4f, Vector3.zero, 6.5f * scale, 0.13f, Color.white, Random.Range(0f, 90f)); Emit(me.ring, p + Vector3.up * 0.15f, Vector3.zero, 13f * scale, 0.42f, new Color(1f, 0.9f, 0.7f, 0.6f));
            for (int i = 0; i < 20; i++) { Vector3 d = Rnd; d.y = Mathf.Abs(d.y); Emit(me.fire, p + d * 0.7f * scale, d * Random.Range(2f, 7.5f) * scale, Random.Range(1.1f, 2.5f) * scale, Random.Range(0.28f, 0.62f), Color.Lerp(hot, mid, Random.value), Random.Range(0f, 360f)); }
            for (int i = 0; i < 26; i++) { Vector3 d = Rnd; d.y = Mathf.Abs(d.y) * 0.9f; float g = Random.Range(0.15f, 0.36f); Emit(me.smoke, p + d * scale, d * Random.Range(1.2f, 4f) * scale + Vector3.up * 1.7f, Random.Range(1.8f, 3.4f) * scale, Random.Range(1.7f, 3.4f), new Color(g, g * 0.95f, g * 0.9f, 0.82f), Random.Range(0f, 360f)); }
            for (int i = 0; i < 42; i++) Emit(me.spark, p, (Rnd + Vector3.up * 0.45f) * Random.Range(6f, 17f) * scale, Random.Range(0.06f, 0.16f), Random.Range(0.5f, 1.3f), Color.Lerp(mid, new Color(1f, 0.85f, 0.45f), Random.value));
            for (int i = 0; i < 9; i++) Chunk(p + Rnd * 0.4f, Vector3.one * Random.Range(0.1f, 0.3f), (Rnd + Vector3.up * 0.9f) * Random.Range(5f, 11f), chunks[i % chunks.Length], false, 3.5f);
        }

        /// <summary>Breaks a prop into physical pieces of roughly its own shape and colour.</summary>
        public static void Shatter(Prop prop, Transform t, Bounds b, Vector3 vel, float strength)
        {
            if (me == null) return; Vector3 s = b.size; Color c = prop.Tint; Vector3 push = Vector3.ClampMagnitude(vel * 0.42f, 9f); Vector3 mid = t.TransformPoint(b.center);
            if (prop.Stuff == Stuff.Glass)
            {
                float area = s.x * s.y + s.y * s.z + s.z * s.x; int n = Mathf.Clamp(Mathf.RoundToInt(area * 7f), 8, 34); for (int i = 0; i < n; i++) Chunk(t.TransformPoint(b.center + Vector3.Scale(s, new Vector3(Random.value - 0.5f, Random.value - 0.5f, Random.value - 0.5f))), Vector3.one * Random.Range(0.12f, 0.42f), push * Random.Range(0.4f, 1.1f) + Rnd * 1.7f, new Color(0.75f, 0.9f, 0.97f, 0.5f), true, 3.2f);
                for (int i = 0; i < 26; i++) Emit(me.spark, mid + Vector3.Scale(s, Rnd) * 0.4f, push * 0.5f + Rnd * 3.4f, 0.05f, 0.6f, new Color(0.85f, 0.97f, 1f, 0.9f)); return;
            }
            if (prop.Type == "balloon")
            {
                Color[] party = { M.Hex(0xef4f8a), M.Hex(0xffd24a), M.Hex(0x2fb9c6), M.Hex(0xa77bff), M.Hex(0xff7a18), M.Hex(0x6fd36f) }; for (int i = 0; i < 30; i++) { Color q = party[i % party.Length]; Emit(me.spark, mid + Rnd * 0.8f, Rnd * 5.5f + push * 0.4f, 0.09f, 0.7f, q); } Confetti(mid, 26); return;
            }
            if (prop.Type == "castle")
            {
                Color stone = new Color(0.62f, 0.60f, 0.56f); for (int i = 0; i < 24; i++) { bool roof = i % 2 == 0; Chunk(t.TransformPoint(b.center + Vector3.Scale(s, new Vector3(Random.value - 0.5f, Random.value * 0.6f - 0.4f, Random.value - 0.5f))), new Vector3(Random.Range(0.5f, 1.1f), Random.Range(0.35f, 0.8f), Random.Range(0.5f, 1.1f)), push * 0.7f + Rnd * 4f + Vector3.up * 3f, roof ? c : stone * Random.Range(0.8f, 1.1f), false, 7f); }
                for (int i = 0; i < 4; i++) Dust(mid + Rnd * 1.8f, new Color(0.5f, 0.48f, 0.46f), 12, 1.8f, 4f, 1.8f); return;
            }
            if (prop.Type == "tree")
            {
                for (int i = 0; i < 4; i++) Chunk(t.TransformPoint(new Vector3((Random.value - 0.5f) * 0.2f, 0.5f + i * 0.72f, 0f)), new Vector3(0.42f - i * 0.04f, 0.7f, 0.42f - i * 0.04f), push * 0.3f + Rnd * 1.4f + Vector3.up, new Color(0.15f, 0.07f, 0.03f), false, 7f);
                for (int i = 0; i < 12; i++) { float a = i * 0.5236f, r = 0.45f + Random.value; Chunk(t.TransformPoint(new Vector3(Mathf.Cos(a) * r, 2.5f + Random.value * 2.2f, Mathf.Sin(a) * r)), Vector3.one * Random.Range(0.45f, 0.95f), push * 0.35f + new Vector3(Mathf.Cos(a), 0.7f, Mathf.Sin(a)) * 2f, new Color(0.06f, 0.22f, 0.05f) * Random.Range(0.8f, 1.6f), false, 5f); }
                Dust(mid, new Color(0.45f, 0.6f, 0.35f), 12, 0.9f, 2.4f, 0.9f); return;
            }
            int pieces = Mathf.Clamp(Mathf.RoundToInt(6f + s.x * s.y * s.z * 10f), 6, 14); float th = Mathf.Max(0.05f, Mathf.Min(s.x, Mathf.Min(s.y, s.z)) * 0.28f);
            for (int i = 0; i < pieces; i++)
            {
                Vector3 at = t.TransformPoint(b.center + Vector3.Scale(s, new Vector3(Random.value - 0.5f, Random.value - 0.5f, Random.value - 0.5f)) * 0.8f); Vector3 size = new Vector3(Mathf.Clamp(s.x * Random.Range(0.25f, 0.6f), 0.08f, 1.4f), Mathf.Clamp(s.y * Random.Range(0.12f, 0.35f), 0.05f, 0.7f), th); if (Random.value < 0.4f) size = new Vector3(size.z, size.x, size.y);
                Chunk(at, size, push * Random.Range(0.45f, 1.1f) + (at - mid) * 3.2f + Vector3.up * Random.Range(0.8f, 2.8f), c * Random.Range(0.75f, 1.2f), false, 5f);
            }
            Dust(mid, Color.Lerp(c, new Color(0.7f, 0.65f, 0.6f), 0.6f), 9, 0.7f, 2.2f);
        }

        static void Chunk(Vector3 p, Vector3 size, Vector3 vel, Color c, bool glass, float life, bool ghost = false)
        {
            Bit b; int max = OuchGame.LowPower ? 60 : 110;
            if (me.bits.Count < max)
            {
                b = new Bit { go = new GameObject("bit") { layer = Layers.Debris } }; b.go.transform.SetParent(me.transform, false); b.mf = b.go.AddComponent<MeshFilter>(); b.mr = b.go.AddComponent<MeshRenderer>(); b.mr.lightProbeUsage = LightProbeUsage.Off; b.bc = b.go.AddComponent<BoxCollider>(); b.rb = b.go.AddComponent<Rigidbody>(); b.rb.interpolation = RigidbodyInterpolation.Interpolate; b.rb.SetDamping(0.1f, 0.3f); b.rb.solverIterations = 3; Compat.Surface(b.bc, 0.55f, 0.25f); me.bits.Add(b);
            }
            else { b = me.bits[me.nextBit]; me.nextBit = (me.nextBit + 1) % me.bits.Count; }
            b.go.SetActive(true); b.bc.enabled = !ghost; b.mf.sharedMesh = glass ? Assets.Shard : Assets.Cube; b.mr.sharedMaterial = glass ? me.glassMat : me.chunkMat; b.mr.shadowCastingMode = glass ? ShadowCastingMode.Off : ShadowCastingMode.On; b.bc.size = glass ? new Vector3(0.8f, 0.8f, 0.12f) : Vector3.one; me.block.Clear(); me.block.SetColor(IdTint, c); b.mr.SetPropertyBlock(me.block);
            var t = b.go.transform; Quaternion q = Random.rotation; t.SetPositionAndRotation(p, q); t.localScale = size; b.size = 1f; b.rb.position = p; b.rb.rotation = q; b.rb.mass = Mathf.Clamp(size.x * size.y * size.z * 240f, 0.15f, 9f); b.rb.SetVel(vel); b.rb.SetSpin(Rnd * 9f); b.die = Time.time + life * Random.Range(0.8f, 1.2f);
        }

        void Update()
        {
            float now = Time.time; for (int i = 0; i < bits.Count; i++) { var b = bits[i]; if (!b.go.activeSelf || now < b.die - 0.4f) continue; if (now >= b.die) { b.go.SetActive(false); continue; } float k = (b.die - now) / 0.4f; if (b.size > k) { b.go.transform.localScale *= k / b.size; b.size = k; } }
            if (flash > 0f) { flash = Mathf.Max(0f, flash - Time.deltaTime * 3.4f); Shader.SetGlobalVector(IdFlashPos, new Vector4(flashPos.x, flashPos.y, flashPos.z, 15f)); Shader.SetGlobalVector(IdFlashCol, flashCol * (flash * flash)); }
            for (int i = blasts.Count - 1; i >= 0; i--) { var b = blasts[i]; float was = b.t; b.t += Time.deltaTime; if ((int)(was * 24f) != (int)(b.t * 24f) && b.t < 1.1f) Emit(smoke, b.p + Vector3.up * (b.t * 4.6f) + Rnd * 0.5f * b.scale, Vector3.up * 2.4f + Rnd * 0.6f, Random.Range(1.5f, 2.2f) * b.scale, Random.Range(1.8f, 2.8f), new Color(0.2f, 0.19f, 0.18f, 0.74f), Random.Range(0f, 360f)); if (b.t > 1.1f) blasts.RemoveAt(i); else blasts[i] = b; }
        }
        public static void Clear()
        {
            if (me == null) return; foreach (var b in me.bits) b.go.SetActive(false); foreach (var p in new[] { me.smoke, me.fire, me.spark, me.drop, me.star, me.ring, me.confetti, me.glow, me.work, me.mist, me.foam }) p.Clear(); me.blasts.Clear(); me.flash = 0f; Shader.SetGlobalVector(IdFlashCol, Color.black);
        }
    }
}

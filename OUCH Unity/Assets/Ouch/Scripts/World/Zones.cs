// The parts of a level that do things to you: water, slides, the river, jets,
// chimneys, the Riptide, the bowl, the haunted manor and the volcano.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class Zones : MonoBehaviour
    {
        LevelWorld world; ZoneSet set; readonly List<Path> paths = new List<Path>(); Path riding; float rideU, rideSpeed, rideCool, bowlT = -1f, waveClock, portalT = -1f; SpotZone portal; readonly Dictionary<string, float> cool = new Dictionary<string, float>(); bool inWater; float wake; float chaosAt = -99f; readonly List<Spray> sprays = new List<Spray>(); PoolZone wave;
        struct Spray { public Vector3 p, dir; public float until; }
        sealed class Path { public PathZone z; public Vector3[] p; public Bounds box; public float seg; }

        public void Init(LevelWorld w)
        {
            world = w; var t = Resources.Load<TextAsset>("Ouch/Data/zones"); if (t != null) foreach (var s in JsonUtility.FromJson<ZoneFile>(t.text).sets) if (s.level == w.Id) set = s; if (set == null) set = new ZoneSet { pools = new PoolZone[0], paths = new PathZone[0], spots = new SpotZone[0] };
            foreach (var z in set.paths) { int n = z.pts.Length / 3; var p = new Vector3[n]; for (int i = 0; i < n; i++) p[i] = new Vector3(z.pts[i * 3], z.pts[i * 3 + 1], z.pts[i * 3 + 2]); var b = new Bounds(p[0], Vector3.zero); float len = 0f; for (int i = 1; i < n; i++) { b.Encapsulate(p[i]); len += (p[i] - p[i - 1]).magnitude; } b.Expand(4f); paths.Add(new Path { z = z, p = p, box = b, seg = len / Mathf.Max(1, n - 1) }); }
            foreach (var p in set.pools) if (p.wave != 0) wave = p; Shader.SetGlobalVector("_OuchWave", wave != null ? new Vector4(wave.x0, wave.x1, wave.z0, wave.z1) : new Vector4(0f, -1f, 0f, -1f));
        }
        public void ResetZones() { riding = null; bowlT = portalT = -1f; portal = null; cool.Clear(); inWater = false; rideCool = 0f; sprays.Clear(); chaosAt = -99f; }
        bool Ready(string id, float seconds) { float t; if (cool.TryGetValue(id, out t) && OuchGame.Clock < t) return false; cool[id] = OuchGame.Clock + seconds; return true; }

        // ------------------------------------------------------------------ water
        /// <summary>Height of the wave pool's moving surface.</summary>
        float Swell { get { return Mathf.Repeat(waveClock, 18.6f) < 5f ? 1.9f : 1f; } }
        void Update() { swell = M.Ease(swell, Swell, 1.5f, Time.deltaTime); Shader.SetGlobalVector("_OuchWaveTime", new Vector4(waveClock, swell, 0f, 0f)); } float swell = 1f;
        float WaveAt(float z) { if (wave == null) return 0f; float phase = (z - wave.z0) * 0.42f + waveClock * 1.35f; float shore = Mathf.Clamp01((z - wave.z0) / 9f); float big = swell; return Mathf.Pow(Mathf.Max(0f, Mathf.Sin(phase)), 2f) * 0.55f * shore * big; }
        PoolZone PoolAt(Vector3 p) { foreach (var q in set.pools) if (p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1 && p.y > q.floor - 1.2f && p.y < q.surface + 2.4f) return q; return null; }
        Path River { get { foreach (var p in paths) if (p.z.kind == "river") return p; return null; } }
        /// <summary>Water under a point: surface height and current. False on dry land.</summary>
        public bool Water(Vector3 p, out float surface, out Vector3 flow, out string label)
        {
            flow = Vector3.zero; surface = 0f; label = null; var q = PoolAt(p); if (q != null) { surface = q.surface; label = q.label; if (q == wave) { surface += WaveAt(p.z); flow = new Vector3(0f, 0f, -1.2f); } return true; }
            var r = River; if (r != null && p.y < 1.6f && p.y > -2.5f) { int i; float d = Nearest(r, p, out i, true); if (d < r.z.width) { surface = -0.28f; label = "TUBE RIDE!"; flow = (r.p[(i + 1) % r.p.Length] - r.p[i]).normalized * r.z.speed; return true; } } return false;
        }
        static float Nearest(Path q, Vector3 p, out int at, bool flat) { float best = 1e9f; at = 0; for (int i = 0; i < q.p.Length; i++) { Vector3 d = q.p[i] - p; if (flat) d.y = 0f; float m = d.sqrMagnitude; if (m < best) { best = m; at = i; } } return Mathf.Sqrt(best); }

        /// <summary>Buoyancy, drag, currents and swimming. Returns true while the body floats.</summary>
        public bool Swim(Actor a, float dt, Vector3 want, HeroRun run)
        {
            if (run != null) waveClock += dt; float surface; Vector3 flow; string label; Vector3 c = a.Centre; if (riding != null && run != null || !Water(c, out surface, out flow, out label) || c.y > surface + 0.55f) { if (run != null) inWater = false; return false; }
            Vector3 v = a.Velocity; bool deep = c.y < surface + 0.12f; if (run != null && !inWater && deep) { inWater = true; { float fall = -v.y; if (fall > 1.2f || v.magnitude > 4f) run.Splashdown(Mathf.Max(fall, v.magnitude * 0.45f), new Vector3(c.x, surface, c.z), label); Progress.Count(label == "TUBE RIDE!" ? "river" : "pool", 1); } }
            if (run != null && deep && (wake -= dt * v.magnitude) < 0f) { wake = 0.8f; Fx.Foam(new Vector3(c.x, surface, c.z), Random.Range(1f, 1.7f), 1.6f); } float drag = Mathf.Exp(-1.9f * dt); foreach (int i in Actor.BodyParts)
            {
                var b = a.Bodies[i]; float depth = surface - b.position.y; if (depth < -0.12f) continue; float wet = Mathf.Clamp01((depth + 0.12f) / 0.34f); Vector3 bv = b.Vel(); float lift = -OuchGame.Tune.gravity * wet * (i == Actor.Head || i == Actor.Torso ? 1.45f : 1.08f); bv.y = (bv.y + lift * dt) * Mathf.Lerp(1f, Mathf.Exp(-3.6f * dt), wet);
                Vector3 target = flow + want * 2.6f; bv.x = target.x + (bv.x - target.x) * Mathf.Lerp(1f, drag, wet); bv.z = target.z + (bv.z - target.z) * Mathf.Lerp(1f, drag, wet); b.SetVel(bv); b.SetSpin(b.angularVelocity * Mathf.Lerp(1f, Mathf.Exp(-2.6f * dt), wet));
            }
            return deep;
        }
        /// <summary>The surface above a point, or the point's own height on dry land.</summary>
        public float Surface(Vector3 p) { float s; Vector3 f; string l; return Water(p, out s, out f, out l) ? s : p.y; }
        /// <summary>Cheap version for floating toys: keeps a loose prop on the surface.</summary>
        void FixedUpdate()
        {
            if (world == null || OuchGame.I == null) return; if (OuchGame.I.Phase != Phase.Live) waveClock += Time.fixedDeltaTime; float dt = Time.fixedDeltaTime; if (set.pools.Length == 0 && River == null) { Sprays(); return; } int n = world.Props.Count, step = Mathf.Max(1, n / 8); int from = (int)(Time.fixedTime / Time.fixedDeltaTime) % 8;
            for (int k = from * step; k < Mathf.Min(n, from * step + step); k++) { var p = world.Props[k]; if (p.Body == null || p.Body.isKinematic || p.Broken || p.Body.IsSleeping()) continue; float s; Vector3 f; string l; Vector3 at = p.transform.position; if (!Water(at, out s, out f, out l)) continue; float r = Mathf.Max(0.12f, p.LocalBounds.extents.y), d = s - at.y + r * 0.5f; if (d <= 0f) continue; bool floats = p.Stuff == Stuff.Plastic || p.Stuff == Stuff.Wood || p.Stuff == Stuff.Soft; Vector3 v = p.Body.Vel(); v.y += (floats ? Mathf.Clamp(d / r, 0f, 2.2f) * 11.5f : 5f) * dt * 8f; v *= Mathf.Exp(-1.5f * dt * 8f); v += (M.Flat(f) - M.Flat(v)) * Mathf.Min(1f, dt * 8f); p.Body.SetVel(v); }
            Sprays();
        }

        // ------------------------------------------------------------------ rides
        public bool Busy { get { return riding != null || portalT >= 0f || bowlT >= 0f; } }
        public void Rides(HeroRun run, Actor a, float dt)
        {
            Vector3 p = a.Centre, v = a.Velocity; if (portalT >= 0f) { Portal(run, a, dt); return; } if (riding != null) { Follow(run, a, dt); return; }
            if (bowlT >= 0f) { Bowl(run, a, dt); return; } if (OuchGame.Clock > rideCool) foreach (var q in paths) { if (q.z.kind == "river" || !q.box.Contains(p)) continue; int i; float d = Nearest(q, p, out i, false); if (i > q.p.Length - 5) continue; bool vent = q.z.kind == "vent"; if (vent && i > 3) continue; float dy = p.y - q.p[i].y; if (d > q.z.width * (vent ? 1.15f : 0.85f) || dy < -0.5f || dy > 1.7f && !vent) continue; Enter(run, a, q, i, v); return; }
            foreach (var s in set.spots) Spot(run, a, s, p, v);
        }
        void Enter(HeroRun run, Actor a, Path q, int i, Vector3 v)
        {
            riding = q; rideU = i; Vector3 tan = (q.p[Mathf.Min(i + 1, q.p.Length - 1)] - q.p[i]).normalized; rideSpeed = Mathf.Clamp(Vector3.Dot(v, tan) * 0.9f, 4.5f, q.z.speed); Vector3 at = a.Centre; if (q.z.kind == "vent") { run.Beat("vent", 1500, "RIPTIDE!", at, M.Hex(0x7dd3ff)); Sound.Any("wp/wp_rush_", 2, at, 1f); Progress.Count("vent", 1); } else { run.Beat("slide", 600, "SLIDE!", at, M.Hex(0x7dd3ff)); Sound.Splash(at, 0.7f); Progress.Count("slide", 1); }
        }
        void Follow(HeroRun run, Actor a, float dt)
        {
            var q = riding; bool vent = q.z.kind == "vent"; int n = q.p.Length; int i = Mathf.Clamp((int)rideU, 0, n - 2); float f = rideU - i; Vector3 here = Vector3.Lerp(q.p[i], q.p[i + 1], f), tan = (q.p[i + 1] - q.p[i]).normalized; rideSpeed = vent ? Mathf.MoveTowards(rideSpeed, q.z.speed, 40f * dt) : Mathf.Clamp(rideSpeed + (-tan.y * 11.5f * 0.92f - rideSpeed * 0.07f) * dt, 4f, q.z.speed);
            rideU += rideSpeed * dt / Mathf.Max(0.05f, q.seg); Vector3 want = here + Vector3.up * (vent ? 0f : 0.42f), v = tan * rideSpeed + Vector3.ClampMagnitude((want - a.Centre) * 9f, 8f), cur = a.Velocity; a.Push((v - cur) * Mathf.Min(1f, 14f * dt)); foreach (int k in Actor.BodyParts) a.Bodies[k].AddForce(Vector3.up * (11.5f * dt), ForceMode.VelocityChange); run.Active(); if (Random.value < dt * 26f && !vent) Fx.Spray(a.Centre + Vector3.down * 0.2f, -tan * 2f + Vector3.up * 2.4f, new Color(0.88f, 0.97f, 1f, 0.8f));
            if (!vent && (a.Centre - here).magnitude > q.z.width * 1.5f) { riding = null; rideCool = OuchGame.Clock + 1.2f; return; }
            if (rideU < n - 1.6f) return; riding = null; rideCool = OuchGame.Clock + (vent ? 2.2f : 1.4f); Vector3 exit = tan * Mathf.Max(rideSpeed, 7f); if (vent) { exit = M.Flat(tan).normalized * 11f + Vector3.up * 11.6f; run.Beat("vent", 1200, "SPLASHDOWN!", a.Centre, M.Hex(0x7dd3ff)); Fx.Splash(a.Centre, 2.2f); Sound.Any("wp/wp_air_", 1, a.Centre, 1f); run.G.Rig.Shake(0.5f); } else if (q.z.exitLift > 0f) { exit += Vector3.up * q.z.exitLift; run.Beat("slide", 400, "SENT!", a.Centre, M.Hex(0x7dd3ff)); } a.Push(exit - a.Velocity); a.ResetJiggle();
        }
        void Spot(HeroRun run, Actor a, SpotZone s, Vector3 p, Vector3 v)
        {
            Vector3 c = M.V3(s.p); float d = new Vector2(p.x - c.x, p.z - c.z).magnitude; bool hall = s.id == "castle" && p.z > c.z && p.z < 87f && Mathf.Abs(p.x - c.x) < 2.5f && v.magnitude < 6f; if (d > s.r && !hall) return; Color k = M.Hex(0xffb02e);
            if (s.kind == "chimney") { if (p.y > c.y + 0.5f || p.y < c.y - s.h || !Ready(s.id, s.cooldown)) return; a.Push(Vector3.up * (s.power - v.y) + new Vector3(Random.Range(-3f, 3f), 0f, Random.Range(1f, 4f))); run.Beat("chimney", s.points, s.label, c, k); Fx.Explosion(c, 0.75f, M.Hex(0xfff0c0), M.Hex(0xff6a1e), new[] { M.Hex(0x14161a) }); Sound.Explosion(c, 0.7f); run.G.Rig.Shake(0.8f); Sound.Voice("scream", run.G.Flyer, p, 1f, 0f); return; }
            if (s.kind == "jet") { if (p.y > s.h || !Ready(s.id, s.cooldown)) return; a.Push(Vector3.up * Mathf.Max(0f, s.power - v.y)); run.Beat("pad", s.points * 2, s.label, p, M.Hex(0x7dd3ff)); Progress.Count("pad", 1); Fx.Splash(p, 1.6f); Sound.Splash(p, 1.4f); return; }
            if (s.kind == "bowl") { if (p.y > c.y + s.h + 1f || p.y < c.y + 1f || !Ready(s.id, s.cooldown)) return; bowlT = 0f; portal = s; run.Beat("bowl", s.points, s.label, p, M.Hex(0x7dd3ff)); return; }
            if (s.kind == "volcano") { if (p.y > c.y + s.h || p.y < c.y - 6f || !Ready(s.id, s.cooldown)) return; a.Push(Vector3.up * (s.power - v.y) + M.Flat(-c + new Vector3(0f, 0f, 60f)).normalized * 7f); run.Beat("volcano", s.points, s.label, c, M.Hex(0xff6a1e)); Fx.Explosion(c, 1.7f, M.Hex(0xfff0c0), M.Hex(0xff3c14), new[] { M.Hex(0x1a0f0a), M.Hex(0xff5a1e) }); Sound.Explosion(c, 1.6f); run.G.Rig.Shake(1.1f); Startle(c, 40f, true); return; }
            if (s.kind == "portal") { if (p.y > c.y + s.h || !Ready(s.id, s.cooldown)) return; portal = s; portalT = 0f; run.LetGo(false); run.G.Hero.Vanish(true); Sound.Play("breaks/crash_door_02", p, 1f); Fx.Dust(c, new Color(0.4f, 0.4f, 0.5f), 14, 1f, 3f); }
        }
        void Portal(HeroRun run, Actor a, float dt)
        {
            portalT += dt; Vector3 o = M.V3(portal.dir); a.Teleport(Vector3.Lerp(M.V3(portal.p), o, M.Smooth(0.2f, 1f, portalT)), true); run.Active(); if ((int)(portalT * 5f) != (int)((portalT - dt) * 5f)) { Sound.Any("impacts/impactWood_heavy_", 3, o, 0.8f, 0.8f, 0.02f, "000", 0); run.G.Rig.Shake(0.25f); } if (portalT < 1.15f) return;
            portalT = -1f; run.G.Hero.Vanish(false); Vector3 dir = portal.id == "castle" ? new Vector3(0f, 0.3f, 1f).normalized : new Vector3(0.48f, 0.66f, -0.57f).normalized; a.Teleport(o + dir * 1.4f, true); a.Push(dir * portal.power); a.ResetJiggle(); run.Beat("portal", portal.points, portal.label, o, M.Hex(0xc9a4ff)); Fx.Explosion(o, 0.7f, M.Hex(0xe8d8ff), M.Hex(0x9a5cff), new[] { M.Hex(0x2a1f3a) }); Sound.Explosion(o, 0.5f); Sound.Voice("scream", run.G.Flyer, o, 1f, 0f); portal = null;
        }
        void Bowl(HeroRun run, Actor a, float dt)
        {
            bowlT += dt; Vector3 c = M.V3(portal.p); float k = Mathf.Clamp01(bowlT / 3f), r = Mathf.Lerp(portal.r * 0.86f, 0.9f, k * k), w = Mathf.Lerp(8.5f, 6f, k) / Mathf.Max(1f, r) * 1.6f, ang = bowlT * w; Vector3 at = c + new Vector3(Mathf.Cos(ang) * r, Mathf.Lerp(portal.h - 0.6f, 1.4f, k), Mathf.Sin(ang) * r); a.Push(Vector3.ClampMagnitude((at - a.Centre) * 12f, 16f) - a.Velocity); run.Active(); if (Random.value < dt * 24f) Fx.Spray(a.Centre, Vector3.up * 2f + Random.insideUnitSphere * 2f, new Color(0.88f, 0.97f, 1f, 0.8f)); if (bowlT < 3f) return; bowlT = -1f; run.Beat("bowl", 900, "FLUSHED!", a.Centre, M.Hex(0x7dd3ff)); Fx.Splash(c, 2f); Sound.Splash(c, 1.8f); Progress.Count("bowl", 1);
        }

        // ------------------------------------------------------------------ the street reacts
        public void Geyser(Prop hydrant, Vector3 dir) { Vector3 p = hydrant.transform.position; sprays.Add(new Spray { p = p + Vector3.up * 0.4f, dir = (M.Flat(dir).normalized * 0.35f + Vector3.up).normalized, until = OuchGame.Clock + 7f }); Sound.Play("water/water_loop_water_01", p, 0.8f); Sound.Splash(p, 1.3f); }
        void Sprays()
        {
            for (int i = sprays.Count - 1; i >= 0; i--) { var s = sprays[i]; if (OuchGame.Clock > s.until) { sprays.RemoveAt(i); continue; } for (int k = 0; k < 2; k++) Fx.Spray(s.p, s.dir * Random.Range(7f, 10f), new Color(0.85f, 0.95f, 1f, 0.85f)); var a = OuchGame.I.Hero; if (a != null && a.Limp && M.Flat(a.Centre - s.p).magnitude < 0.9f && a.Centre.y < s.p.y + 3.5f && a.Centre.y > s.p.y - 0.3f) a.Push(Vector3.up * 34f * Time.fixedDeltaTime); }
        }
        /// <summary>People nearby look, flinch or run.</summary>
        public void Startle(Vector3 at, float radius, bool blast) { if (!blast && OuchGame.Clock - chaosAt < 0.4f) return; chaosAt = OuchGame.Clock; foreach (var n in world.Npcs) if (!n.Down && (n.transform.position - at).sqrMagnitude < radius * radius) n.Scare(at, blast ? 6f : 2.4f, blast); }
    }
}

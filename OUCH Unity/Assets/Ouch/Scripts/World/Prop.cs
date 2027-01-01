// Anything on the map you can hit: crates, barrels, cars, benches, windows, trees.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public enum Stuff { Wood, Metal, Glass, Plastic, Stone, Soft, Leaf }

    public sealed class Prop : MonoBehaviour
    {
        public PropData D { get; private set; }
        public string Type { get { return D.type; } }
        public LevelWorld World { get; private set; }
        public Rigidbody Body { get; private set; }
        public Stuff Stuff { get; private set; }
        public Color Tint { get; private set; }
        public Bounds LocalBounds { get; private set; }
        /// <summary>Its outline in the world.</summary>
        public Bounds Area { get { return rend != null ? rend.bounds : new Bounds(transform.position, Vector3.zero); } }
        public Vector3 PrevVel { get; private set; }
        public bool Broken { get; private set; }
        public bool Exploded { get; private set; }
        public bool Toppled { get; private set; }
        public bool Moving { get { return track != null; } }
        public bool IsCar { get { return D.traffic != 0 && D.type == "car" || D.vehicle != 0; } }
        public bool Explosive { get { return D.explosive != 0 && !Exploded; } }
        [System.NonSerialized] public int Hits; [System.NonSerialized] public float LastHit = -99f, LastBump = -99f, LastFlash = -99f, LastMiss = -99f, LastBounce = -99f, Health;

        Vector3 homePos; Quaternion homeRot; float homeUp; Track track; Collider[] cols; MeshRenderer rend; MeshFilter filter; Mesh dented; bool freed, placed; float alarmUntil;
        static readonly Dictionary<Collider, Prop> lookup = new Dictionary<Collider, Prop>();
        public static Prop Of(Collider c) { Prop p; return c != null && lookup.TryGetValue(c, out p) ? p : null; }

        static readonly HashSet<string> big = new HashSet<string> { "car", "vehicle", "street", "lamp", "billboard", "tree", "canopy", "mixer", "dumpster", "lifeguardTower", "cabana", "wreckingBall", "window", "sign", "zoneSign", "parkSign" };

        public static Prop Create(LevelWorld w, PropData d)
        {
            var go = new GameObject(d.id); var p = go.AddComponent<Prop>(); p.D = d; p.World = w; p.Stuff = StuffOf(d); p.Tint = M.C(d.col);
            go.layer = d.traffic != 0 ? Layers.Traffic : big.Contains(d.type) ? Layers.Props : Layers.Small;
            go.transform.SetParent(w.PropRoot, false); p.homePos = M.V3(d.p); p.homeRot = M.Q(d.q); go.transform.SetPositionAndRotation(p.homePos, p.homeRot);
            if (d.track >= 0) p.track = w.Tracks[d.track];
            if (d.mesh >= 0 && d.hidden == 0)
            {
                p.filter = go.AddComponent<MeshFilter>(); p.filter.sharedMesh = w.Meshes[d.mesh]; p.rend = go.AddComponent<MeshRenderer>(); p.rend.sharedMaterials = LevelWorld.Pick(w.PropMats, w.MeshMats[d.mesh]);
                p.rend.lightProbeUsage = LightProbeUsage.Off; p.rend.reflectionProbeUsage = ReflectionProbeUsage.Off; p.LocalBounds = w.Meshes[d.mesh].bounds;
            }
            var list = new List<Collider>(); Bounds cb = new Bounds(); bool first = true;
            if (d.cols != null) foreach (var c in d.cols)
            {
                var col = LevelWorld.AddCollider(go.transform, c, go.layer, false); list.Add(col); lookup[col] = p;
                var b = new Bounds(M.V3(c.p), M.V3(c.s)); if (first) { cb = b; first = false; } else cb.Encapsulate(b);
            }
            p.cols = list.ToArray(); if (d.mesh < 0 || d.hidden != 0) p.LocalBounds = cb;
            bool dynamic = d.bt == 0 && d.mass > 0.01f && d.kinematic == 0 && p.track == null && d.craneBall == 0;
            if (dynamic || p.track != null || d.kinematic != 0 || d.craneBall != 0)
            {
                p.Body = go.AddComponent<Rigidbody>(); p.Body.mass = Mathf.Max(0.2f, d.mass); p.Body.SetDamping(Mathf.Max(0.05f, d.ld), Mathf.Max(0.1f, d.ad)); p.Body.isKinematic = !dynamic;
                p.Body.interpolation = RigidbodyInterpolation.Interpolate; p.Body.maxDepenetrationVelocity = 4f;
                if (dynamic) p.Body.Sleep();
            }
            if (d.type == "balloon") go.AddComponent<Bob>().Height = d.p[1] > 14f ? 0.35f : 0.22f;
            p.homeUp = (p.homeRot * Vector3.up).y; p.Health = HealthOf(d); p.Clear(); return p;
        }
        /// <summary>A table takes no notice of the umbrella pole that stands in the middle of it.</summary>
        void Clear() { if (D.skip == null) return; foreach (int i in D.skip) if (i >= 0 && i < World.Fixed.Count) foreach (var c in cols) Physics.IgnoreCollision(c, World.Fixed[i], true); }

        static Stuff StuffOf(PropData d)
        {
            switch (d.type)
            {
                case "window": case "vanGlass": case "lightString": return Stuff.Glass;
                case "tree": case "planter": return Stuff.Leaf;
                case "ball": case "tube": case "lilo": case "raft": case "floatToy": case "noodle": case "kickboard": case "volley": case "cooler": case "buoy": case "cone": case "lounger": case "rescueCan": case "rescueBoard": case "bucket": case "diveBoard": case "floatLounge": case "balloon": case "trampoline": return Stuff.Plastic;
                case "towel": case "canopy": case "parasol": case "trash": case "food": case "cabana": return Stuff.Soft;
                case "crate": case "sodaCrate": case "pallet": case "bench": case "table": case "board": case "chair": case "sign": case "parkSign": case "zoneSign": case "billboard": case "barrier": case "foodcart": return Stuff.Wood;
                case "pot": case "castle": return Stuff.Stone;
                default: return d.explosive != 0 && d.boomKind == "crate" ? Stuff.Wood : Stuff.Metal;
            }
        }
        static float HealthOf(PropData d)
        {
            switch (d.type)
            {
                case "window": case "vanGlass": case "balloon": case "lightString": return 0.5f;
                case "crate": case "sodaCrate": return 1.55f; case "barrier": case "pallet": return 1.15f; case "parkSign": case "zoneSign": case "pot": return 1.0f;
                case "castle": return 1f; case "tree": return 0.6f; case "chair": case "table": case "board": return 1.7f; case "bench": case "billboard": return 2.1f; case "parasol": return 1.3f;
                default: return 0f; // unbreakable
            }
        }
        /// <summary>Least impact strength that marks this thing at all.</summary>
        public float Threshold { get { return Stuff == Stuff.Glass ? 0.3f : D.type == "tree" ? 0.55f : 0.5f; } }

        void FixedUpdate()
        {
            if (track != null && !freed)
            {
                Vector3 p; Quaternion q; bool smooth = track.Sample(OuchGame.Clock, out p, out q); var was = transform.position;
                if (smooth && placed) { Body.MovePosition(p); Body.MoveRotation(q); PrevVel = (p - was) / Time.fixedDeltaTime; }
                else { Body.position = p; Body.rotation = q; transform.SetPositionAndRotation(p, q); PrevVel = Vector3.zero; }
                placed = true; return;
            }
            if (Body != null && !Body.isKinematic) { PrevVel = Body.IsSleeping() ? Vector3.zero : Body.Vel(); if (homePos.y > -60f && transform.position.y < -40f) Body.isKinematic = true; if (rollUntil > 0f && (OuchGame.Clock > rollUntil || transform.up.y < 0.6f)) Roll(false); }
        }

        /// <summary>The first time a loose thing falls over it pays. True only once.</summary>
        public bool CheckTopple()
        {
            if (Toppled || Broken || Body == null || Body.isKinematic || homeUp < 0.7f || Body.IsSleeping()) return false;
            if ((transform.rotation * Vector3.up).y > 0.45f) return false;
            Toppled = true; return true;
        }

        public void Shove(Vector3 dir, float strength, Vector3 at)
        {
            if (Body == null || Broken) return;
            if (D.craneBall != 0 && !freed) { freed = true; Body.isKinematic = false; Body.mass = 420f; Body.SetVel(dir * 3f); return; }
            if (Body.isKinematic) return;
            float cap = D.vehicle != 0 ? 1.6f : Mathf.Clamp(26f / Mathf.Sqrt(Body.mass), 0.8f, 7f);
            Vector3 v = M.Flat(dir).normalized * Mathf.Min(cap, strength * cap * 0.55f); v.y = Mathf.Min(1.6f, strength * 0.5f) * (D.vehicle != 0 ? 0.2f : 1f);
            Body.AddForceAtPosition(v * Body.mass, at, ForceMode.Impulse); if (D.type == "cart" && strength > 0.12f) Roll(true);
        }
        float rollUntil = -1f;
        /// <summary>A trolley on castors runs away down the street until it tires or falls over.</summary>
        void Roll(bool on) { if (on == rollUntil > 0f && !on) return; if (on && rollUntil <= 0f) foreach (var c in cols) Compat.Surface(c, 0.015f, 0.2f, true); if (!on) { for (int i = 0; i < cols.Length; i++) Compat.Surface(cols[i], D.cols[i].fr, D.cols[i].re); } rollUntil = on ? OuchGame.Clock + 4.5f : -1f; Body.SetDamping(on ? 0.24f : Mathf.Max(0.05f, D.ld), on ? 2.4f : Mathf.Max(0.1f, D.ad)); }

        /// <summary>Take damage. Returns true when it just broke.</summary>
        /// <summary>The castle tops shrug off bodies; only a blast brings them down.</summary>
        public bool BlastOnly { get { return D.type == "castle"; } }
        public bool Damage(float strength, bool blast = false)
        {
            if (Broken || Health <= 0f || strength < Threshold || BlastOnly && !blast) return false;
            Health -= strength; if (Health > 0f) return false; Health = 0f; return true;
        }

        public void Break(Vector3 vel, float strength)
        {
            if (Broken) return; Broken = true;
            Bounds b = LocalBounds; Fx.Shatter(this, transform, b, vel, strength); Show(false);
        }
        public void Vanish() { Exploded = true; Broken = true; Show(false); }

        void Show(bool on)
        {
            if (rend != null) rend.enabled = on; for (int i = 0; i < cols.Length; i++) cols[i].enabled = on;
            if (Body != null && !on) { Body.SetVel(Vector3.zero); Body.isKinematic = true; }
        }

        /// <summary>Push the bodywork in where something hit it.</summary>
        public void Dent(Vector3 worldPoint, Vector3 worldDir, float strength)
        {
            if (filter == null) return;
            if (dented == null) { if (!World.Meshes[D.mesh].isReadable) return; dented = Instantiate(World.Meshes[D.mesh]); filter.sharedMesh = dented; }
            var v = dented.vertices; Vector3 p = transform.InverseTransformPoint(worldPoint), dir = transform.InverseTransformDirection(worldDir).normalized; float r = 0.45f + 0.25f * strength, deep = Mathf.Min(0.24f, 0.09f * strength); bool any = false;
            for (int i = 0; i < v.Length; i++) { float d = (v[i] - p).magnitude; if (d > r) continue; float k = 1f - d / r; v[i] += dir * (deep * k * k * (0.75f + 0.5f * Mathf.PerlinNoise(v[i].x * 7f, v[i].z * 7f + v[i].y * 5f))); any = true; }
            if (any) dented.vertices = v;
        }
        public void Alarm() { if (Time.time < alarmUntil) return; alarmUntil = Time.time + 6f; Sound.Play("uj/uj_car_01", transform.position, 0.6f); }

        public void ResetProp()
        {
            Hits = 0; LastHit = LastBump = LastFlash = LastMiss = LastBounce = -99f; Health = HealthOf(D); Toppled = false; freed = false; placed = false; if (rollUntil > 0f) Roll(false);
            if (Broken || Exploded) { Broken = Exploded = false; Show(true); Clear(); }
            if (dented != null) { filter.sharedMesh = World.Meshes[D.mesh]; Destroy(dented); dented = null; }
            if (track != null) return;
            bool dynamic = D.bt == 0 && D.mass > 0.01f && D.kinematic == 0 && D.craneBall == 0;
            if (Body != null)
            {
                if (dynamic) { Body.isKinematic = false; Body.SetVel(Vector3.zero); Body.SetSpin(Vector3.zero); } else { Body.SetVel(Vector3.zero); Body.isKinematic = true; }
                Body.position = homePos; Body.rotation = homeRot; transform.SetPositionAndRotation(homePos, homeRot); if (dynamic) Body.Sleep();
            }
        }
        void OnDestroy() { if (cols != null) foreach (var c in cols) if (c != null) lookup.Remove(c); if (dented != null) Destroy(dented); }
    }

    /// <summary>Balloons ride up and down on the night air.</summary>
    public sealed class Bob : MonoBehaviour
    {
        public float Height = 0.2f; Vector3 home; float phase;
        void Start() { home = transform.position; phase = home.x * 1.7f + home.z; }
        void FixedUpdate() { float t = OuchGame.Clock * (Height > 0.3f ? 0.6f : 0.9f) + phase; transform.position = home + new Vector3(Mathf.Sin(t * 0.7f) * 0.10f, Mathf.Sin(t) * Height, Mathf.Cos(t * 0.6f) * 0.10f); }
    }
}

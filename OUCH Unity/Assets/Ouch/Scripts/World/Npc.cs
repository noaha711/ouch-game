// The crowd. Cheap procedural animation until something hits them, then a ragdoll.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class Npc : MonoBehaviour
    {
        public NpcData D { get; private set; } public bool Down { get; private set; } [System.NonSerialized] public float LastHit = -99f;
        LevelWorld world; Actor actor; CapsuleCollider cap; Track track; Route route; Quaternion[] pose; float seed, phase, scaredUntil, downAt, hipY, speed, nextPose; Vector3 last, home, fleeFrom; Quaternion homeRot; bool flee; string mode; Prop bike; float yaw; readonly FloorLife floor = new FloorLife();
        static readonly Dictionary<Collider, Npc> lookup = new Dictionary<Collider, Npc>(); static readonly Dictionary<Prop, Npc> riders = new Dictionary<Prop, Npc>(); static readonly List<Npc> fallen = new List<Npc>();
        public static Npc Of(Collider c) { Npc n; if (c == null) return null; if (lookup.TryGetValue(c, out n)) return n; var part = c.GetComponentInParent<BodyPart>(); return part != null && part.Owner != null && part.gameObject.layer == Layers.Crowd ? part.Owner.GetComponentInParent<Npc>() : null; }

        // Which model and recolour each kind of citizen wears.
        static readonly string[] office = { "nine-to-five", "nine-to-five--navy", "nine-to-five--sand", "nine-to-five--plum" }, street = { "jack-crash--denim", "dusty-drifter--red", "viper-vale--coral", "dusty-drifter--blue", "jack-crash--olive", "viper-vale--violet", "nine-to-five--sand" }, build = { "dusty-drifter--orange", "dusty-drifter--red" }, beachM = { "vacation-disaster", "vacation-disaster--lime", "vacation-disaster--sunset", "vacation-disaster--violet" }, beachF = { "viper-vale--coral", "viper-vale--violet", "viper-vale--sun", "jungle-jinx--hibiscus" }, guard = { "viper-vale--guard", "vacation-disaster--guard" }, mascots = { "captain-catastrophe", "emerald-ace", "bonehead", "chrome-reaper" }, park = { "vacation-disaster--lime", "viper-vale--coral", "dusty-drifter--blue", "viper-vale--sun", "nine-to-five--sand", "jack-crash--denim", "vacation-disaster--sunset", "viper-vale--violet" };
        static string Skin(NpcData d, string level, int i)
        {
            string l = d.look ?? ""; string[] set; if (!string.IsNullOrEmpty(d.mascot) || d.act == "mascotWalk") set = mascots; else if (l.StartsWith("builder")) set = build; else if (l == "punk") return "riot-rex"; else if (l.Contains("Lifeguard")) return guard[d.female != 0 ? 0 : 1]; else if (level == "waterpark") set = d.female != 0 ? beachF : beachM; else if (level == "themepark") set = park; else if (l == "business" || l == "office" || l == "" && d.female == 0) set = office; else set = street; return set[i % set.Length];
        }
        static FlyerModel ModelFor(string skin) { int at = skin.IndexOf("--", System.StringComparison.Ordinal); return at < 0 ? FlyerModel.Load(skin, null, true) : FlyerModel.Load(skin.Substring(0, at), skin, true); }

        public static Npc Create(LevelWorld w, Transform parent, NpcData d, int index)
        {
            if (OuchGame.LowPower && (index % 5) >= 3) return null; var model = ModelFor(Skin(d, w.Id, index)); if (model == null) return null;
            var n = New(w, parent, d.id, model, index); n.D = d; if (d.track >= 0) n.track = w.Tracks[d.track]; if (d.walk != null && d.walk.Length == 6) n.route = new Route(d, index * 3.7f); n.home = M.V3(d.p); n.homeRot = M.Q(d.q); n.hipY = model.Bind[0].y; n.Choose(); if (n.track != null || n.route != null) n.Carried(); n.ResetNpc(); return n;
        }
        static Npc New(LevelWorld w, Transform parent, string id, FlyerModel model, int index)
        {
            var go = new GameObject("npc " + id) { layer = Layers.Walker }; go.transform.SetParent(parent, false); var n = go.AddComponent<Npc>(); n.world = w; n.seed = index * 1.618f; n.pose = Poses.New(); n.actor = Actor.Create(model, go.transform, Layers.Crowd, false, true); n.cap = go.AddComponent<CapsuleCollider>(); n.cap.isTrigger = false; Compat.Surface(n.cap, 0.4f, 0.1f); lookup[n.cap] = n; n.actor.OnHit(n.OnPartHit); return n;
        }
        /// <summary>Puts a cyclist on every moving bike.</summary>
        public static void AddRiders(LevelWorld w, Transform parent) { int k = 0; foreach (var p in w.Props) { if (p.Type != "bike" || !p.Moving) continue; var n = New(w, parent, p.D.id + "-rider", ModelFor(street[(k++ * 2 + 2) % street.Length]), k * 7); n.D = new NpcData { id = p.D.id + "-rider", track = -1 }; n.bike = p; n.mode = "cycle"; n.Carried(); n.hipY = n.actor.Model.Bind[0].y; riders[p] = n; w.Npcs.Add(n); n.ResetNpc(); } }
        public static void ThrowRider(Prop bike, Vector3 v, HeroRun run) { Npc n; if (!riders.TryGetValue(bike, out n) || n == null || n.Down) return; n.KnockDown(v * 0.7f + bike.PrevVel + Vector3.up * 3f, run); int pts = run.Score.Sheet.biker; run.Add(pts); Progress.Count("rider", 1); run.G.Hud.Pop("BIKE JACKED +" + M.Num(pts), bike.transform.position + Vector3.up, M.Hex(0x7df0c6), 1f); }

        /// <summary>People who go places get a kinematic body: cheaper than dragging a fixed collider about.</summary>
        void Carried() { var b = gameObject.AddComponent<Rigidbody>(); b.isKinematic = true; b.useGravity = false; }

        void Choose()
        {
            string a = D.act ?? "", l = D.look ?? ""; bool pool = !string.IsNullOrEmpty(D.pool); float s; Vector3 f; string lab; if (route != null || track != null && !pool) mode = "walk"; else if (D.sit != 0) mode = l == "parkSun" || a == "sun" ? "lie" : "sit"; else if (world.Zones == null && pool || pool || home.y < 0.35f) mode = "swim"; else if (a == "chat" || a == "shop" || a == "concession") mode = "chat"; else if (a == "phone" || a == "wait") mode = Mathf.Repeat(seed, 1f) < 0.5f ? "phone" : "idle"; else if (a == "spectate" || a == "play" || a == "basketball") mode = "cheer"; else mode = "idle"; if (world.Zones != null && world.Zones.Water(home, out s, out f, out lab)) mode = "swim";
        }

        /// <summary>Height of the ground this person stands on.</summary>
        public float Feet { get { return home.y - 0.9f; } }
        public bool Scared { get { return OuchGame.Clock < scaredUntil; } }
        Vector3 courtAt; float courtYaw, courtPace; string courtAct;
        /// <summary>The ball game moves its players itself.</summary>
        public void OnCourt(Vector3 feet, float turn, float pace, float jump, string act) { courtAt = feet + Vector3.up * (0.9f + jump); courtYaw = turn; courtPace = pace; courtAct = act; }

        void Update()
        {
            if (OuchGame.I == null || Down) return; float t = Time.time; var cam = OuchGame.I.Rig.transform; Vector3 p; Quaternion q; bool scared = OuchGame.Clock < scaredUntil;
            if (bike != null) { p = bike.transform.position + bike.transform.rotation * new Vector3(0f, 0.55f, -0.12f); q = Facing(bike.PrevVel, bike.transform.rotation); speed = bike.PrevVel.magnitude; }
            else if (courtAct != null) { p = scared ? last : courtAt; q = Quaternion.Euler(0f, courtYaw, 0f); speed = scared ? 0f : courtPace; }
            else if (route != null && !scared) { route.Sample(OuchGame.Clock, out p, out q, out speed); }
            else if (track != null && !(scared && !flee)) { bool ok = track.Sample(OuchGame.Clock, out p, out q); Vector3 step = p - last; speed = ok && Time.deltaTime > 0f ? M.Ease(speed, M.Flat(step).magnitude / Time.deltaTime, 5f, Time.deltaTime) : 0f; if (M.Flat(step).sqrMagnitude > 1e-6f && speed > 0.15f) q = Quaternion.LookRotation(M.Flat(step)); }
            else { p = track != null || route != null ? last : home; q = homeRot; speed = 0f; }
            last = p; float far = (p - cam.position).sqrMagnitude; if (far > 16900f) return; phase += speed * Time.deltaTime * 3.1f; if (t < nextPose) return; nextPose = t + (far > 3600f ? 0.12f : far > 1200f ? 0.045f : 0f);
            if (scared && !flee && mode != "swim" && bike == null) { Poses.Cower(pose, t, seed); q = Quaternion.LookRotation(M.Flat(fleeFrom - p).sqrMagnitude > 0.1f ? M.Flat(fleeFrom - p) : Vector3.forward); }
            else if (courtAct != null) Poses.Court(pose, courtAct, t, phase, speed);
            else switch (mode) { case "walk": if (speed > 0.25f) Poses.Walk(pose, phase, Mathf.InverseLerp(2f, 4.2f, speed), actor.Model.Id == "viper-vale"); else Poses.Idle(pose, t + seed, false); break; case "sit": Poses.Sit(pose, t, seed); break; case "lie": Poses.Lie(pose, t, seed); break; case "chat": Poses.Chat(pose, t, seed); break; case "phone": Poses.Phone(pose, t, seed); break; case "cheer": Poses.Cheer(pose, t, seed); break; case "swim": Poses.Swim(pose, t, seed); break; case "cycle": Poses.Cycle(pose, phase * 1.6f); break; default: Poses.Idle(pose, t + seed, actor.Model.Id == "viper-vale"); break; }
            transform.position = p; yaw = Mathf.LerpAngle(yaw, q.eulerAngles.y, 0.25f); Quaternion face = Quaternion.Euler(0f, yaw, 0f); Vector3 hip = p; if (mode == "walk" || mode == "idle" || mode == "chat" || mode == "phone" || mode == "cheer") hip.y = p.y - 0.9f + hipY; actor.SetPose(hip, face, pose); if (mode != "sit" && mode != "lie" && mode != "swim" && mode != "cycle") { float ground = p.y - 0.9f; float lift = ground - actor.SoleY(); hip.y += lift; actor.SetPose(hip, face, pose); }
            cap.height = mode == "sit" || mode == "lie" || mode == "swim" ? 1.1f : actor.Model.Height; cap.radius = 0.24f; cap.center = new Vector3(0f, mode == "sit" ? 0.15f : mode == "swim" ? 0.25f : mode == "cycle" ? 0.4f : cap.height * 0.5f - 0.9f, 0f);
        }
        static Quaternion Facing(Vector3 v, Quaternion other) { v = M.Flat(v); return v.sqrMagnitude > 0.04f ? Quaternion.LookRotation(v) : other; }

        public void Scare(Vector3 from, float seconds, bool blast) { if (Down) return; fleeFrom = from; if (OuchGame.Clock > scaredUntil && blast && Random.value < 0.25f) Sound.Voice("surprise", null, transform.position, 0.7f, 0.25f); scaredUntil = OuchGame.Clock + seconds * Random.Range(0.7f, 1.2f); flee = mode == "walk" && Random.value < 0.6f; }

        /// <summary>Goes limp and flies with the hit.</summary>
        public void KnockDown(Vector3 v, HeroRun run)
        {
            if (Down) { return; } Down = true; downAt = OuchGame.Clock; cap.enabled = false; Vector3 kick = Vector3.ClampMagnitude(v * 0.72f, 15f); kick.y = Mathf.Max(kick.y, Mathf.Min(5f, v.magnitude * 0.22f)); actor.GoLimp(kick, Vector3.Cross(Vector3.up, M.Flat(kick)).normalized * 4f + Random.insideUnitSphere * 2f, 3f); floor.Reset(); Sound.Voice(Random.value < 0.6f ? "yell" : "surprise", null, transform.position, 0.8f, 0.15f);
            fallen.Remove(this); fallen.Add(this); int max = OuchGame.LowPower ? 7 : 14; if (fallen.Count > max) { fallen[0].actor.Freeze(); fallen.RemoveAt(0); }
        }
        void OnPartHit(BodyPart part, Collision c) { if (!Down || c.contactCount == 0) return; float s = c.relativeVelocity.magnitude; if (s < 4f) return; var pr = Prop.Of(c.collider); if (pr != null && pr.LastBump < OuchGame.Clock - 0.5f) { pr.LastBump = OuchGame.Clock; Sound.Hit(pr.Stuff, s / 9f, part.transform.position); if (pr.Damage(s / 9f)) { pr.Break(c.relativeVelocity * -0.5f, 1f); Sound.Break(pr.Stuff, 1f, pr.transform.position); if (OuchGame.I.Run != null && OuchGame.I.Phase == Phase.Live) { int d = OuchGame.I.Run.Score.Destroy(pr.D.id); OuchGame.I.Run.Add(d); } } } else Sound.Thump(s > 9f ? 2 : 1, part.transform.position); }
        static readonly Collider[] bump = new Collider[8]; int beat;
        /// <summary>Walkers step past loose things, but a crate that comes flying takes them along.</summary>
        void Dodge()
        {
            var g = OuchGame.I; if ((++beat + (int)(seed * 10f)) % 5 != 0 || g == null || g.Phase != Phase.Live || g.Run == null || (transform.position - g.Hero.Centre).sqrMagnitude > 2500f) return; Vector3 c = transform.position + cap.center, u = Vector3.up * Mathf.Max(0f, cap.height * 0.5f - 0.34f);
            int n = Physics.OverlapCapsuleNonAlloc(c - u, c + u, 0.34f, bump, (1 << Layers.Props) | (1 << Layers.Small) | (1 << Layers.Debris), QueryTriggerInteraction.Ignore); for (int i = 0; i < n; i++) { var rb = bump[i].attachedRigidbody; if (rb == null || rb.isKinematic || rb.mass < 1.5f) continue; Vector3 v = rb.Vel(); if (v.sqrMagnitude < 14f) continue; KnockDown(v * Mathf.Clamp(rb.mass / 20f, 0.4f, 1f), g.Run); g.Run.Hit(this); return; }
        }
        void FixedUpdate() { if (!Down) { Dodge(); return; } if (actor.Bodies == null || actor.Bodies[0].isKinematic) return; actor.Remember(); float age = OuchGame.Clock - downAt; world.Zones.Swim(actor, Time.fixedDeltaTime, Vector3.zero, null); if (age < 14f && age > 1f) floor.Step(actor, Time.fixedDeltaTime, 0.55f, actor.Centre.y < 1.4f, Groan); }
        void Groan(string k) { if (k == "groan" || k == "collapse") Sound.Voice("pain", null, actor.Centre, 0.35f, 1.6f); }

        public void ResetNpc()
        {
            LastHit = -99f; scaredUntil = 0f; flee = false; fallen.Remove(this); if (Down) { Down = false; actor.GoStiff(); } cap.enabled = true; last = track != null ? home : home; yaw = homeRot.eulerAngles.y; transform.position = home; nextPose = 0f; speed = 0f;
        }
        void OnDestroy() { if (cap != null) lookup.Remove(cap); fallen.Remove(this); if (bike != null) riders.Remove(bike); }
    }

    /// <summary>There and back along a line, waiting at the kerb and at shop windows.</summary>
    public sealed class Route
    {
        readonly Vector3 a, b; readonly float pace, length, offset, total; readonly List<Vector3> legs = new List<Vector3>(); // seconds, from, to (0..1)
        public Route(NpcData d, float seed)
        {
            a = new Vector3(d.walk[0], d.walk[1], d.walk[2]); b = new Vector3(d.walk[3], d.walk[4], d.walk[5]); length = Mathf.Max(0.5f, (b - a).magnitude); pace = Mathf.Max(0.3f, d.pace); int n = d.stopT != null ? d.stopT.Length : 0; float at = 0f;
            for (int i = 0; i < n; i++) { Leg(at, d.stopT[i]); legs.Add(new Vector3(d.stopW[i], d.stopT[i], d.stopT[i])); at = d.stopT[i]; } Leg(at, 1f); legs.Add(new Vector3(1.6f, 1f, 1f)); at = 1f;
            for (int i = n - 1; i >= 0; i--) { Leg(at, d.stopT[i]); legs.Add(new Vector3(d.stopW[i], d.stopT[i], d.stopT[i])); at = d.stopT[i]; } Leg(at, 0f); legs.Add(new Vector3(1.2f, 0f, 0f)); foreach (var l in legs) total += l.x; offset = seed;
        }
        void Leg(float from, float to) { if (Mathf.Abs(to - from) > 0.001f) legs.Add(new Vector3(Mathf.Abs(to - from) * length / pace, from, to)); }
        public void Sample(float clock, out Vector3 p, out Quaternion q, out float speed)
        {
            float t = Mathf.Repeat(clock + offset, total); int i = 0; while (i < legs.Count - 1 && t > legs[i].x) { t -= legs[i].x; i++; } var l = legs[i]; float k = Mathf.Lerp(l.y, l.z, l.x > 0f ? t / l.x : 1f); p = Vector3.Lerp(a, b, k); bool moving = l.y != l.z; speed = moving ? pace : 0f; float dir = l.z - l.y; for (int j = i; !moving && j >= 0; j--) if (legs[j].y != legs[j].z) { dir = legs[j].z - legs[j].y; break; } q = Quaternion.LookRotation(M.Flat(b - a) * (dir < 0f ? -1f : 1f));
        }
    }
}

// The big set pieces: the hotel's lift to the roof, seats on the rides, the powder keg on the
// park train, the firework rack, game booths, shopfronts and the street ball court.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class SetPieces : MonoBehaviour
    {
        LevelWorld world; Court court; static float Now { get { return OuchGame.Clock; } }

        public void Init(LevelWorld w)
        {
            world = w; foreach (var p in w.Props) if (p.D.kind == "pickup") beds.Add(p); foreach (var m in w.Movers) Seat.Find(m, seats);
            if (w.Id == "downtown") { var five = new List<Npc>(); foreach (var n in w.Npcs) if (n.D.act == "basketball") five.Add(n); if (five.Count >= 3) court = new Court(transform, five); }
        }
        public void ResetAll()
        {
            lift = 0; liftCool = 0f; bedUsed.Clear(); aboard = null; away = rideTime = 0f; kegBlown = false; showLeft = 0f; shells.Clear(); boothDown.Clear(); shopDown.Clear(); fires.Clear(); if (court != null) court.Reset();
        }

        /// <summary>Every physics step of a live throw.</summary>
        public void Step(HeroRun run, Actor a, float dt)
        {
            if (world.Id == "downtown") Hotel(run, a, dt); if (lift > 0) return; Vector3 p = a.Centre; float speed = a.Velocity.magnitude; Beds(run, p); Ride(run, a, p, dt);
            if (world.Id == "themepark" && speed >= 9f) Booths(run, p, Mathf.Min(2f, speed / 14f));
        }
        /// <summary>The seat the flyer sits in, for the camera: it looks past the ride's own walls.</summary>
        public Mover Riding { get { return aboard != null && rideTime > 0.15f ? aboard.m : null; } }
        /// <summary>A few moments get their own camera: the lift is followed up the front of the hotel, the park train is seen
        /// from the side and the firework show from outside the park. A rate of zero is a cut.</summary>
        public bool View(Vector3 hero, float speed, bool done, out Vector3 pos, out Vector3 look, out float fov, out float rate)
        {
            pos = look = Vector3.zero; fov = 60f; rate = 4f;
            if (lift > 0) { float up = lift < 3 ? 0f : M.Smooth(0f, 1f, liftT / rise); pos = new Vector3(-9.2f, Mathf.Lerp(2.6f, 30.6f, up), 73.4f); look = lift < 3 ? hero : new Vector3(-19.6f, Mathf.Lerp(1.6f, 28.6f, up), 77f); rate = lift < 3 ? 6f : 14f; return true; }
            if (showLeft > 0f && showLeft < 29.2f && (done || showLeft > 21.5f && speed < 4f)) { float t = 30f - showLeft; pos = new Vector3(98f + t * 0.35f, 11f + t * 0.16f, 178f); look = new Vector3(74f, 33f, 139f); fov = 70f; rate = 0f; return true; }
            bool wheel = aboard != null && aboard.kind == "ferris"; if (rideTime > 0.15f && aboard != null && (wheel || aboard.kind == "train"))
            {
                Vector3 dir = wheel ? Vector3.forward : M.Flat(aboard.m.Velocity); if (dir.sqrMagnitude < 0.2f) return false; dir.Normalize(); Vector3 side = new Vector3(dir.z, 0f, -dir.x); if (seatSide == 0f) { RaycastHit h; seatSide = Physics.SphereCast(hero + Vector3.up * 1.2f + side * 1.8f, 0.3f, side, out h, 4f, Layers.CameraMask, QueryTriggerInteraction.Ignore) ? -1f : 1f; }
                pos = hero + side * (seatSide * (wheel ? 6.2f : 4.6f)) - dir * (wheel ? 2f : 1.2f) + Vector3.up * (wheel ? 0.7f : 1.7f); look = hero + dir * (wheel ? 0f : 1.6f) + Vector3.up * 0.2f; fov = 58f; rate = 5f; return true;
            }
            return false;
        }
        /// <summary>Something blew up here.</summary>
        public void Blast(HeroRun run, Vector3 at, float size) { if (world.Id == "themepark") Booths(run, at, size); if (world.Id == "downtown") Shops(run, at); }
        void FixedUpdate() { if (court != null && OuchGame.I != null) court.Step(Time.fixedDeltaTime); }
        void Update() { if (OuchGame.I == null) return; Show(Time.deltaTime); Burning(Time.deltaTime); }

        // ------------------------------------------------------------------ the Grand Hotel
        // The red carpet checks you in and the vent on the roof throws you back out at the square;
        // the service door on the roof drops you down the chute and out through the lobby.
        static readonly Vector3 lobby = new Vector3(-19.4f, 1.05f, 77f), lobbyHalf = new Vector3(2.8f, 2.2f, 2.5f), porch = new Vector3(-20.2f, 1.05f, 77f), roofDoor = new Vector3(-24.9f, 27.75f, 78.96f), roofHalf = new Vector3(0.95f, 1.2f, 0.6f), roofVent = new Vector3(-19.6f, 28.35f, 77f);
        const float rise = 0.95f; int lift; float liftT, liftCool, chuteCool; Vector3 liftFrom;
        static bool In(Vector3 p, Vector3 c, Vector3 h) { return Mathf.Abs(p.x - c.x) < h.x && Mathf.Abs(p.y - c.y) < h.y && Mathf.Abs(p.z - c.z) < h.z; }
        void Hotel(HeroRun run, Actor a, float dt)
        {
            Vector3 p = a.Centre; Color gold = M.Hex(0xe0c47d);
            if (lift == 0)
            {
                if (In(p, roofDoor, roofHalf) && Now > chuteCool)
                {
                    chuteCool = Now + 1.2f; liftCool = Now + 0.8f; run.LetGo(false); Fx.Dust(roofDoor, new Color(0.84f, 0.89f, 0.91f), 9, 0.6f, 1.9f); a.Teleport(porch, true); a.Push(new Vector3(1f, 0.42f, 0f).normalized * 16f); a.Spin(Actor.Torso, Vector3.forward * -8f); a.ResetJiggle(); run.G.Rig.Launched(); run.G.Rig.Shake(0.35f); Sound.Any("air/air_whoosh_", 6, porch, 1f); Fx.Dust(porch + Vector3.right * 0.4f, new Color(0.85f, 0.8f, 0.71f), 13, 0.9f, 3.2f); run.Beat("hotel", 1500, "ROOF CHUTE!", porch, gold); Progress.Count("hotel", 1); return;
                }
                if (Now < liftCool || !In(p, lobby, lobbyHalf) || a.Velocity.magnitude > 9f) return;
                lift = 1; liftT = 0f; liftFrom = p; run.LetGo(false); Sound.Any("air/air_whoosh_", 6, p, 0.8f); Fx.Dust(p, new Color(0.85f, 0.8f, 0.71f), 10, 0.7f, 2.4f); run.G.Hud.Pop("CHECK IN!", lobby + Vector3.up, gold, 1.1f);
            }
            liftT += dt; run.Active(); Vector3 mat = new Vector3(-18.95f, 1.05f, 77f), dark = new Vector3(-21.4f, 1.05f, 77f);
            if (lift == 1) { float k = M.Smooth(0f, 1f, liftT / 0.34f); a.Teleport(Vector3.Lerp(liftFrom, mat, k), true); if (liftT >= 0.34f) { lift = 2; liftT = 0f; } return; }
            if (lift == 2) { a.Teleport(Vector3.Lerp(mat, dark, Mathf.Clamp01(liftT / 0.46f)), true); if (liftT >= 0.46f) { lift = 3; liftT = 0f; a.Vanish(true); Sound.Any("impacts/impactMetal_heavy_", 3, dark, 0.8f, 0.7f, 0.02f, "000", 0); run.G.Rig.Shake(0.15f); Fx.Dust(roofVent, new Color(0.84f, 0.89f, 0.91f), 12, 0.7f, 3.2f); } return; }
            a.Teleport(Vector3.Lerp(dark, roofVent, M.Smooth(0f, rise, liftT)), true); if (liftT < rise) return;
            lift = 0; liftCool = Now + 3f; a.Vanish(false); a.Teleport(roofVent, true); a.Push(new Vector3(1f, 0.55f, 0f).normalized * 17f); a.Spin(Actor.Torso, Vector3.forward * -9f); a.ResetJiggle(); run.G.Rig.Launched(); run.G.Rig.Kick(1f); run.G.Rig.Shake(0.5f);
            Sound.Any("sling/sl_thump_", 2, roofVent, 1f); Sound.Any("air/air_whoosh_", 6, roofVent, 1f); Sound.Voice("scream", run.G.Flyer, roofVent, 1f, 0f); Fx.Dust(roofVent, new Color(0.85f, 0.8f, 0.71f), 18, 1f, 4.4f); run.Beat("hotel", 2500, "ROOFTOP EXPRESS!", roofVent, gold); Progress.Count("hotel", 1);
        }
        /// <summary>The run ended inside the building: put the flyer back in sight.</summary>
        public void Release(Actor a) { if (lift > 0) { lift = 0; a.Vanish(false); a.Teleport(porch + Vector3.right * 1.5f, true); } }

        // ------------------------------------------------------------------ the open bed of a pickup is a bonus seat
        readonly List<Prop> beds = new List<Prop>(); readonly HashSet<Prop> bedUsed = new HashSet<Prop>();
        void Beds(HeroRun run, Vector3 p)
        {
            foreach (var b in beds) { if (bedUsed.Contains(b)) continue; Vector3 q = b.transform.InverseTransformPoint(p); if (Mathf.Abs(q.x) > 0.74f || q.z < -1.95f || q.z > -0.1f || q.y < 0.2f || q.y > 1.4f) continue; bedUsed.Add(b); int pts = run.Score.Sheet.truckBed; run.Add(pts); run.Active(); run.G.Hud.Pop("TRUCK BED! +" + M.Num(pts), b.transform.position + Vector3.up * 1.6f, M.Hex(0xffd75e), 1.2f); Sound.Any("breaks/crash_metal_", 6, p, 0.6f, 1.2f); }
        }

        // ------------------------------------------------------------------ seats on the rides
        sealed class Seat
        {
            public Mover m; public string kind, label; public int points; public Vector3 lo, hi;
            /// <summary>Anything on rails that is built like a tub has a seat in it.</summary>
            public static void Find(Mover m, List<Seat> into)
            {
                var c = m.D.cols; int n = c != null ? c.Length : 0; string way = m.D.path ?? "", name = m.D.name ?? ""; bool bare = name.StartsWith("body"); Seat s = null;
                if (bare && n == 13) s = new Seat { kind = "teacup", label = "TEACUP!", points = 4000 }; else if (bare && n == 6) s = new Seat { kind = "ferris", label = "GONDOLA!", points = 5500 }; else if (way == "themepark/Group" && n == 9) s = new Seat { kind = "coaster", label = "BIG COASTER!", points = 6000 }; else if (way == "themepark/Group" && n == 5) s = new Seat { kind = "train", label = "PARK EXPRESS!", points = 4500 }; if (s == null) return;
                s.lo = Vector3.one * 99f; s.hi = Vector3.one * -99f; foreach (var b in c) { Vector3 p = M.V3(b.p), h = M.V3(b.s) * 0.5f; s.lo = Vector3.Min(s.lo, p - h); s.hi = Vector3.Max(s.hi, p + h); } s.m = m; into.Add(s);
            }
            public bool Holds(Vector3 p, float more)
            {
                Vector3 q = m.transform.InverseTransformPoint(p); if (q.y < lo.y - 0.1f || q.y > hi.y + 0.75f + more) return false; float hx = (hi.x - lo.x) * 0.5f, hz = (hi.z - lo.z) * 0.5f; q.x -= (lo.x + hi.x) * 0.5f; q.z -= (lo.z + hi.z) * 0.5f; if (kind == "teacup") return q.x * q.x + q.z * q.z < (1.5f + more) * (1.5f + more); return Mathf.Abs(q.x) < hx * 0.92f + more && Mathf.Abs(q.z) < hz * 0.92f + more;
            }
        }
        readonly List<Seat> seats = new List<Seat>(); Seat aboard; float away, rideTime, seatSide; bool kegBlown;
        void Ride(HeroRun run, Actor a, Vector3 p, float dt)
        {
            if (seats.Count == 0) return; Seat now = null; if (aboard != null && aboard.Holds(p, 0.25f)) now = aboard; else foreach (var s in seats) if (!s.m.Wrecked && s.Holds(p, 0f)) { now = s; break; }
            if (now == null) { if (aboard != null && (away += dt) > 0.6f) aboard = null; return; } away = 0f;
            if (aboard == null || aboard.kind != now.kind) { rideTime = seatSide = 0f; run.Beat("ride", now.points, now.label, p, M.Hex(0xffd75e)); Progress.Count("ride", 1); Sound.Any("impacts/impactMetal_heavy_", 3, p, 0.6f, 1.2f, 0.04f, "000", 0); if (now.kind == "train" && !kegBlown) run.G.Hud.Notice("OUCH THE KEG TO BAIL OUT", M.Hex(0xffd75e)); }
            aboard = now; rideTime += dt; if (rideTime < 12f) run.Active();
            // a gentle hand on the shoulder keeps the rider in through ordinary bends; drops and loops may still throw them out
            if (now.kind != "coaster" && now.kind != "train") return; Vector3 rel = now.m.Velocity - a.Velocity; if (now.m.Velocity.sqrMagnitude > 0.6f && now.m.transform.up.y > 0.4f && rel.sqrMagnitude < 64f) a.Push(Vector3.ClampMagnitude(rel, 20f * dt) * 0.9f);
        }
        /// <summary>OUCH on the park train sets off the powder keg.</summary>
        public bool Bail(HeroRun run, Actor a)
        {
            if (aboard == null || aboard.kind != "train" || kegBlown) return false; kegBlown = true; Vector3 at = aboard.m.transform.position + Vector3.up * 1.1f; Fx.Explosion(at, 1.2f, M.Hex(0xfff0c0), M.Hex(0xffb03a), new[] { M.Hex(0x3a2413), M.Hex(0x14161a), M.Hex(0x5a3315) }); Sound.Explosion(at, 1.1f); Vector3 side = Vector3.Cross(Vector3.up, M.Flat(aboard.m.Velocity).normalized); if (side.x * -a.Centre.x < 0f) side = -side; a.Push(Vector3.up * 12.5f + side * 5.5f); run.Beat("ride", 9000, "TRAIN ESCAPE!", at, M.Hex(0xffb02e)); run.G.Hud.Banner("TRAIN ESCAPE!", M.Hex(0xffb02e)); run.G.Rig.Shake(0.9f); Progress.Count("trainEscape", 1); aboard = null; away = 0f; return true;
        }

        // ------------------------------------------------------------------ the firework rack behind the castle
        struct Shell { public Vector3 from, to, at; public float t, rise, size; public Color a, b; public int kind; }
        static readonly Color[] party = { new Color(1f, 0.66f, 0.04f), new Color(0.98f, 0.08f, 0.1f), new Color(0.1f, 0.32f, 1f), new Color(0.08f, 0.94f, 0.3f), new Color(1f, 0.08f, 0.66f), new Color(0.06f, 0.9f, 1f), new Color(0.78f, 0.12f, 1f), new Color(1f, 0.95f, 0.78f), new Color(1f, 0.42f, 0.04f), new Color(0.55f, 1f, 0.1f), new Color(1f, 0.3f, 0.55f) };
        readonly List<Shell> shells = new List<Shell>(); float showLeft, nextShell; Vector3 rack; bool finale;
        public void Fireworks(Vector3 at, HeroRun run)
        {
            if (showLeft > 0f) return; showLeft = 30f; nextShell = 0.4f; finale = false; rack = new Vector3(at.x, 1.2f, at.z); run.Add(12000); run.Active(); run.G.Hud.Banner("FIREWORK SHOW!", M.Hex(0xffd23f)); run.G.Hud.Pop("+12,000", at + Vector3.up, M.Hex(0xffd23f), 1.3f); run.G.Rig.Shake(0.4f); Progress.Count("fireworks", 1); for (int i = 0; i < 3; i++) Send();
        }
        void Send()
        {
            float a = Random.value * 6.283f, r = Random.Range(6f, 30f); shells.Add(new Shell { from = rack + new Vector3(Random.Range(-1.6f, 1.6f), 0f, Random.Range(-1.6f, 1.6f)), to = rack + new Vector3(Mathf.Cos(a) * r, Random.Range(38f, 62f), Mathf.Sin(a) * r), rise = Random.Range(1f, 1.5f), size = Random.Range(0.9f, 1.6f), a = party[Random.Range(0, party.Length)], b = Random.value < 0.35f ? new Color(1f, 0.97f, 0.9f) : party[Random.Range(0, party.Length)], kind = Random.Range(0, 7) }); Sound.Any("air/air_whoosh_", 6, rack + Vector3.up * 8f, 0.7f, 1.7f, 0.1f);
        }
        void Show(float dt)
        {
            if (showLeft > 0f) { showLeft -= dt; nextShell -= dt; bool last = showLeft < 8f; if (nextShell <= 0f && showLeft > 0.15f) { for (int i = last ? Random.Range(2, 4) : 1; i > 0; i--) Send(); nextShell = Random.Range(0.38f, 0.66f); } if (!finale && showLeft < 1.6f) { finale = true; for (int i = 0; i < 6; i++) Send(); } }
            for (int i = shells.Count - 1; i >= 0; i--)
            {
                var s = shells[i]; s.t += dt; float k = Mathf.Clamp01(s.t / s.rise), up = 1f - (1f - k) * (1f - k); Vector3 was = s.at == Vector3.zero ? s.from : s.at; s.at = new Vector3(Mathf.Lerp(s.from.x, s.to.x, k), Mathf.Lerp(s.from.y, s.to.y, up), Mathf.Lerp(s.from.z, s.to.z, k)); if (k < 1f) { Fx.Star(s.at, (s.at - was) / Mathf.Max(0.001f, dt) * 0.12f, 0.6f, 0.45f, new Color(1f, 0.8f, 0.35f)); shells[i] = s; continue; }
                shells.RemoveAt(i); Burst(s);
            }
        }
        // 0 1 peony, 2 double, 3 ring, 4 willow, 5 crackle, 6 palm
        static void Burst(Shell s)
        {
            bool willow = s.kind == 4, palm = s.kind == 6; int n = Mathf.RoundToInt((willow ? 120 : palm ? 80 : s.kind == 2 ? 170 : 140) * s.size * (OuchGame.LowPower ? 0.5f : 1f)); float speed = (willow ? 13f : palm ? 14f : s.kind == 3 ? 19f : 23f) * s.size; Quaternion lean = Random.rotation;
            for (int i = 0; i < n; i++)
            {
                Vector3 d; if (s.kind == 3) { float a = i * 6.283f / n; d = lean * new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a)); } else d = Random.onUnitSphere; bool two = s.kind == 2 ? i % 2 == 1 : i % 3 == 0; float v = speed * (s.kind == 2 && two ? 0.55f : 1f) * Random.Range(0.8f, 1.1f), life = willow ? Random.Range(2.8f, 4f) : palm ? Random.Range(2.2f, 3f) : s.kind == 5 ? Random.Range(1.2f, 1.9f) : Random.Range(1.5f, 2.3f);
                Fx.Star(s.at, d * v, (palm ? 1.5f : s.kind == 5 ? 0.8f : 1.15f) * s.size, life, s.kind == 5 ? new Color(1f, 0.97f, 0.9f) : two ? s.b : s.a);
            }
            Fx.Mote(s.at, Vector3.zero, 26f * s.size, 0.35f, Color.Lerp(s.a, Color.white, 0.35f)); Sound.Any("fx/fx_blast_", 4, s.at, 0.8f, 1.25f - s.size * 0.25f, 0.05f); if (OuchGame.I != null) OuchGame.I.Rig.Shake(0.05f * s.size);
        }

        // ------------------------------------------------------------------ the midway's game booths
        static readonly string[] booths = { "BALLOON POP", "CAN KNOCK", "DUCK POND", "RING TOSS", "BOTTLE BASH", "POP A PRIZE", "TIN CAN ALLEY", "QUACK ATTACK", "BELL RINGER", "DUNK TANK", "BOWLING PINS", "BALLOON DARTS" }; readonly HashSet<int> boothDown = new HashSet<int>();
        void Booths(HeroRun run, Vector3 p, float push)
        {
            if (p.y < -2f || p.y > 7f || Mathf.Abs(p.x - 10f) > 8f) return; float reach = 3.4f + 2f * push;
            for (int i = 0; i < booths.Length; i++)
            {
                Vector3 b = new Vector3(10f, 1.8f, 96f + i * 4.6f); if (boothDown.Contains(i) || M.Flat(p - b).sqrMagnitude > reach * reach) continue; boothDown.Add(i); bool pop = booths[i].Contains("POP") || booths[i].Contains("BALLOON"); Fx.Burst(b, 14, pop ? new Vector3(0.16f, 0.16f, 0.05f) : new Vector3(0.14f, 0.2f, 0.14f), pop ? M.Hex(0xe0457e) : M.Hex(0xe9eef4), 4.6f, 4.2f, 5f); if (pop) Fx.Confetti(b, 24); run.Beat("game", 1600, booths[i] + "!", b, M.Hex(0x7df0c6)); Progress.Count("booth", 1); if (pop) Sound.Break(Stuff.Glass, 0.9f, b); else Sound.Break(Stuff.Wood, 1f, b);
            }
        }

        // ------------------------------------------------------------------ a blast on the pavement wrecks the shop behind it
        static readonly Vector3[] shops = { new Vector3(14.6f, 0f, 7.5f), new Vector3(-14.6f, 0f, 1f), new Vector3(-14.6f, 0f, 17f), new Vector3(14.6f, 0f, -8f), new Vector3(14.6f, 0f, 27f), new Vector3(-14.6f, 0f, 33.5f), new Vector3(14.6f, 0f, 45.5f) }; readonly HashSet<int> shopDown = new HashSet<int>(); struct Fire { public Vector3 p; public float until; } readonly List<Fire> fires = new List<Fire>();
        void Shops(HeroRun run, Vector3 at)
        {
            for (int i = 0; i < shops.Length; i++)
            {
                if (shopDown.Contains(i) || M.Flat(at - shops[i]).sqrMagnitude > 6.16f * 6.16f) continue; shopDown.Add(i); Vector3 street = Vector3.left * Mathf.Sign(shops[i].x), front = shops[i] + street * 2.2f + Vector3.up * 1.4f; string pane = "window" + (i + 1);
                foreach (var p in world.Props) if (p.D.id == pane && !p.Broken) run.Wreck(p, (front - at).normalized * 6f);
                for (int k = 0; k < 3; k++) Fx.Burst(front + new Vector3(0f, Random.Range(-0.4f, 1.4f), Random.Range(-2.2f, 2.2f)), 10, new Vector3(0.46f, 0.22f, 0.3f), M.Hex(k == 1 ? 0x9d8a76 : 0x8a7a68), 6f, 5f, 8f); Fx.Dust(front, new Color(0.55f, 0.5f, 0.45f), 22, 1.6f, 4f, 1.6f); for (int k = -1; k <= 1; k += 2) fires.Add(new Fire { p = front - street * 0.5f + Vector3.forward * (k * 1.4f), until = Now + 14f });
                int pts = run.Score.Sheet.shop; run.Add(pts); run.G.Hud.Banner("SHOP WRECKED  +" + M.Num(pts), M.Hex(0xffb02e)); Sound.Break(Stuff.Wood, 1.6f, front); Sound.Break(Stuff.Stone, 1.4f, front); Progress.Count("shop", 1);
            }
        }
        void Burning(float dt) { for (int i = fires.Count - 1; i >= 0; i--) { var f = fires[i]; if (Now > f.until) { fires.RemoveAt(i); continue; } if (Random.value < dt * 22f) Fx.Flame(f.p + Random.insideUnitSphere * 0.4f, Vector3.up * 1.7f, 0.9f); } }

        // ------------------------------------------------------------------ small ones that answer a hit
        public void Struck(HeroRun run, Actor a, Prop p, float speed, Vector3 at)
        {
            switch (p.Type)
            {
                case "fireworks": if (speed > 1.5f) Fireworks(p.transform.position, run); break;
                case "poolBell": if (speed > 0.6f) { bool hard = speed > 2.2f; Sound.Play("breaks/crash_bell_01", at, hard ? 1f : 0.5f, hard ? 1f : 1.4f); if (hard) { Sound.Play("breaks/crash_bell_02", at, 0.7f, 1.12f); run.Beat("bell", 900, "DING DING!", at, M.Hex(0xffd75e)); } } break;
                case "luggageScale": if (speed > 2.4f && Now > scaleAt) { scaleAt = Now + 1.5f; Sound.Play("breaks/crash_bell_02", at, 1f); Vector3 off = M.Flat(a.Centre - p.transform.position).normalized; a.Push(Vector3.up * Mathf.Min(9f, 4.5f + speed * 0.35f) + off * 3.4f); run.Beat("scale", 1200, "EXCESS BAGGAGE!", at, M.Hex(0xffd75e)); } break;
            }
        }
        float scaleAt;

        // ------------------------------------------------------------------ three on the street court
        /// <summary>One possession at a time: dribble, pass, shoot, react, fetch. It stops when somebody gets flattened.</summary>
        sealed class Court
        {
            static readonly Vector3 hoop = new Vector3(-12f, 2.48f, 88.36f), wing = new Vector3(-12.4f, 0f, 81.9f), top = new Vector3(-10f, 0f, 84.7f), lane = new Vector3(-13.6f, 0f, 84.1f), shot = new Vector3(-11.6f, 0f, 86.4f), rebound = new Vector3(-12.9f, 0f, 85.2f);
            readonly List<Npc> who; readonly Rigidbody ball; readonly float floorY; int phase, carrier, receiver, defender, shooter, retriever, cycle; float t, clock; bool made, over; Vector3 from, to, spot;
            readonly Vector3[] pos = new Vector3[3]; readonly float[] pace = new float[3], jump = new float[3], yaw = new float[3]; readonly string[] act = new string[3];
            public Court(Transform root, List<Npc> players)
            {
                who = players; floorY = players[0].Feet; var go = new GameObject("Basketball") { layer = Layers.Debris }; go.transform.SetParent(root, false); go.transform.localScale = Vector3.one * 0.25f; go.AddComponent<MeshFilter>().sharedMesh = Assets.Ball; var m = new Material(Assets.Shader("World")); m.SetFloat("_Dynamic", 1f); m.SetColor("_Tint", M.Hex(0xc46a2d)); go.AddComponent<MeshRenderer>().sharedMaterial = m; var c = go.AddComponent<SphereCollider>(); c.radius = 0.5f; Compat.Surface(c, 0.6f, 0.8f); ball = go.AddComponent<Rigidbody>(); ball.mass = 0.6f; ball.isKinematic = true; ball.interpolation = RigidbodyInterpolation.Interpolate; Reset();
            }
            public void Reset()
            {
                phase = 0; t = 0f; carrier = 0; receiver = 1; defender = 2; shooter = 1; retriever = 2; cycle = 0; made = true; if (over) { ball.SetVel(Vector3.zero); ball.isKinematic = true; } over = false; Vector3[] at = { wing, top, lane }; for (int i = 0; i < 3; i++) { pos[i] = at[i] + Vector3.up * floorY; pace[i] = jump[i] = 0f; yaw[i] = 0f; act[i] = "ready"; who[i].OnCourt(pos[i], 0f, 0f, 0f, "ready"); }
            }
            Vector3 Hand(int i) { Quaternion q = Quaternion.Euler(0f, yaw[i], 0f); return pos[i] + q * new Vector3(0.2f, 1.1f + jump[i], 0.34f); }
            public void Step(float dt)
            {
                if (over) return; foreach (var n in who) if (n.Down) { over = true; ball.isKinematic = false; ball.SetVel(new Vector3(Random.Range(-1f, 1f), 1.5f, Random.Range(-1f, 1f))); return; } clock += dt; foreach (var n in who) if (n.Scared) return;
                t += dt; Vector3[] go = { wing, wing, wing }; for (int i = 0; i < 3; i++) { jump[i] = 0f; act[i] = "ready"; } Vector3 face = hoop, b;
                if (phase == 0) { go[carrier] = wing; go[receiver] = top; go[defender] = lane; act[carrier] = "dribble"; act[defender] = "defend"; b = Hand(carrier); b.y = floorY + 0.14f + Mathf.Abs(Mathf.Sin(clock * 7.2f)) * 0.78f; if (t >= 1.8f) { phase = 1; t = 0f; from = Hand(carrier); to = Hand(receiver); } }
                else if (phase == 1) { go[carrier] = wing; go[receiver] = top; go[defender] = lane; act[carrier] = "pass"; act[defender] = "defend"; face = pos[receiver]; float u = Mathf.Clamp01(t / 0.7f); b = Vector3.Lerp(from, to, u) + Vector3.up * (Mathf.Sin(u * Mathf.PI) * 0.5f); if (t >= 0.7f) { phase = 2; t = 0f; shooter = carrier = receiver; made = cycle % 3 != 1; } }
                else if (phase == 2)
                {
                    int r = (shooter + 1) % 3, d = (shooter + 2) % 3; go[shooter] = shot; go[r] = rebound; go[d] = top; act[shooter] = t < 0.85f ? "dribble" : "shoot"; act[d] = "defend"; jump[shooter] = t > 0.9f ? Mathf.Sin(Mathf.Clamp01((t - 0.9f) / 0.6f) * Mathf.PI) * 0.26f : 0f; Vector3 rim = made ? hoop : hoop + new Vector3(0.3f, 0.1f, -0.1f);
                    if (t < 0.95f) { b = Hand(shooter); if (t < 0.8f) b.y = floorY + 0.14f + Mathf.Abs(Mathf.Sin(clock * 7.2f)) * 0.7f; else b.y += (t - 0.8f) * 5f; from = b; } else { float u = Mathf.Clamp01((t - 0.95f) / 0.8f); b = Vector3.Lerp(from, rim, u) + Vector3.up * (Mathf.Sin(u * Mathf.PI) * 1.1f); }
                    if (t >= 1.75f) { phase = 3; t = 0f; spot = hoop + (made ? new Vector3(0.4f, 0f, -1.2f) : new Vector3(0.8f, 0f, -1.7f)); spot.y = floorY + 0.13f; from = b; retriever = (pos[r] - spot).sqrMagnitude < (pos[d] - spot).sqrMagnitude ? r : d; }
                }
                else if (phase == 3) { int o = 3 - shooter - retriever; go[shooter] = shot; go[retriever] = rebound; go[o] = top; act[shooter] = made ? "celebrate" : "ready"; float drop = Mathf.Min(1f, t / 0.62f); b = made && t < 0.4f ? new Vector3(hoop.x, Mathf.Lerp(hoop.y, floorY + 0.13f, (t / 0.55f) * (t / 0.55f)), hoop.z) : Vector3.Lerp(from, spot, drop) + Vector3.up * (Mathf.Abs(Mathf.Sin(t * 8f)) * 0.5f * Mathf.Max(0f, 1f - t / 1.3f)); if (t >= 1.3f) { phase = 4; t = 0f; } }
                else { go[retriever] = spot; go[(retriever + 1) % 3] = top; go[(retriever + 2) % 3] = lane; face = spot; b = M.Flat(pos[retriever] - spot).magnitude < 0.62f ? Hand(retriever) : spot; if (t >= 2.5f) { cycle++; carrier = retriever; receiver = (carrier + 1) % 3; defender = (carrier + 2) % 3; phase = 0; t = 0f; } }
                for (int i = 0; i < 3; i++) { Vector3 d = M.Flat(go[i] - pos[i]); float far = d.magnitude; pace[i] = far < 0.02f ? 0f : Mathf.MoveTowards(pace[i], Mathf.Min(1.9f, far * 4.5f), 6f * dt); if (far > 0.02f) pos[i] += d / far * Mathf.Min(far, pace[i] * dt); Vector3 look = M.Flat(face - pos[i]); if (pace[i] > 0.9f) look = d; if (look.sqrMagnitude > 0.05f) yaw[i] = Mathf.LerpAngle(yaw[i], Mathf.Atan2(look.x, look.z) * Mathf.Rad2Deg, 1f - Mathf.Exp(-6f * dt)); who[i].OnCourt(pos[i], yaw[i], pace[i], jump[i], act[i]); }
                ball.MovePosition(b); ball.MoveRotation(Quaternion.Euler(clock * 380f, clock * 90f, 0f));
            }
        }
    }
}

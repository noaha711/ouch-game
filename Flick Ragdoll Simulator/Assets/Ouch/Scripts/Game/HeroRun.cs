// One throw, from the moment the band snaps to the moment the results open.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class HeroRun
    {
        public readonly OuchGame G; public readonly Score Score = new Score(); public readonly Injuries Hurt = new Injuries(); public readonly AirPose Air = new AirPose(); readonly FloorLife floor = new FloorLife();
        public int Ouch { get; private set; } public int Uses { get; private set; }
        public bool Airborne { get; private set; } public bool Wet { get; private set; } public float Gap { get; private set; } public float Grace { get; private set; } public float LiveTime { get; private set; }
        public Vector2 Steer; public bool GrabHeld; public string EndReason { get; private set; } public bool Over { get; private set; } public float RunSpeed { get; private set; }
        public float WorldImpact { get; private set; } public float Spins { get; private set; }
        float idle, lastWorldRefund = -99f, lastReact = -99f, lastSlow = -99f, lastFreeze = -99f, lastMissScan, stuck, waterCool, dragAt, trail, grabLeft, trickTime, rideAt = -99f, slowUntil, freezeUntil, restTime, endAt = -1f, groundTime; int landings, topple, lastPopThousand; bool firstHit, wasWet; readonly List<Boom> chain = new List<Boom>(); readonly Joint[] grip = new Joint[2]; readonly Collider[] near = new Collider[96]; string holding;
        struct Boom { public Prop prop; public float at; public int depth; }
        Actor A { get { return G.Hero; } } Tuning T { get { return OuchGame.Tune; } } Hud Hud { get { return G.Hud; } } static float Now { get { return OuchGame.Clock; } }
        public HeroRun(OuchGame g) { G = g; }

        // ------------------------------------------------------------------ start
        public void Prepare() { Score.Reset(G.World.Id, G.Launcher.Origin); Hurt.Reset(); Air.Reset(); floor.Reset(); hops = 0; hopAt = -9f; hopWait = 0f; Ouch = T.ouchMax; Uses = 0; Over = false; EndReason = null; Steer = Vector2.zero; GrabHeld = false; idle = LiveTime = restTime = stuck = groundTime = 0f; Grace = -1f; endAt = -1f; landings = 0; Spins = 0f; firstHit = wasWet = Wet = Airborne = false; chain.Clear(); LetGo(false); grabLeft = T.grabSeconds; trickTime = 0f; lastWorldRefund = lastReact = lastSlow = lastFreeze = waterCool = dragAt = rideAt = -99f; topple = 0; lastPopThousand = 0; slowUntil = freezeUntil = 0f; OuchGame.SetTime(1f); }

        public void Launch(float power, float yaw, float pitch)
        {
            float scale = G.World.Def.throwScale * (G.Arena != null ? G.Arena.SpeedFactor : 1f); float speed = T.LaunchSpeed(G.Arena != null ? G.Arena.Power(power) : power, scale); Vector3 dir = Tuning.Direction(yaw, pitch), axis = Vector3.Cross(Vector3.up, dir).normalized;
            foreach (int i in Actor.BodyParts) if (A.Bodies != null) A.Bodies[i].SetDamping(G.World.Def.airDrag, T.airSpinDrag);
            A.GoLimp(dir * speed, axis * (T.launchSpin * (0.6f + power)), T.launchJitter); foreach (int i in Actor.BodyParts) A.Bodies[i].SetDamping(G.World.Def.airDrag, T.airSpinDrag);
            RunSpeed = speed; Airborne = true; G.Rig.Launched(); G.Rig.Shake(0.2f + power * 0.35f); Sound.Any("sling/sl_release_", 3, G.Launcher.Origin, 1f); Sound.Any("sling/sl_thump_", 2, G.Launcher.Origin, 0.6f + power * 0.4f); if (power > 0.35f) Sound.Voice("scream", G.Flyer, A.Centre, 0.95f, 0f); else Sound.Voice("surprise", G.Flyer, A.Centre, 0.8f, 0f);
            for (int i = 0; i < 6; i++) Fx.Trail(G.Launcher.Origin + new Vector3(Random.value - 0.5f, -0.7f, Random.value * 0.6f), new Color(0.75f, 0.68f, 0.58f)); Hud.Notice("SEND IT!", M.Hex(0xffd75e));
        }

        // ------------------------------------------------------------------ every physics step
        public void Step(float dt)
        {
            LiveTime += dt; A.Remember(); Vector3 p = A.Centre, v = A.Velocity; float speed = v.magnitude; if (M.Bad(p)) { Rescue("BACK ON THE MAP"); return; }
            RaycastHit h; Gap = Physics.Raycast(p + Vector3.down * 0.02f, Vector3.down, out h, 3.4f, Layers.SolidMask, QueryTriggerInteraction.Ignore) ? h.distance : 99f; Wet = G.World.Zones.Swim(A, dt, Steer.x * G.Rig.Right + Steer.y * G.Rig.Forward, this);
            Hop(dt); Airborne = Gap > 1.9f && !Wet; groundTime = Airborne ? 0f : groundTime + dt; if (Airborne) { Score.AirTime += dt; Spins += A.Bodies[Actor.Pelvis].angularVelocity.magnitude * dt / 6.2832f; } Score.TopSpeed = Mathf.Max(Score.TopSpeed, speed); Score.MaxHeight = Mathf.Max(Score.MaxHeight, p.y);
            if (Airborne && Steer.sqrMagnitude > 0.003f && M.Flat(v).magnitude < T.steerMaxSpeed) A.Push((G.Rig.Right * (Steer.x * T.steerAccel) + Vector3.up * (Steer.y * T.liftAccel) + G.Rig.Forward * (Mathf.Max(0f, Steer.y) * 1.2f)) * dt);
            if (Airborne) { Vector3 cushion = G.World.Cushion(p, v); if (cushion.sqrMagnitude > 0f) A.Push(cushion * dt); } // the soft end of the level
            if (Airborne) Air.Step(A, G.Flyer, dt, Steer, G.Rig.Right, T); else { Air.SetTrick(Trick.None); if (!Wet) floor.Step(A, dt, Hurt.Pain, Gap <= 1.85f, FloorVoice); }
            TrickScore(dt); Grip(dt); G.World.Zones.Rides(this, A, dt); if (!G.World.Zones.Busy) G.World.Pieces.Step(this, A, dt); Add(Score.Distance(p), false); Score.Tick(Now);
            while (chain.Count > 0 && chain[0].at <= Now) { var b = chain[0]; chain.RemoveAt(0); Explode(b.prop, b.depth); }
            if (Now - lastMissScan > 0.06f && speed > 5.5f) { lastMissScan = Now; NearMisses(p); } Topples();
            if (!Airborne && !Wet && speed > 5f) { trail -= dt * speed; if (trail <= 0f) { trail = 1.1f; Fx.Trail(p + Vector3.down * 0.3f, new Color(0.72f, 0.68f, 0.62f)); } } Sound.Slide(!Airborne && !Wet && Gap < 0.9f ? M.Smooth(2f, 13f, speed) : 0f); Sound.Wind(speed, Airborne);
            Idle(dt, speed); if (G.World.Outside(p) || p.y < -6f) Rescue("BACK ON THE MAP"); Stuck(dt, speed);
            if (endAt > 0f && Now >= endAt) Over = true;
        }

        void Idle(float dt, float speed)
        {
            restTime = speed < 0.85f && !Airborne ? restTime + dt : 0f; bool grounded = Gap <= 1.85f && !Wet; if (Ouch <= 0 || grounded || Wet && speed < 1.2f) idle += dt; if (speed > 6f && Airborne) idle = 0f; float limit = Ouch <= 0 && restTime > 1.4f ? Mathf.Min(T.idleSeconds, 3.2f) : T.idleSeconds;
            if (idle >= limit) { if (Grace < 0f) Grace = T.graceSeconds; Grace -= dt; if (Grace <= 0f) { EndReason = Ouch <= 0 ? "OUT OF OUCH" : "OUT COLD"; Over = true; } } else Grace = -1f;
        }
        public void Active() { idle = 0f; Grace = -1f; }
        void FloorVoice(string k) { Vector3 at = A.HeadPos; if (k == "groan") Sound.Voice("pain", G.Flyer, at, 0.55f, 1.2f); else if (k == "strain") Sound.Voice("grunt", G.Flyer, at, 0.6f, 1f); else if (k == "collapse") Sound.Voice("pain", G.Flyer, at, 0.5f, 1f); else Sound.Any("body/body_roll_", 2, at, 0.4f); }
        void Stuck(float dt, float speed) { stuck = speed < 0.45f && Gap > 0.65f && Gap < 90f && !Wet && LiveTime > 1f && !Holding ? stuck + dt : 0f; if (stuck < 2.2f) return; stuck = 0f; A.Teleport(A.Centre + Vector3.up * 1.2f - M.Flat(G.Rig.Forward) * 0.5f, true); A.Push(Vector3.up * 3f - G.Rig.Forward * 2.4f); Hud.Notice("POPPED FREE", M.Hex(0xffd166)); }
        void Rescue(string why) { LetGo(false); Vector3 o = G.Launcher.Origin; A.Teleport(o + Vector3.up * 2.5f + Vector3.forward * 3f, true); A.Push(new Vector3(0f, 1f, 5f)); A.ResetJiggle(); Hud.Notice(why, M.Hex(0xffd166)); }

        public void Add(long pts, bool active = true) { if (pts <= 0) return; Score.Add(pts); if (active) idle = Mathf.Min(idle, 0.5f); int k = (int)(Score.Total / 25000); if (k > lastPopThousand) { lastPopThousand = k; Sound.Ui("ui_confirmation_001", 0.5f, 1f + Mathf.Min(0.6f, k * 0.03f)); } var d = G.World.Def; while (Score.TierHit < d.tierAt.Length && Score.Total >= d.tierAt[Score.TierHit]) { Hud.Banner(d.tiers[Score.TierHit], M.Hex(0xffd75e)); Sound.Ui("ui_confirmation_002", 0.9f); G.Rig.Kick(0.7f); Score.TierHit++; } }
        public void Beat(string kind, int pts, string text, Vector3 at, Color c) { int got = Score.Beat(Now, kind, pts); Add(got); Hud.Pop(text + "  +" + M.Num(got), at + Vector3.up, c, 1.1f); Active(); Recipes(at); if (G.Arena != null) G.Arena.OnBeat(kind, at); }
        void Recipes(Vector3 at) { Score.Recipe r; if (Score.NamedCombo(G.World.Id, out r)) { Add(r.bonus); Hud.Banner(r.name + "  +" + M.Num(r.bonus), M.Hex(0x7df0c6)); Sound.Ui("ui_confirmation_002", 1f, 1.1f); } }

        // ------------------------------------------------------------------ the Ouch lunge
        public bool CanLunge { get { return !Over && Ouch > 0 && (Gap <= 1.85f || Wet); } }
        public bool Lunge(Vector2 swipe)
        {
            if (!CanLunge) return false; if (G.World.Pieces.Bail(this, A)) { Ouch--; Uses++; return true; } Vector2 u = swipe.sqrMagnitude > 0.01f ? swipe.normalized : Vector2.up; Vector3 dir = (G.Rig.Right * u.x + G.Rig.Forward * u.y).normalized; float power = T.lungePower[Mathf.Min(T.ouchMax - Ouch, T.lungePower.Length - 1)] * (Wet ? 0.75f : 1f);
            float climb = Mathf.Max(0f, A.Velocity.y), hop = T.lungeHop * 1.05f * power, room = Mathf.Max(0f, T.bounceCap - climb - hop), bounce = Mathf.Min(room, Mathf.Max(T.bounceFloor, T.bounceStart * Mathf.Pow(T.bounceFalloff, Uses))) * (Wet ? 0.8f : 1f);
            LetGo(true); A.Push(dir * (T.lungeImpulse * power) + Vector3.up * (hop + bounce)); foreach (int i in Actor.BodyParts) A.Spin(i, Vector3.Cross(Vector3.up, dir) * (2.4f * power) + Random.insideUnitSphere * 1.5f); Ouch--; Uses++; Active(); Hud.Pop("-1 OUCH", A.Centre + Vector3.up * 0.7f, M.Hex(0xff8fa3), 0.8f); Sound.Voice("grunt", G.Flyer, A.Centre, 0.9f, 0.1f); Sound.Any("air/air_whoosh_", 6, A.Centre, 0.7f, 1.1f); if (Wet) { Fx.Splash(A.Centre, 0.9f); Sound.Splash(A.Centre, 0.8f); } else Fx.Dust(A.Centre + Vector3.down * 0.3f, new Color(0.7f, 0.66f, 0.6f), 7, 0.5f, 2f); return true;
        }
        void Refund(int n, Vector3 at) { if (n <= 0 || Ouch >= T.ouchMax) return; int was = Ouch; Ouch = Mathf.Min(T.ouchMax, Ouch + n); Hud.Pop("+" + (Ouch - was) + " OUCH", at + Vector3.up * 0.5f, M.Hex(0x7df0c6), 0.85f); Active(); }
        void RefundFrom(Prop p, Vector3 at) { int n = T.refund[Mathf.Min(p.Hits, T.refund.Length - 1)]; p.Hits++; Refund(n, at); }

        // ------------------------------------------------------------------ poses and grabbing
        void TrickScore(float dt)
        {
            if (Air.Holding == Trick.None || !Airborne) { if (trickTime > 0.45f) { int pts = Mathf.RoundToInt(Mathf.Min(trickTime, 4f) * 900f * Score.Multiplier); Add(pts); Hud.Pop("STYLE +" + M.Num(pts), A.Centre + Vector3.up, M.Hex(0xc9a4ff), 1f); } trickTime = 0f; return; } trickTime += dt; Active();
        }
        public bool Holding { get { return grip[0] != null || grip[1] != null; } }
        public float GrabLeft { get { return Mathf.Clamp01(grabLeft / T.grabSeconds); } }
        void Grip(float dt)
        {
            if (!GrabHeld || grabLeft <= 0f) { if (Holding) LetGo(true); if (!GrabHeld) grabLeft = Mathf.Min(T.grabSeconds, grabLeft + dt * 0.7f); return; }
            for (int s = 0; s < 2; s++)
            {
                if (grip[s] != null) continue; int arm = s == 0 ? Actor.ArmLL : Actor.ArmLR; var hand = A.Bones[s == 0 ? Actor.HandL : Actor.HandR]; int n = Physics.OverlapSphereNonAlloc(hand.position, 0.24f, near, Layers.SolidMask | Layers.PeopleMask, QueryTriggerInteraction.Ignore); Collider best = null; float bd = 9f;
                for (int i = 0; i < n; i++) { var c = near[i]; if (c is MeshCollider && !((MeshCollider)c).convex) continue; if (G.World.IsEdge(c)) continue; float d = (c.ClosestPoint(hand.position) - hand.position).sqrMagnitude; if (d < bd) { bd = d; best = c; } }
                if (best == null) continue; var rb = best.attachedRigidbody; var j = A.Bones[arm].gameObject.AddComponent<ConfigurableJoint>(); j.autoConfigureConnectedAnchor = true; j.anchor = A.Bones[arm].InverseTransformPoint(hand.position); if (rb != null) j.connectedBody = rb; j.xMotion = j.yMotion = j.zMotion = ConfigurableJointMotion.Locked; j.breakForce = T.grabForce * 3f; j.enableCollision = true; grip[s] = j;
                var pr = Prop.Of(best); var npc = Npc.Of(best); if (npc != null) npc.KnockDown(A.Velocity * 0.4f, this); string key = pr != null ? pr.D.id : npc != null ? npc.name : "wall"; if (holding != key) { holding = key; if (Score.Once("g" + key)) { int pts = pr != null && pr.IsCar ? 2500 : 600; Add(pts); Hud.Pop("GOT IT! +" + M.Num(pts), hand.position, M.Hex(0x7dd3ff), 1f); } Sound.Any("impacts/impactPunch_medium_", 2, hand.position, 0.6f, 1.2f, 0.1f, "000", 0); }
            }
            if (Holding) { grabLeft -= dt; Active(); }
        }
        public void LetGo(bool fling)
        {
            for (int s = 0; s < 2; s++) { var j = grip[s]; if (j == null) { grip[s] = null; continue; } var rb = j.connectedBody; Object.Destroy(j); grip[s] = null; if (fling && rb != null && !rb.isKinematic && rb.mass < 60f && A != null && A.Limp) { rb.WakeUp(); rb.SetVel(A.Velocity * 0.8f + (G.Rig.Forward * 7f + Vector3.up * 2.4f) * Mathf.Clamp(14f / rb.mass, 0.35f, 1.3f)); } } holding = null;
        }

        // ------------------------------------------------------------------ collisions
        public void OnHit(BodyPart part, Collision c)
        {
            if (G.Phase != Phase.Live || c.contactCount == 0) return; var cp = c.GetContact(0); Vector3 at = cp.point, pv = A.Prev[part.Index]; if (G.Arena != null && G.Arena.Touch(c.collider, pv, at)) { Active(); Sound.Thump(1, at); return; } Prop prop = Prop.Of(c.collider); if (prop != null) { HitProp(prop, part.Index, pv, at, cp.normal); return; }
            Extra extra = Extras.Of(c.collider); if (extra != null) { extra.Struck(this, part.Index, pv, at); Sound.Thump(1, at); Active(); return; } Npc npc = Npc.Of(c.collider); if (npc != null) { HitNpc(npc, part.Index, pv, at); return; } if (c.collider.gameObject.layer == Layers.Debris || G.World.IsEdge(c.collider)) return;
            Vector3 other = c.rigidbody != null ? c.rigidbody.Vel() : Vector3.zero; var mover = c.rigidbody != null ? c.rigidbody.GetComponent<Mover>() : null; if (mover != null) other = mover.Velocity; float closing = -Vector3.Dot(pv - other, cp.normal); if (mover != null && closing > 3f) RideHit(mover, closing, at); Land(part, Mathf.Max(0f, closing), at, cp.normal);
        }
        void RideHit(Mover m, float closing, Vector3 at) { if (Now - rideAt < 1.2f) return; rideAt = Now; Beat("ride", 1500, "RIDE CRASH", at, M.Hex(0xffb02e)); Refund(2, at); if (closing > 17f && m.D.path == "Group") { m.Derail(A.Velocity * 0.12f + Vector3.up * 2f); Hud.Banner("DERAILED!", M.Hex(0xff8a5c)); G.Rig.Shake(0.9f); Sound.Play("breaks/crash_metal_05", at); } }

        void Land(BodyPart part, float closing, Vector3 at, Vector3 n)
        {
            if (closing < 1.6f) return; float strength = Score.Strength(closing, null, part.Index, 0f); int rank = Score.Rank(strength); WorldImpact = closing; if (closing > 3.5f) Sound.Thump(rank, at); if (G.Arena != null) G.Arena.OnWorldHit(at, closing);
            if (closing >= T.worldRefundSpeed && Now - lastWorldRefund > T.worldRefundCooldown) { lastWorldRefund = Now; Refund(1, at); idle = 0f; } if (closing < 6.5f || Now - part.LastLanding < 0.35f) return; part.LastLanding = Now; Score.Slams++;
            Bounce(closing, n, A.Prev[part.Index]); Damage(part.Index, rank); React(part.Index, strength, A.Prev[part.Index]); if (Wet) Fx.Splash(new Vector3(at.x, G.World.Zones.Surface(at), at.z), 0.3f + rank * 0.16f); else Fx.Impact(at + n * 0.05f, rank, new Color(0.62f, 0.58f, 0.52f), false); G.Rig.Shake(0.12f + rank * 0.16f); G.World.Zones.Startle(at, 12f, false);
            if (landings < 6) { int pts = Mathf.RoundToInt(Score.Sheet.landing * strength * 8f * (landings < 3 ? 1f : 0.3f) * Score.Multiplier); landings++; Add(pts); Score.BestSlam = Mathf.Max(Score.BestSlam, pts); if (rank > 0) Hud.Pop("+" + M.Num(pts), at + Vector3.up * 0.4f, Color.white, 0.75f); } if (rank >= 2) Drama(rank, at, closing);
        }

        /// <summary>A crumpling ragdoll eats up nearly all of its own bounce. This gives some of it back, so a hard landing hops and tumbles on; every
        /// further one hops less.</summary>
        void Bounce(float closing, Vector3 n, Vector3 before)
        {
            if (Wet || Holding || closing < 9f || Now - hopAt < 0.45f) return; hopAt = Now; hopWait = 0.05f; float k = Mathf.Pow(0.62f, hops++); Vector3 flat = M.Flat(before); bool wall = n.y < 0.5f; if (wall) flat -= n * Vector3.Dot(flat, n);
            hopUp = n * (Mathf.Min(5.6f, closing * T.landingBounce) * (wall ? 0.7f : 1f) * k); hopOn = flat * (T.landingTumble * k);
        }
        /// <summary>A moment later, when the body has folded up, it takes off again.</summary>
        void Hop(float dt)
        {
            if (hopWait <= 0f || (hopWait -= dt) > 0f || Wet || Holding) return; Vector3 v = A.MeanVelocity, up = hopUp.normalized, on = hopOn.normalized;
            A.Push(up * Mathf.Max(0f, hopUp.magnitude - Vector3.Dot(v, up)) + on * Mathf.Max(0f, hopOn.magnitude - Vector3.Dot(v, on))); if (up.y > 0.5f && hopOn.sqrMagnitude > 0.6f) A.Spin(Actor.Torso, Vector3.Cross(Vector3.up, on) * 3.4f);
        }
        float hopAt = -9f, hopWait; int hops; Vector3 hopUp, hopOn;

        void HitProp(Prop p, int part, Vector3 pv, Vector3 at, Vector3 normal)
        {
            Vector3 rel = pv - p.PrevVel; float speed = rel.magnitude;
            if (p.D.bounce != 0 && pv.y < -2.5f && Now - p.LastBounce > 0.2f) { p.LastBounce = Now; float want = Mathf.Min(17f, -pv.y * 0.74f + 2.2f); Vector3 v = A.Velocity; A.Push(Vector3.up * Mathf.Max(0f, want - v.y)); Beat("trampoline", 700, "BOING!", at, M.Hex(0xff9ac4)); Sound.Any("body/body_bounce_", 2, at, 1f, 0.8f); }
            if (Now - p.LastHit < T.hitCooldown) return; bool bomb = p.Explosive && p.D.armed != 0; if (speed < T.minImpactSpeed && !bomb) { if ((p.Moving || p.PrevVel.sqrMagnitude > 0.12f) && Now - p.LastBump > 0.9f) { p.LastBump = Now; RefundFrom(p, at); } return; }
            p.LastHit = Now; float strength = Score.Strength(speed, p.Type, part, p.Body != null ? p.Body.mass : 40f); var r = Score.Impact(Now, p.D.id, p.Type, speed, strength, p.IsCar); int bonus = Mathf.RoundToInt(Mathf.Max(p.D.bonus, Score.Sheet.minProp) * Score.Sheet.propScale), pts = r.points + bonus; Add(pts); Active();
            Sound.Thump(r.rank, at); Sound.Hit(p.Stuff, strength, at); Damage(part, r.rank); if (r.rank > 0) { Fx.Impact(at, r.rank, Color.Lerp(p.Tint, Color.white, 0.35f), p.Stuff == Stuff.Metal); G.World.Zones.Startle(at, 13f, false); if (Now - lastReact > 0.22f) React(part, strength, pv); }
            p.Shove(rel, strength, at); if (p.IsCar && r.rank >= 1) { p.Dent(at, rel, strength); if (p.D.vehicle != 0) p.Alarm(); if (r.rank >= 2) Sound.Any("breaks/crash_metal_", 6, at, 0.9f); } if (p.Type == "hydrant" && r.rank >= 1) G.World.Zones.Geyser(p, rel);
            Hud.Pop("+" + M.Num(pts), at + Vector3.up * 0.5f, r.mult > 1.4f ? M.Hex(0xffd75e) : Color.white, 0.85f + Mathf.Min(0.5f, r.rank * 0.15f)); if (r.milestone > 0) Hud.Banner("COMBO MILESTONE +" + M.Num(r.milestone), M.Hex(0x7df0c6)); else if (r.notice != null) Hud.Notice(r.notice, r.rank >= 3 ? M.Hex(0xff8a5c) : M.Hex(0xffd75e)); Word(p, speed, at);
            G.World.Pieces.Struck(this, A, p, speed, at); if (bomb || p.Type == "truck" && speed >= 9f) { RefundFrom(p, at); Explode(p, 0); return; } if (p.Damage(strength)) Smash(p, rel, strength, at); RefundFrom(p, at); if (G.Arena != null) G.Arena.OnProp(p, speed); if (p.Type == "bike") Npc.ThrowRider(p, A.Velocity, this); Recipes(at); if (r.rank >= 2) Drama(r.rank, at, speed);
            if (p.Moving && speed < 6f && Now - dragAt > 0.75f) { dragAt = Now; Add(Mathf.RoundToInt(800 * Score.Sheet.beatScale)); }
        }
        void Smash(Prop p, Vector3 vel, float strength, Vector3 at)
        {
            p.Break(vel, strength); Sound.Break(p.Stuff, strength, at); int d = Score.Destroy(p.D.id); Add(d); if (d > 0) Hud.Pop("DESTROYED +" + M.Num(d), at + Vector3.up * 1.1f, M.Hex(0xffb02e), 1f); G.Rig.Shake(0.18f); if (G.Arena != null) G.Arena.OnSmash(p);
            if (p.Stuff == Stuff.Glass) { int g = Score.Glass(); if (g > 0) { Add(g); Hud.Banner("GLASS CASCADE x" + Score.GlassPanes + "  +" + M.Num(g), M.Hex(0x9be7ff)); } } if (p.Type == "billboard") Progress.Count("billboard", 1); if (p.Type == "tree") { int t = Score.Timber(); if (t > 0) { Add(t); Hud.Banner((Score.Trees >= 3 ? "LUMBERJACK x" : "TIMBER x") + Score.Trees + "  +" + M.Num(t), M.Hex(0x8ee06a)); } } Progress.Count("wreck", 1);
        }
        void HitNpc(Npc n, int part, Vector3 pv, Vector3 at)
        {
            float speed = pv.magnitude; if (speed < 1.2f && !n.Down) return; bool fresh = !n.Down; n.KnockDown(pv, this); if (Now - n.LastHit < T.hitCooldown) return; n.LastHit = Now; float strength = Score.Strength(speed, "npc", part, 70f); var r = Score.Impact(Now, n.D.id, "npc", speed, strength, false); int pts = r.points + (fresh ? Score.Sheet.npc : 0); Add(pts); Active(); if (fresh) { Score.Npcs++; Refund(2, at); Progress.Count("npc", 1); if (G.Arena != null) G.Arena.OnNpc(n); }
            Sound.Thump(Mathf.Max(1, r.rank), at); Fx.Impact(at, 1, new Color(0.9f, 0.85f, 0.8f), false); Hud.Pop((fresh ? "BYSTANDER +" : "+") + M.Num(pts), at + Vector3.up * 0.6f, M.Hex(0xff9ab8), 0.95f); if (fresh && speed > 9f) { G.Rig.Shake(0.3f); Hud.Word("OOOF!", at + Vector3.up * 0.8f, M.Hex(0xff6b9a)); } Recipes(at);
        }
        void Damage(int part, int rank) { if (A.Face != null) { A.Face.Hit(rank * 0.8f + (part == Actor.Head ? 0.6f : 0.2f), part == Actor.Head); G.FaceCam.Knock(rank * 0.5f + 0.3f); } if (Hurt.Hit(part, rank)) { Sound.Crack(A.Bones[part].position); Hud.Bone(part); } if (rank >= 2) Sound.Voice(rank >= 3 ? "yell" : "pain", G.Flyer, A.HeadPos, 0.95f, 0.7f); else if (rank == 1) Sound.Voice("grunt", G.Flyer, A.HeadPos, 0.7f, 0.9f); }

        /// <summary>The body crumples around the part that was hit, in each flyer's own way.</summary>
        void React(int part, float strength, Vector3 vel)
        {
            lastReact = Now; Air.Interrupt(0.5f); float s = Mathf.Min(2f, strength); var im = G.Flyer.impact; Vector3 fold = Vector3.Cross(Vector3.up, M.Flat(vel).normalized), sideways = A.Bones[Actor.Pelvis].right;
            foreach (int i in Actor.BodyParts) { if (i == Actor.Pelvis || i == Actor.Torso) continue; bool arm = i >= Actor.ArmUL && i <= Actor.HandR; float k = im.curl * (i == Actor.Head ? im.head : arm ? im.arm : im.leg) * (i == part ? 1.7f : 0.55f) * s * 2.2f; A.Spin(i, sideways * (arm ? -k : i == Actor.Head ? k * 0.6f : k * 0.8f) + Random.insideUnitSphere * (s * 1.3f) + Vector3.up * (im.bias * s)); }
            if (s > 0.8f) foreach (int i in Actor.BodyParts) A.Spin(i, fold * (0.9f * s * im.tumble));
        }

        /// <summary>Hit-stop, camera punch and, for the big ones, slow motion.</summary>
        void Drama(int rank, Vector3 at, float speed)
        {
            G.Rig.Punch(at, 0.25f + rank * 0.12f); G.Rig.Shake(0.25f + rank * 0.18f); float now = Time.unscaledTime; if (now - lastFreeze > 0.55f) { lastFreeze = now; freezeUntil = now + T.freezeTime * (rank >= 3 ? 1.4f : 1f); }
            if ((rank >= 3 || !firstHit) && speed > 11f && now - lastSlow > 3.2f && G.Settings.slowMo) { lastSlow = now; slowUntil = now + T.slowMoTime + (rank >= 3 ? 0.25f : 0f); G.Rig.Kick(-0.55f); Sound.Duck(0.35f); Hud.Flash(new Color(1f, 1f, 1f, 0.16f)); } firstHit = true; G.Replay.Mark();
        }
        public void TimeStep() { float now = Time.unscaledTime; float want = now < freezeUntil ? 0.03f : now < slowUntil ? T.slowMoScale : 1f, cur = Time.timeScale; OuchGame.SetTime(want < cur ? want : Mathf.MoveTowards(cur, want, Time.unscaledDeltaTime * (cur < 0.1f ? 30f : 2.6f))); }

        // ------------------------------------------------------------------ blasts
        public void Queue(Prop p, int depth, float delay) { foreach (var b in chain) if (b.prop == p) return; chain.Add(new Boom { prop = p, at = Now + delay, depth = depth }); chain.Sort((x, y) => x.at.CompareTo(y.at)); }
        public void Explode(Prop p, int depth)
        {
            if (p.Exploded || p.Broken) return; Vector3 at = p.transform.position + Vector3.up * 0.2f; bool wet = p.D.inPool != 0 || p.D.fountain != 0; float size = p.D.fountain != 0 ? 1.8f : wet ? 1.55f : p.D.foodKind != null && p.D.foodKind != "" ? 1.3f : 1.1f; p.Vanish(); Score.Explosions++; Progress.Count("boom", 1);
            Color hot = M.Hex(0xfff0c0), mid = M.Hex(0xff6a1e); Color[] bits = { M.Hex(0x3a2413), M.Hex(0x14161a), M.Hex(0x5a3315) }; string label = null; if (wet) { hot = Color.white; mid = M.Hex(0x5fd8ff); bits = new[] { M.Hex(0x6fd6ee), M.Hex(0xe8fbff), M.Hex(0x3fa8c8) }; label = p.D.fountain != 0 ? "FOUNTAIN ERUPTION!" : "POOL ERUPTION!"; }
            else if (p.D.foodKind == "taco") { bits = new[] { M.Hex(0xf2b632), M.Hex(0x5fa64b), M.Hex(0xd14b2e) }; label = "SALSA BOOM!"; } else if (p.D.foodKind == "gelato") { mid = M.Hex(0xff6fb5); bits = new[] { M.Hex(0xff9ecb), M.Hex(0xfff0d2), M.Hex(0x7de0d2) }; label = "GELATO SPLAT!"; } else if (p.Type == "truck") { size = 1.5f; mid = M.Hex(0xff7a1e); bits = new[] { M.Hex(0xd8d2c4), p.Tint, M.Hex(0x23272c) }; label = p.D.name + " UP!"; } else if (p.D.foodKind == "lemonade") { mid = M.Hex(0xffd23f); bits = new[] { M.Hex(0xffe24a), M.Hex(0x9be36a), Color.white }; label = "LEMON SQUEEZE!"; }
            Fx.Explosion(at, size, hot, mid, bits); if (wet) { Fx.Splash(at, 3f); Sound.Splash(at, 2.4f); } Sound.Explosion(at, size); float dist = Vector3.Distance(at, A.Centre); G.Rig.Shake(Mathf.Clamp01(1.25f - dist * 0.028f) * size); G.Rig.Kick(0.6f); G.World.Zones.Startle(at, 24f, true);
            int pay = p.D.fountain != 0 && Score.Once("fountain") ? Score.Sheet.fountain : Score.Sheet.explosion; pay = Mathf.RoundToInt(pay * (depth > 0 ? 0.6f : 1f)); Add(pay); Hud.Pop((label ?? (depth > 0 ? "CHAIN x" + (depth + 1) : "BOOM!")) + "  +" + M.Num(pay), at + Vector3.up * 1.2f, M.Hex(0xffb02e), 1.25f); if (depth > 0) { int ch = Score.Chain(p.D.id, Now); Add(ch); if (depth == 3 || depth == 6) Hud.Banner("CHAIN REACTION x" + (depth + 1), M.Hex(0xff8a5c)); } if (G.Arena != null) G.Arena.OnBoom(p, depth); Active();
            float R = (wet ? p.D.fountain != 0 ? 13.75f : 9.24f : T.blastRadius) * (size > 1.2f && !wet ? 1.12f : 1f); Shock(at, R, wet ? R * 0.9f : T.blastPropRadius, wet ? 26f : T.blastPower, p, depth); if (!wet) G.World.Pieces.Blast(this, at, size);
        }
        /// <summary>For set pieces that take a prop with them.</summary>
        public void Wreck(Prop p, Vector3 v) { Smash(p, v, 1.4f, p.transform.position); }
        /// <summary>The push from a blast: the flyer, loose props, people, pets and passing aircraft.</summary>
        public void Shock(Vector3 at, float R, float PR, float power, Prop p, int depth)
        {
            if (A.Limp) { bool caught = false; foreach (int i in Actor.BodyParts) { Vector3 d = A.Bodies[i].worldCenterOfMass - at; float m = d.magnitude; if (m > R) continue; caught = true; float f = 1f - m / R, k = power * f * (0.55f + 0.45f * f); Vector3 u = d / Mathf.Max(0.05f, m); A.Bodies[i].AddForce(new Vector3(u.x * k, (u.y * 0.5f + T.blastUp) * k, u.z * k), ForceMode.VelocityChange); A.Spin(i, Random.insideUnitSphere * 5f * f); } if (caught) { Damage(Actor.Torso, 2); Damage(Random.value < 0.5f ? Actor.ThighL : Actor.ArmUR, 3); Air.Interrupt(0.6f); Drama(3, at, 20f); Refund(3, A.Centre); } }
            if (G.World.Extras != null) G.World.Extras.Shock(at, PR + 1.5f, this); int n = Physics.OverlapSphereNonAlloc(at, PR, near, (1 << Layers.Props) | (1 << Layers.Small) | Layers.PeopleMask | (1 << Layers.Debris), QueryTriggerInteraction.Ignore);
            for (int i = 0; i < n; i++)
            {
                var o = Prop.Of(near[i]); if (o != null && o == p) continue; Vector3 c = near[i].bounds.center, d = c - at; float m = Mathf.Max(0.3f, d.magnitude), f = Mathf.Pow(Mathf.Clamp01(1f - m / PR), 0.9f);
                if (o != null) { if (o.Exploded || o.Broken || o.LastMiss > Now - 0.001f && o.LastMiss == Now) continue; o.LastMiss = Now; if (o.BlastOnly) { if ((near[i].ClosestPoint(at) - at).magnitude < 3.9f && o.Damage(9f, true)) Topple(o, d); continue; } if (o.Explosive) { if (depth < 8) Queue(o, depth + 1, T.chainDelay + m * 0.022f); continue; } if (o.Damage(f * 2.6f)) { Smash(o, d.normalized * 9f * f + Vector3.up * 3f, 1.4f, c); continue; } if (o.Body != null && !o.Body.isKinematic) { bool heavy = o.Body.mass > 60f; float k = heavy ? Mathf.Min(T.blastPropPower * f * 0.35f, 1.6f) : Mathf.Min(T.blastPropPower * f, T.blastPropMaxSpeed); o.Body.AddForce((M.Flat(d).normalized + Vector3.up * (heavy ? 0.12f : 0.6f)) * k, ForceMode.VelocityChange); o.Body.AddTorque(Random.insideUnitSphere * k * 0.7f, ForceMode.VelocityChange); } continue; }
                var npc = Npc.Of(near[i]); if (npc != null) { bool was = npc.Down; npc.KnockDown(d.normalized * (9f * f + 2f) + Vector3.up * 5f * f, this); if (!was) { Score.Npcs++; Add(Score.Sheet.npc / 2); } continue; } if (near[i].attachedRigidbody != null && !near[i].attachedRigidbody.isKinematic) near[i].attachedRigidbody.AddForce((d.normalized + Vector3.up * 0.5f) * 7f * f, ForceMode.VelocityChange);
            }
        }

        /// <summary>Someone was taken out by a thing the flyer set in motion.</summary>
        public void Hit(Npc n) { int pts = Score.Sheet.npc / 2; Score.Npcs++; Add(pts); Hud.Pop("COLLATERAL +" + M.Num(pts), n.transform.position + Vector3.up, M.Hex(0x7df0c6), 0.8f); Active(); }

        /// <summary>A tower, turret or battlement comes off the castle.</summary>
        void Topple(Prop p, Vector3 away)
        {
            Vector3 at = p.transform.position; p.Break(M.Flat(away).normalized * 6f + Vector3.up * 5f, 1.6f); Sound.Break(Stuff.Stone, 1.6f, at); Score.Destroy(p.D.id); Add(p.D.bonus); Hud.Pop(p.D.name + " DOWN  +" + M.Num(p.D.bonus), at + Vector3.up * 2f, M.Hex(0xffb02e), 1.35f); G.Rig.Shake(0.6f); Progress.Count("castle", 1); Active(); if (G.Arena != null) G.Arena.OnSmash(p);
        }

        // ------------------------------------------------------------------ small awards
        void NearMisses(Vector3 p)
        {
            int n = Physics.OverlapSphereNonAlloc(p, 1.45f, near, (1 << Layers.Props) | (1 << Layers.Small) | (1 << Layers.Traffic), QueryTriggerInteraction.Ignore); for (int i = 0; i < n; i++) { var o = Prop.Of(near[i]); if (o == null || o.Broken || Now - o.LastHit < 1.5f || o.LastMiss == Now) continue; o.LastMiss = Now; int m = Score.NearMiss(o.D.id); if (m > 0) { Add(m); if (o.IsCar) Hud.Pop("CLOSE ONE +" + m, p + Vector3.up, M.Hex(0x9be7ff), 0.7f); } }
        }
        void Topples() { var list = G.World.Props; for (int k = 0; k < 40 && list.Count > 0; k++) { topple = (topple + 1) % list.Count; var p = list[topple]; if (!p.CheckTopple()) continue; int t = Score.Topple(p.D.id); Add(t, false); if (t > 0 && (p.transform.position - A.Centre).sqrMagnitude < 900f) Hud.Pop("TOPPLED +" + M.Num(t), p.transform.position + Vector3.up, M.Hex(0xe8c48a), 0.65f); } }
        static readonly Dictionary<string, string> words = new Dictionary<string, string> { { "hydrant", "SPLOOSH!" }, { "bin", "CLANG!" }, { "dumpster", "KA-BONK!" }, { "mailbox", "KLONK!" }, { "bench", "SPLINTER!" }, { "lamp", "DONG!" }, { "car", "CRUNCH!" }, { "vehicle", "CRUNCH!" }, { "tree", "TIMBER!" }, { "bike", "WIPEOUT!" }, { "window", "SMASH!" }, { "billboard", "SMASH!" }, { "barrel", "CLATTER!" }, { "crate", "CRACK!" }, { "cone", "BOOP!" }, { "cart", "RATTLE!" }, { "foodcart", "ORDER UP!" }, { "wreckingBall", "STEEL!" }, { "fence", "CLANG!" }, { "pipes", "CLANG!" }, { "mixer", "KA-BONK!" }, { "trash", "SPLAT!" }, { "board", "WHACK!" }, { "noodle", "BOING!" }, { "kickboard", "WHAP!" }, { "rescueCan", "BONK!" }, { "rescueBoard", "WHACK!" }, { "ladder", "CLANG!" }, { "parkSign", "WHAM!" }, { "sodaCrate", "CLATTER!" }, { "skimmer", "SWAT!" }, { "bucket", "CLONK!" }, { "diveBoard", "SPROING!" }, { "towel", "SNAP!" }, { "volley", "THWACK!" } };
        void Word(Prop p, float speed, Vector3 at) { string w; if (speed < 7f || Now - p.LastFlash < 3f || !words.TryGetValue(p.Type, out w)) return; p.LastFlash = Now; Hud.Word(w, at + Vector3.up * 0.9f, p.IsCar ? M.Hex(0xff8a5c) : M.Hex(0xffd166)); }

        /// <summary>Called by the water code when the body goes in.</summary>
        public void Splashdown(float fall, Vector3 at, string label) { float size = Mathf.Clamp(0.5f + fall / 9f, 0.5f, 2.6f); Fx.Splash(at, size); Sound.Splash(at, size); if (fall > 5f && Now - waterCool > 1.4f) { waterCool = Now; Refund(fall > 11f ? 2 : 1, at); } Beat("water", Mathf.RoundToInt(200 + Mathf.Min(1400f, fall * 80f)), label, at, M.Hex(0x7dd3ff)); if (fall > 14f) G.Rig.Shake(0.4f); if (G.Arena != null) G.Arena.OnWater(at, fall); }
        public void Finish(string why) { if (!Over) { EndReason = why; Over = true; } }
    }
}

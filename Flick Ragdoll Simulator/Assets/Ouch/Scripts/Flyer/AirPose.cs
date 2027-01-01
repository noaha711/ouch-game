// Ported from the web game's airPose.js: where the arms, legs and head point while
// the body flies, and how the player's thumb bends that shape.
using UnityEngine;

namespace Ouch
{
    public enum Trick { None, Starfish, Cannonball, Superhero, Praying, Splits, Lounge }

    public sealed class AirPose
    {
        float t, sx, sy, dive, tuck, engage, ramp, hold, trickBlend; Trick trick, lastTrick;
        public string Style { get; private set; }
        public Trick Holding { get { return trick; } }
        readonly Vector3[] dir = new Vector3[Actor.Core];
        public void Reset() { t = sx = sy = dive = tuck = engage = ramp = hold = trickBlend = 0f; trick = lastTrick = Trick.None; Style = "spread"; }
        /// <summary>An impact owns the limbs for a moment before the pose comes back.</summary>
        public void Interrupt(float seconds) { hold = Mathf.Max(hold, seconds); }
        public void SetTrick(Trick k) { if (k != Trick.None) lastTrick = k; trick = k; }

        static Vector3 U(Vector3 v) { float m = v.magnitude; return m > 1e-5f ? v / m : Vector3.up; }

        public void Step(Actor a, FlyerInfo info, float dt, Vector2 steer, Vector3 camRight, Tuning tune)
        {
            t += dt; ramp = Mathf.Min(1f, ramp + dt / 0.28f); hold = Mathf.Max(0f, hold - dt); trickBlend = Mathf.MoveTowards(trickBlend, trick != Trick.None ? 1f : 0f, dt * 5f);
            Vector3 vel = a.Velocity; float speed = vel.magnitude; var f = info.flight; float mag = Mathf.Min(1f, steer.magnitude);
            sx = M.Ease(sx, steer.x, 1f / 0.13f, dt); sy = M.Ease(sy, steer.y, 1f / 0.13f, dt); engage = M.Ease(engage, M.Smooth(0f, 0.55f, mag), 1f / 0.13f, dt);
            dive = M.Ease(dive, M.Smooth(12f, 30f, speed), 2.5f, dt); float wantTuck = Mathf.Max(1f - M.Smooth(3f, 12f, speed), 0.4f * Mathf.Clamp01(vel.y / 6f) * (1f - dive)); tuck = M.Ease(tuck, wantTuck, 2.5f, dt);
            Quaternion pel = a.Bodies[Actor.Pelvis].rotation; Vector3 flow = speed > 1.2f ? vel / speed : pel * Vector3.forward;
            Vector3 worldUp = Vector3.up - flow * Vector3.Dot(Vector3.up, flow); worldUp = worldUp.magnitude < 0.2f ? camRight : U(worldUp);
            Vector3 up = U(worldUp * 0.3f + pel * Vector3.up * 0.7f), side = U(Vector3.Cross(up, flow)); // side points to the body's right
            float lift = Mathf.Lerp(0.62f, 0.06f, dive) + sy * 0.95f + tuck * 0.25f + f.lift, brake = Mathf.Max(0f, -sy), reach = Mathf.Max(0f, sy);
            float outW = (Mathf.Lerp(1f, 0.42f, dive) + brake * 0.4f - reach * 0.35f + Mathf.Abs(sx) * 0.2f) * f.spread, back = Mathf.Lerp(-0.12f, -1f, dive) - brake * 0.45f + f.sweep;
            float fl = 0.10f * (0.35f + speed / 26f) * (1f - engage * 0.8f) * f.flutter;
            for (int s = 0; s < 2; s++)
            {
                float sg = s == 0 ? -1f : 1f, asym = s == 0 ? f.asymL : f.asymR, drag = sx * -sg, swing = Mathf.Sin(t * 5.76f * f.spin + s * 2.4f + 0.5f) * f.armSwing;
                Vector3 arm = U(up * (lift - drag * 0.6f + asym + swing) + side * (sg * outW - drag * 0.15f + sg * asym * 0.5f) + flow * (back - drag * 0.2f - Mathf.Abs(asym) * 0.25f));
                arm = U(arm + Vector3.Cross(arm, up) * (Mathf.Sin(t * 6.4f * f.spin + s * 2.1f) * fl)); int ua = s == 0 ? Actor.ArmUL : Actor.ArmUR; dir[ua] = arm;
                float bend = Mathf.Lerp(Mathf.Lerp(0.6f, 0.28f, dive), 1.35f, tuck) + engage * 0.3f + f.elbowBend + Mathf.Sin(t * 7.9f * f.spin + s * 1.4f) * fl * 0.7f; dir[ua + 1] = Quaternion.AngleAxis(-bend * Mathf.Rad2Deg, pel * Vector3.right) * arm;
                float kick = brake * 0.55f + tuck * 0.9f, legLift = Mathf.Lerp(-0.55f, -0.12f, dive) + kick + Mathf.Abs(sx) * 0.15f + f.legLift, spread = (Mathf.Lerp(0.42f, 0.16f, dive) - kick * 0.15f) * f.legSpread, scissor = sx * -sg * 0.8f;
                Vector3 leg = U(flow * (-1f + tuck * 0.75f) + up * (legLift + scissor * 0.35f + Mathf.Sin(t * 5.1f * f.spin + s * 2.8f + 1.1f) * f.legKick) + side * (sg * spread) + camRight * (scissor * 0.5f));
                leg = U(leg + Vector3.Cross(leg, up) * (Mathf.Sin(t * 5.57f * f.spin + s * 3f) * fl)); int th = s == 0 ? Actor.ThighL : Actor.ThighR; dir[th] = leg;
                float knee = Mathf.Max(0.05f, Mathf.Lerp(Mathf.Lerp(0.45f, 0.2f, dive), 1.3f, tuck) + brake * 0.45f + f.knee + Mathf.Sin(t * 7.1f * f.spin + s * 0.9f) * (fl * 0.8f + f.legKick * 0.35f)); dir[th + 1] = Quaternion.AngleAxis(knee * Mathf.Rad2Deg, pel * Vector3.right) * leg;
            }
            dir[Actor.Head] = U(flow * Mathf.Lerp(0.55f, 0.85f, dive) + up * (Mathf.Lerp(0.45f, -0.25f, dive) + f.headUp + sy * 0.25f) + camRight * (sx * 0.5f));
            dir[Actor.Torso] = U(up * (1f - dive * 0.78f) + flow * (dive * 0.95f - sy * 0.15f) + camRight * (sx * 0.35f));
            dir[Actor.Pelvis] = U(worldUp * (1f - dive * 0.8f) + flow * (dive * 0.9f));
            if (trickBlend > 0.01f) BlendTrick(trick != Trick.None ? trick : lastTrick, M.Smooth(0f, 1f, trickBlend), pel, flow, up, side);
            Style = trick != Trick.None ? trick.ToString() : dive > 0.55f ? "dive" : tuck > 0.5f ? "tuck" : "spread";

            float live = ramp * (hold > 0f ? 0.2f : 1f), g = 11f * live, k = tune.poseStrength * (trickBlend > 0.5f ? 1.35f : 1f); if (live <= 0f) return; var m = a.Model;
            for (int i = 3; i < Actor.Core; i++)
            {
                if (a.Bodies[i] == null) continue; bool lower = i == Actor.ArmLL || i == Actor.ArmLR || i == Actor.ShinL || i == Actor.ShinR; Vector3 rest = U(m.Tip[i] - m.Bind[i]); a.PointBone(i, rest, dir[i], g * (lower ? 1.05f : 0.95f), k);
            }
            a.PointBone(Actor.Head, Vector3.forward, dir[Actor.Head], 5f * live, k * 0.8f); a.PointBone(Actor.Torso, Vector3.up, dir[Actor.Torso], 9f * live, k * 0.55f);
            if (dive > 0.02f || trickBlend > 0.05f) a.PointBone(Actor.Pelvis, Vector3.up, dir[Actor.Pelvis], 3.2f * live, k * 0.35f);
        }

        void BlendTrick(Trick k, float w, Quaternion pel, Vector3 flow, Vector3 up, Vector3 side)
        {
            Vector3 R = pel * Vector3.right, U_ = pel * Vector3.up, F = pel * Vector3.forward;
            for (int s = 0; s < 2; s++)
            {
                float sg = s == 0 ? -1f : 1f; Vector3 O = R * sg, ua, la, th, sh;
                switch (k)
                {
                    case Trick.Starfish: ua = U(O + U_ * 0.7f); la = ua; th = U(O * 0.75f - U_); sh = th; break;
                    case Trick.Cannonball: ua = U(F - U_ * 0.6f + O * 0.25f); la = U(F * 0.6f - U_ * 0.7f - O * 0.35f); th = U(F + U_ * 0.35f + O * 0.1f); sh = U(-U_ - F * 0.45f); break;
                    case Trick.Superhero: ua = s == 1 ? U(U_ + F * 0.15f) : U(-U_ + O * 0.35f); la = s == 1 ? U_ : U(-U_ + F * 0.6f); th = s == 1 ? U(-U_ + F * 0.1f) : U(-U_ * 0.5f + F); sh = s == 1 ? -U_ : U(-U_ - F * 0.5f); break;
                    case Trick.Praying: ua = U(-U_ * 0.7f + F * 0.7f); la = U(U_ * 0.75f + F * 0.5f - O * 0.55f); th = U(-U_ + F * 0.25f); sh = U(-F - U_ * 0.2f); break;
                    case Trick.Splits: ua = U(O + U_ * 0.15f); la = U(O + U_ * 0.5f); th = s == 0 ? U(F + -U_ * 0.15f) : U(-F - U_ * 0.35f); sh = th; break;
                    default: ua = U(U_ * 0.8f + O * 0.75f - F * 0.2f); la = U(-O + U_ * 0.25f); th = U(F - U_ * 0.35f + O * 0.15f); sh = s == 0 ? U(F - U_ * 0.3f) : U(-U_ * 0.8f + F * 0.5f); break; // Lounge
                }
                int a = s == 0 ? Actor.ArmUL : Actor.ArmUR, l = s == 0 ? Actor.ThighL : Actor.ThighR; Mix(a, ua, w); Mix(a + 1, la, w); Mix(l, th, w); Mix(l + 1, sh, w);
            }
        }
        void Mix(int i, Vector3 to, float w) { dir[i] = U(Vector3.Slerp(dir[i], to, w)); }
    }

    /// <summary>What a body does once it is down: twitch, try to push up, give in, roll, groan.</summary>
    public sealed class FloorLife
    {
        float alone, spasm, push = 9f, roll = 12f, groan = 4f, pushT = -1f, rollT = -1f, rollDir; int arm;
        public void Reset() { alone = 0f; spasm = 1f; push = Random.Range(5f, 9f); roll = Random.Range(8f, 14f); groan = Random.Range(2f, 4f); pushT = rollT = -1f; }
        static float Rnd(float a, float b) { return Random.Range(a, b); }

        public void Step(Actor a, float dt, float pain, bool grounded, System.Action<string> voice)
        {
            if (!grounded || !a.Limp) { alone = 0f; pushT = rollT = -1f; return; }
            alone = a.MeanVelocity.magnitude > 1.4f ? 0f : alone + dt; if (alone < 0.9f) return; bool hurt = pain > 0.5f;
            if ((spasm -= dt) <= 0f)
            {
                spasm = hurt ? Rnd(0.7f, 1.9f) : Rnd(1.6f, 3.8f); int[] limbs = { Actor.ShinL, Actor.ShinR, Actor.ArmLL, Actor.ArmLR, Actor.ThighL, Actor.ThighR, Actor.Head }; int l = limbs[Random.Range(0, limbs.Length)];
                a.Spin(l, Random.insideUnitSphere * 5.5f); a.Bodies[l].AddForce(Vector3.up * 0.9f, ForceMode.VelocityChange);
            }
            if ((groan -= dt) <= 0f) { groan = hurt ? Rnd(1.9f, 3.4f) : Rnd(5.5f, 9f); if (pain > 0.08f) voice("groan"); }
            if (pushT < 0f && rollT < 0f && (push -= dt) <= 0f && alone > 2.5f && pain > 0.15f) { pushT = 0f; arm = Random.value < 0.5f ? Actor.ArmLL : Actor.ArmLR; voice("strain"); }
            if (pushT >= 0f)
            {
                pushT += dt; var chest = a.Bodies[Actor.Torso]; var hand = a.Bodies[arm]; float up = pushT < 0.5f ? 0f : pushT < 1.35f ? 1.3f : pushT < 1.8f ? 0.25f + Mathf.Sin(pushT * 40f) * 0.25f : -9f;
                if (up < -1f) { pushT = -1f; push = Rnd(7f, 13f); voice("collapse"); }
                else
                {
                    hand.AddForce((Vector3.down * 0.7f - hand.Vel()) * Mathf.Min(1f, 6f * dt), ForceMode.VelocityChange);
                    if (up > 0f) { chest.AddForce(Vector3.up * ((up - chest.Vel().y) * Mathf.Min(1f, 7f * dt) + 11.5f * dt), ForceMode.VelocityChange); a.Bodies[Actor.Head].AddForce(Vector3.up * ((up * 1.1f - a.Bodies[Actor.Head].Vel().y) * Mathf.Min(1f, 7f * dt) + 11.5f * dt), ForceMode.VelocityChange); }
                }
            }
            else if (rollT < 0f && (roll -= dt) <= 0f) { rollT = 0f; rollDir = Random.value < 0.5f ? -1f : 1f; a.Bodies[Actor.Pelvis].AddForce(Vector3.up * 0.9f, ForceMode.VelocityChange); voice("roll"); }
            if (rollT >= 0f)
            {
                rollT += dt; Vector3 along = (a.Bodies[Actor.Head].position - a.Bodies[Actor.Pelvis].position).normalized; Vector3 want = along * (3.2f * rollDir);
                foreach (int i in new[] { Actor.Torso, Actor.Pelvis }) a.Bodies[i].AddTorque((want - Vector3.Project(a.Bodies[i].angularVelocity, along)) * Mathf.Min(1f, 6f * dt), ForceMode.VelocityChange);
                if (rollT > 0.9f) { rollT = -1f; roll = Rnd(9f, 17f); }
            }
        }
    }
}

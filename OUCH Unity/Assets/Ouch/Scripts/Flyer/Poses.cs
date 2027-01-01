// Procedural animation for anyone who is not a ragdoll: idling in the menu,
// loading into the slingshot, walking, sitting, chatting, swimming, panicking.
using UnityEngine;

namespace Ouch
{
    public static class Poses
    {
        static Quaternion E(float x, float y, float z) { return Quaternion.Euler(x, y, z); }
        static float S(float t, float rate, float phase = 0f) { return Mathf.Sin(t * rate + phase); }
        public static Quaternion[] New() { var q = new Quaternion[Actor.Core]; Clear(q); return q; }
        public static void Clear(Quaternion[] q) { for (int i = 0; i < q.Length; i++) q[i] = Quaternion.identity; }

        /// <summary>Shift weight, breathe, look around. Used by the gallery and the title screen.</summary>
        public static void Idle(Quaternion[] q, float t, bool female, float energy = 1f)
        {
            Clear(q); float sway = S(t, 0.9f) * energy, br = S(t, 1.9f);
            q[Actor.Pelvis] = E(0f, sway * 3f, sway * (female ? 3.2f : 2f)); q[Actor.Torso] = E(br * 1.1f - 1f, -sway * 4f, -sway * (female ? 4f : 2.4f)); q[Actor.Head] = E(S(t, 0.7f, 1f) * 3f, S(t, 0.43f) * 13f + S(t, 0.21f, 2f) * 8f, sway * 2f);
            float leg = -sway * (female ? 3.2f : 2f); q[Actor.ThighL] = E(-2f, -4f, leg); q[Actor.ThighR] = E(-2f, 4f, leg); q[Actor.ShinL] = E(4f, 0f, 0f); q[Actor.ShinR] = E(4f, 0f, 0f); q[Actor.FootL] = E(-2f, 0f, 0f); q[Actor.FootR] = E(-2f, 0f, 0f);
            q[Actor.ArmUL] = E(S(t, 0.9f, 0.5f) * 3f, 0f, 4f + br); q[Actor.ArmUR] = E(S(t, 0.9f, 1.1f) * 3f, 0f, -4f - br); q[Actor.ArmLL] = E(-14f + br * 2f, 0f, 0f); q[Actor.ArmLR] = E(-14f - br * 2f, 0f, 0f);
        }

        /// <summary>A short showing-off move for the gallery. t runs 0..1.</summary>
        public static void Gesture(Quaternion[] q, string kind, float t, float time)
        {
            float w = M.Smooth(0f, 0.18f, t) * (1f - M.Smooth(0.82f, 1f, t)), b = S(time, 9f);
            switch (kind)
            {
                case "flex": Arm(q, 1, w, E(-10f, 0f, 78f), E(-118f, 0f, 0f)); Arm(q, 0, w, E(-10f, 0f, -78f), E(-118f, 0f, 0f)); Add(q, Actor.Torso, w, E(-6f, b * 3f, 0f)); break;
                case "salute": Arm(q, 1, w, E(-62f, 0f, 48f), E(-128f, 0f, 0f)); Add(q, Actor.Torso, w, E(-4f, 0f, 0f)); break;
                case "rock": Arm(q, 1, w, E(-150f + b * 8f, 0f, 18f), E(-28f, 0f, 0f)); Add(q, Actor.Head, w, E(16f * S(time, 14f), 0f, 0f)); Add(q, Actor.Torso, w, E(5f * S(time, 14f), 0f, 0f)); break;
                case "hips": Arm(q, 1, w, E(18f, 0f, 38f), E(-72f, 0f, -38f)); Arm(q, 0, w, E(18f, 0f, -38f), E(-72f, 0f, 38f)); Add(q, Actor.Pelvis, w, E(0f, 0f, 5f)); Add(q, Actor.Torso, w, E(0f, 0f, -8f)); break;
                case "bow": Add(q, Actor.Torso, w, E(38f, 0f, 0f)); Add(q, Actor.Head, w, E(18f, 0f, 0f)); Arm(q, 1, w, E(-28f, 0f, 62f), E(-12f, 0f, 0f)); Arm(q, 0, w, E(-28f, 0f, 8f), E(-84f, 0f, 0f)); break;
                case "panic": Arm(q, 1, w, E(-128f + b * 14f, 0f, 24f), E(-74f, 0f, 0f)); Arm(q, 0, w, E(-128f - b * 14f, 0f, -24f), E(-74f, 0f, 0f)); Add(q, Actor.Head, w, E(0f, b * 16f, 0f)); break;
                case "robot": Arm(q, 1, w, E(-88f, 0f, 6f), E(S(time, 4f) > 0f ? -90f : 0f, 0f, 0f)); Arm(q, 0, w, E(0f, 0f, -80f), E(S(time, 4f) > 0f ? 0f : -90f, 0f, 0f)); break;
                case "wall": { float s = S(time, 2.6f); Arm(q, 1, w, E(-78f + s * 16f, 0f, 14f), E(-58f - s * 16f, 0f, 0f)); Arm(q, 0, w, E(-78f - s * 16f, 0f, -14f), E(-58f + s * 16f, 0f, 0f)); Add(q, Actor.Head, w, E(0f, s * 24f, 0f)); break; }
                case "cheer": Arm(q, 1, w, E(-160f, 0f, 28f + b * 10f), E(-12f, 0f, 0f)); Arm(q, 0, w, E(-160f, 0f, -28f - b * 10f), E(-12f, 0f, 0f)); break;
                default: Arm(q, 1, w, E(-148f, 0f, 24f), E(-26f, 0f, 24f * S(time, 11f))); break; // wave
            }
        }
        static void Arm(Quaternion[] q, int right, float w, Quaternion upper, Quaternion lower) { int u = right != 0 ? Actor.ArmUR : Actor.ArmUL; q[u] = Quaternion.Slerp(q[u], upper, w); q[u + 1] = Quaternion.Slerp(q[u + 1], lower, w); }
        static void Add(Quaternion[] q, int i, float w, Quaternion r) { q[i] = q[i] * Quaternion.Slerp(Quaternion.identity, r, w); }

        /// <summary>Street ball: dribble, defend, pass, shoot, celebrate.</summary>
        public static void Court(Quaternion[] q, string act, float t, float step, float pace)
        {
            if (act == "celebrate") { Cheer(q, t, 0f); return; } if (pace > 0.35f) Walk(q, step, 0f, false); else Idle(q, t, false, 0.6f);
            if (act == "dribble") { float b = Mathf.Abs(S(t, 7.2f)); Add(q, Actor.Torso, 1f, E(9f, 0f, 0f)); Add(q, Actor.Head, 1f, E(8f, 0f, 0f)); Arm(q, 1, 1f, E(-22f - b * 10f, 0f, -8f), E(-34f - b * 34f, 0f, 0f)); }
            else if (act == "defend") { Arm(q, 1, 1f, E(-34f, 0f, 62f + S(t, 5f) * 8f), E(-28f, 0f, 0f)); Arm(q, 0, 1f, E(-34f, 0f, -62f - S(t, 5f, 1f) * 8f), E(-28f, 0f, 0f)); Add(q, Actor.ThighL, 1f, E(-16f, 0f, -8f)); Add(q, Actor.ThighR, 1f, E(-16f, 0f, 8f)); Add(q, Actor.ShinL, 1f, E(26f, 0f, 0f)); Add(q, Actor.ShinR, 1f, E(26f, 0f, 0f)); }
            else if (act == "pass") { Arm(q, 1, 1f, E(-84f, 0f, -10f), E(-14f, 0f, 0f)); Arm(q, 0, 1f, E(-84f, 0f, 10f), E(-14f, 0f, 0f)); }
            else if (act == "shoot") { Arm(q, 1, 1f, E(-162f, 0f, -4f), E(-24f, 0f, 0f)); Arm(q, 0, 1f, E(-150f, 0f, 8f), E(-40f, 0f, 0f)); }
        }

        /// <summary>Braced in the slingshot: the harder the pull, the deeper the crouch.</summary>
        public static void Sling(Quaternion[] q, float load, float t)
        {
            Clear(q); float shake = load > 0.75f ? S(t, 46f) * (load - 0.75f) * 7f : 0f, c = 0.25f + 0.75f * load;
            q[Actor.Pelvis] = E(8f * c, 0f, 0f); q[Actor.Torso] = E(-20f * load + 14f * (1f - load) + shake, 0f, 0f); q[Actor.Head] = E(10f * load - 12f * (1f - load), 0f, shake);
            q[Actor.ThighL] = E(-62f * c, -6f, -5f); q[Actor.ThighR] = E(-62f * c, 6f, 5f); q[Actor.ShinL] = E(82f * c, 0f, 0f); q[Actor.ShinR] = E(82f * c, 0f, 0f); q[Actor.FootL] = E(-28f * c, 0f, 0f); q[Actor.FootR] = E(-28f * c, 0f, 0f);
            q[Actor.ArmUL] = E(-58f - 10f * load, 0f, -18f); q[Actor.ArmUR] = E(-58f - 10f * load, 0f, 18f); q[Actor.ArmLL] = E(-26f + 16f * load, 0f, 0f); q[Actor.ArmLR] = E(-26f + 16f * load, 0f, 0f);
        }

        public static void Walk(Quaternion[] q, float phase, float run, bool female)
        {
            Clear(q); float s = Mathf.Sin(phase), c = Mathf.Cos(phase), a = Mathf.Lerp(26f, 46f, run); q[Actor.Pelvis] = E(run * 8f, s * 5f, c * (female ? 4f : 2.4f)); q[Actor.Torso] = E(2f + run * 8f, -s * 9f, -c * 2f); q[Actor.Head] = E(-run * 8f, s * 3f, 0f);
            q[Actor.ThighL] = E(-s * a, 0f, 0f); q[Actor.ThighR] = E(s * a, 0f, 0f); q[Actor.ShinL] = E(8f + Mathf.Max(0f, c) * Mathf.Lerp(48f, 92f, run), 0f, 0f); q[Actor.ShinR] = E(8f + Mathf.Max(0f, -c) * Mathf.Lerp(48f, 92f, run), 0f, 0f); q[Actor.FootL] = E(-Mathf.Max(0f, s) * 14f, 0f, 0f); q[Actor.FootR] = E(-Mathf.Max(0f, -s) * 14f, 0f, 0f);
            float arm = Mathf.Lerp(24f, 50f, run), el = Mathf.Lerp(-16f, -82f, run); q[Actor.ArmUL] = E(s * arm, 0f, 5f); q[Actor.ArmUR] = E(-s * arm, 0f, -5f); q[Actor.ArmLL] = E(el, 0f, 0f); q[Actor.ArmLR] = E(el, 0f, 0f);
        }
        public static void Sit(Quaternion[] q, float t, float seed)
        {
            Idle(q, t + seed, false, 0.5f); q[Actor.Pelvis] = E(-6f, 0f, 0f); q[Actor.ThighL] = E(-80f, -8f, 0f); q[Actor.ThighR] = E(-80f, 8f, 0f); q[Actor.ShinL] = E(80f + S(t, 1.7f, seed) * 5f, 0f, 0f); q[Actor.ShinR] = E(78f, 0f, 0f);
            q[Actor.ArmUL] = E(-34f, 0f, 6f); q[Actor.ArmUR] = E(-34f, 0f, -6f); q[Actor.ArmLL] = E(-46f, 0f, 0f); q[Actor.ArmLR] = E(-46f + S(t, 0.8f, seed) * 14f, 0f, 0f);
        }
        public static void Lie(Quaternion[] q, float t, float seed) { Clear(q); q[Actor.Pelvis] = E(-78f, 0f, 0f); q[Actor.Torso] = E(12f, 0f, 0f); q[Actor.Head] = E(14f, S(t, 0.4f, seed) * 20f, 0f); q[Actor.ArmUL] = E(-150f, 0f, -20f); q[Actor.ArmUR] = E(-150f, 0f, 20f); q[Actor.ArmLL] = E(-96f, 0f, 0f); q[Actor.ArmLR] = E(-96f, 0f, 0f); q[Actor.ThighL] = E(-22f, 0f, 0f); q[Actor.ShinL] = E(38f, 0f, 0f); }
        public static void Chat(Quaternion[] q, float t, float seed)
        {
            Idle(q, t + seed, false, 1f); float g = Mathf.Max(0f, S(t, 0.55f, seed)); Arm(q, 1, g, E(-44f, 0f, 14f), E(-72f + S(t, 5f, seed) * 24f, 0f, 14f)); Arm(q, 0, Mathf.Max(0f, S(t, 0.55f, seed + 2.4f)), E(-36f, 0f, -12f), E(-64f + S(t, 4.4f, seed) * 20f, 0f, 0f)); Add(q, Actor.Head, g, E(S(t, 3f, seed) * 7f, 0f, 0f));
        }
        public static void Phone(Quaternion[] q, float t, float seed) { Idle(q, t + seed, false, 0.7f); Arm(q, 1, 1f, E(-34f, 0f, -4f), E(-94f, 0f, -14f)); Arm(q, 0, 0.8f, E(-30f, 0f, 6f), E(-88f, 0f, 18f)); q[Actor.Head] = E(26f + S(t, 0.6f, seed) * 4f, S(t, 0.3f, seed) * 8f, 0f); }
        public static void Swim(Quaternion[] q, float t, float seed) { Clear(q); q[Actor.Pelvis] = E(10f, S(t, 0.8f, seed) * 14f, 0f); q[Actor.Head] = E(-12f, S(t, 0.5f, seed) * 22f, 0f); for (int s = 0; s < 2; s++) { float g = s == 0 ? -1f : 1f; int a = s == 0 ? Actor.ArmUL : Actor.ArmUR, l = s == 0 ? Actor.ThighL : Actor.ThighR; q[a] = E(-52f + S(t, 2.6f, seed + s) * 22f, 0f, g * (52f + S(t, 2.6f, seed + s + 1f) * 16f)); q[a + 1] = E(-38f, 0f, 0f); q[l] = E(-22f + S(t, 4f, seed + s * 3.14f) * 26f, 0f, g * 8f); q[l + 1] = E(34f + S(t, 4f, seed + s * 3.14f + 1f) * 20f, 0f, 0f); } }
        public static void Float(Quaternion[] q, float t, float seed) { Clear(q); q[Actor.Pelvis] = E(-48f, 0f, 0f); q[Actor.Torso] = E(16f, 0f, 0f); q[Actor.Head] = E(18f, S(t, 0.35f, seed) * 24f, 0f); q[Actor.ThighL] = E(-38f, 0f, -12f); q[Actor.ThighR] = E(-38f, 0f, 12f); q[Actor.ShinL] = E(40f + S(t, 1.1f, seed) * 8f, 0f, 0f); q[Actor.ShinR] = E(40f - S(t, 1.1f, seed) * 8f, 0f, 0f); q[Actor.ArmUL] = E(-10f, 0f, -44f); q[Actor.ArmUR] = E(-10f, 0f, 44f); q[Actor.ArmLL] = E(-20f, 0f, 0f); q[Actor.ArmLR] = E(-20f, 0f, 0f); }
        public static void Cheer(Quaternion[] q, float t, float seed) { Idle(q, t + seed, false, 1.4f); Gesture(q, "cheer", 0.5f, t + seed); float j = Mathf.Abs(S(t, 5f, seed)); q[Actor.ThighL] = E(-18f * j, 0f, 0f); q[Actor.ThighR] = E(-18f * j, 0f, 0f); q[Actor.ShinL] = E(30f * j, 0f, 0f); q[Actor.ShinR] = E(30f * j, 0f, 0f); }
        public static void Cower(Quaternion[] q, float t, float seed) { Clear(q); float s = S(t, 22f, seed) * 2f; q[Actor.Pelvis] = E(18f, 0f, s); q[Actor.Torso] = E(30f, 0f, 0f); q[Actor.Head] = E(22f, s * 2f, 0f); q[Actor.ThighL] = E(-64f, -8f, 0f); q[Actor.ThighR] = E(-64f, 8f, 0f); q[Actor.ShinL] = E(82f, 0f, 0f); q[Actor.ShinR] = E(82f, 0f, 0f); q[Actor.FootL] = E(-30f, 0f, 0f); q[Actor.FootR] = E(-30f, 0f, 0f); q[Actor.ArmUL] = E(-138f, 0f, -16f); q[Actor.ArmUR] = E(-138f, 0f, 16f); q[Actor.ArmLL] = E(-112f, 0f, 0f); q[Actor.ArmLR] = E(-112f, 0f, 0f); }
        /// <summary>Hands braced on the handlebars, legs pedalling.</summary>
        public static void Cycle(Quaternion[] q, float phase) { Clear(q); q[Actor.Pelvis] = E(14f, 0f, 0f); q[Actor.Torso] = E(22f, 0f, 0f); q[Actor.Head] = E(-26f, 0f, 0f); q[Actor.ArmUL] = E(-62f, 0f, 2f); q[Actor.ArmUR] = E(-62f, 0f, -2f); q[Actor.ArmLL] = E(-24f, 0f, 0f); q[Actor.ArmLR] = E(-24f, 0f, 0f); for (int s = 0; s < 2; s++) { int l = s == 0 ? Actor.ThighL : Actor.ThighR; float c = Mathf.Sin(phase + s * Mathf.PI); q[l] = E(-68f - c * 24f, 0f, 0f); q[l + 1] = E(74f + c * 22f, 0f, 0f); } }
    }
}

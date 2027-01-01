// Small wrappers over the handful of Unity calls that changed names between
// Unity 2022 LTS and Unity 6+. Everything else in the game calls these, so the
// project compiles without upgrade prompts on either.
using System.Collections.Generic;
using UnityEngine;
#if UNITY_6000_0_OR_NEWER
using PhysMat = UnityEngine.PhysicsMaterial;
using PhysCombine = UnityEngine.PhysicsMaterialCombine;
#else
using PhysMat = UnityEngine.PhysicMaterial;
using PhysCombine = UnityEngine.PhysicMaterialCombine;
#endif

namespace Ouch
{
    public static class Layers
    {
        public const int World = 0, Water = 4, Walker = 6, Flyer = 8, Crowd = 9, Props = 10, Debris = 11, Traffic = 12, Zone = 13, Far = 14, Small = 15;
        public const int SolidMask = (1 << World) | (1 << Props) | (1 << Traffic) | (1 << Small);
        public const int CameraMask = 1 << World;
        /// <summary>People, on their feet or already flying.</summary>
        public const int PeopleMask = (1 << Crowd) | (1 << Walker);

        public static void Setup()
        {
            Off(Flyer, Flyer); Off(Crowd, Crowd); Off(Debris, Debris); Off(Debris, Crowd);
            Off(Traffic, Props); Off(Traffic, World); Off(Traffic, Traffic); Off(Traffic, Small); Off(Traffic, Crowd);
            for (int i = 0; i < 16; i++) { Off(Zone, i); Off(Far, i); if (i != Flyer) Off(Walker, i); }
        }
        static void Off(int a, int b) { Physics.IgnoreLayerCollision(a, b, true); }
    }

    public static class Compat
    {
        public static Vector3 Vel(this Rigidbody b)
        {
#if UNITY_6000_0_OR_NEWER
            return b.linearVelocity;
#else
            return b.velocity;
#endif
        }
        public static void SetVel(this Rigidbody b, Vector3 v)
        {
            if (b.isKinematic) return;
#if UNITY_6000_0_OR_NEWER
            b.linearVelocity = v;
#else
            b.velocity = v;
#endif
        }
        public static void SetSpin(this Rigidbody b, Vector3 w) { if (!b.isKinematic) b.angularVelocity = w; }
        public static void SetDamping(this Rigidbody b, float linear, float angular)
        {
#if UNITY_6000_0_OR_NEWER
            b.linearDamping = linear; b.angularDamping = angular;
#else
            b.drag = linear; b.angularDrag = angular;
#endif
        }

        static readonly Dictionary<int, PhysMat> mats = new Dictionary<int, PhysMat>();
        /// <summary>Shared physics materials, keyed by friction, bounce and combine rule.</summary>
        public static void Surface(Collider c, float friction, float bounce, bool lowFrictionWins = false)
        {
            int key = Mathf.RoundToInt(friction * 100f) * 1000 + Mathf.RoundToInt(bounce * 100f) * 2 + (lowFrictionWins ? 1 : 0);
            PhysMat m;
            if (!mats.TryGetValue(key, out m) || m == null)
            {
                m = new PhysMat("ouch" + key);
                m.dynamicFriction = friction; m.staticFriction = friction; m.bounciness = bounce;
                m.frictionCombine = lowFrictionWins ? PhysCombine.Minimum : PhysCombine.Average;
                m.bounceCombine = PhysCombine.Average;
                mats[key] = m;
            }
            c.sharedMaterial = m;
        }
    }

    /// <summary>Tiny maths helpers used all over the game.</summary>
    public static class M
    {
        public static float Smooth(float a, float b, float x) { float t = Mathf.Clamp01((x - a) / (Mathf.Abs(b - a) < 1e-6f ? 1f : b - a)); return t * t * (3f - 2f * t); }
        /// <summary>Frame-rate independent ease towards a target.</summary>
        public static float Ease(float now, float want, float rate, float dt) { return now + (want - now) * (1f - Mathf.Exp(-rate * dt)); }
        public static Vector3 Ease(Vector3 now, Vector3 want, float rate, float dt) { return now + (want - now) * (1f - Mathf.Exp(-rate * dt)); }
        public static Quaternion Ease(Quaternion now, Quaternion want, float rate, float dt) { return Quaternion.Slerp(now, want, 1f - Mathf.Exp(-rate * dt)); }
        public static Vector3 Flat(Vector3 v) { v.y = 0f; return v; }
        public static Vector3 V3(float[] a) { return a != null && a.Length >= 3 ? new Vector3(a[0], a[1], a[2]) : Vector3.zero; }
        public static Quaternion Q(float[] a) { return a != null && a.Length >= 4 ? new Quaternion(a[0], a[1], a[2], a[3]) : Quaternion.identity; }
        public static Color C(float[] a, float alpha = 1f) { return a != null && a.Length >= 3 ? new Color(a[0], a[1], a[2], alpha) : Color.white; }
        public static bool Bad(Vector3 v) { return float.IsNaN(v.x) || float.IsNaN(v.y) || float.IsNaN(v.z) || Mathf.Abs(v.x) > 1e5f || Mathf.Abs(v.y) > 1e5f || Mathf.Abs(v.z) > 1e5f; }
        public static string Num(long v) { return v.ToString("#,0", System.Globalization.CultureInfo.InvariantCulture); }
        public static Color Hex(int rgb, float a = 1f) { return new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, a); }
    }
}

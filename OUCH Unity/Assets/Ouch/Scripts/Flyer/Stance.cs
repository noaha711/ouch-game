// How a flyer stands when nobody is throwing them: a stance of their own, with feet that stay on the
// floor and hands that really rest on the hip, the belt or the hair. The numbers come from
// Data/stances.json; places are metres in the model's own rest pose, angles are degrees.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    /// <summary>One arm. on = "pelvis", "torso" or "head": the wrist is held at a place on that part. Empty: the arm just hangs, turned by up and low.</summary>
    [Serializable] public class ArmHold { public string on = ""; public Vector3 at, elbow, fingers, palm, up, low; /* how far the hand is closed, less than zero: as it likes */ public float curl = -1f; }
    [Serializable]
    public class StanceInfo
    {
        public string id; public Vector3 hip, pelvis, torso, head;
        /// <summary>x and z of the ankle against the rest pose, and how far the toes turn out. lift = heel off the floor.</summary>
        public Vector3 footL, footR; public float liftL, liftR; public ArmHold left = new ArmHold(), right = new ArmHold();
        /// <summary>The expressions this flyer likes to pull, first the favourite. sway = how lively the stance is.</summary>
        public string faces = ""; public float sway = 1f; public string prop = "";
        /// <summary>The faces for the air.</summary>
        public string air = "";
        /// <summary>How the mouth of the picture smiles: 1 = with teeth, 2 = open and laughing, 0 = something else.</summary>
        public int smile;
        [NonSerialized] public string[] Faces, Air;
    }
    [Serializable] public class StanceFile { public StanceInfo[] stances; }

    public static class Stances
    {
        static Dictionary<string, StanceInfo> all;
        public static StanceInfo Get(string id)
        {
            if (all == null)
            {
                all = new Dictionary<string, StanceInfo>(); var t = Resources.Load<TextAsset>("Ouch/Data/stances"); if (t != null) foreach (var s in JsonUtility.FromJson<StanceFile>(t.text).stances) { s.Faces = string.IsNullOrEmpty(s.faces) ? new string[0] : s.faces.Split(','); s.Air = string.IsNullOrEmpty(s.air) ? new string[0] : s.air.Split(','); all[s.id] = s; }
            }
            StanceInfo r; return id != null && all.TryGetValue(id, out r) ? r : null;
        }

        /// <summary>How a flyer shows himself off: his own stance, now and then his move (moveT runs 0..2.6 s), the head goes along with the expression. Returns the pelvis in the model's space, floor at zero.</summary>
        public static Vector3 Pose(Actor a, FlyerInfo info, Quaternion[] q, float t, float moveT)
        {
            var s = Get(a.Model.Id); Vector3 at; if (s != null) { at = Stand(s, a.Model, q, t); if (a.Face != null) { a.Face.CurlL = s.left.curl; a.Face.CurlR = s.right.curl; } } else { Poses.Idle(q, t, info.Female); at = Vector3.up * a.Model.Bind[0].y; }
            if (moveT > 0f && moveT < 2.6f) { Quaternion hip = q[Actor.Pelvis]; Poses.Gesture(q, info.gesture, moveT / 2.6f, t); if (s != null) { q[Actor.Pelvis] = hip; if (a.Face != null) a.Face.CurlL = a.Face.CurlR = -1f; } } if (a.Face != null) q[Actor.Head] = q[Actor.Head] * Quaternion.Euler(a.Face.Nod); return at;
        }

        /// <summary>A rotation that points one axis along a limb and another to its front.</summary>
        static Quaternion Axes(Vector3 along, Vector3 front) { front -= along * Vector3.Dot(front, along); if (front.sqrMagnitude < 1e-6f) front = Vector3.Cross(along, Vector3.right); return Quaternion.LookRotation(front.normalized, -along); }
        static Quaternion Swing(Vector3 restAlong, Vector3 restFront, Vector3 along, Vector3 front) { return Axes(along, front) * Quaternion.Inverse(Axes(restAlong, restFront)); }
        /// <summary>Two bones from a towards b; the middle joint points to side.</summary>
        static Vector3 Bend(Vector3 a, ref Vector3 b, float l1, float l2, Vector3 side)
        {
            Vector3 d = b - a; float l = Mathf.Clamp(d.magnitude, Mathf.Abs(l1 - l2) * 1.03f, (l1 + l2) * 0.9985f); d.Normalize(); b = a + d * l; side -= d * Vector3.Dot(side, d); side.Normalize(); float x = (l * l + l1 * l1 - l2 * l2) / (2f * l); return a + d * x + side * Mathf.Sqrt(Mathf.Max(0f, l1 * l1 - x * x));
        }

        /// <summary>Fills the pose and returns where the pelvis goes, in the model's own space with the floor at zero.</summary>
        public static Vector3 Stand(StanceInfo s, FlyerModel m, Quaternion[] q, float t, float energy = 1f)
        {
            Poses.Clear(q); var B = m.Bind; float e = energy * s.sway, sway = Mathf.Sin(t * 0.9f) * e, slow = Mathf.Sin(t * 0.37f + 1.3f) * e, br = Mathf.Sin(t * 1.9f);
            Quaternion rp = Quaternion.Euler(s.pelvis + new Vector3(0f, slow * 1.6f, sway * 1.3f)); Vector3 pp = B[Actor.Pelvis] + s.hip + new Vector3(sway * 0.010f, 0f, slow * 0.006f);
            // feet first: where they stand decides how high the hips can be
            var ankle = new Vector3[2]; var foot = new Quaternion[2]; float drop = 0f;
            for (int k = 0; k < 2; k++)
            {
                int th = k == 0 ? Actor.ThighL : Actor.ThighR, sh = th + 1, ft = th + 2; Vector3 f = k == 0 ? s.footL : s.footR; float lift = k == 0 ? s.liftL : s.liftR, turn = k == 0 ? -f.z : f.z; foot[k] = Quaternion.Euler(lift, turn, 0f);
                Vector3 toe = new Vector3(0f, -B[ft].y + 0.02f, 0.10f), flat = B[ft] + new Vector3(f.x, 0f, f.y); ankle[k] = flat + Quaternion.Euler(0f, turn, 0f) * toe - foot[k] * toe;
                Vector3 hip = pp + rp * (B[th] - B[0]); float reach = ((B[sh] - B[th]).magnitude + (B[ft] - B[sh]).magnitude) * 0.9975f, dx = hip.x - ankle[k].x, dz = hip.z - ankle[k].z, high = Mathf.Sqrt(Mathf.Max(0.01f, reach * reach - dx * dx - dz * dz)); drop = Mathf.Max(drop, hip.y - ankle[k].y - high);
            }
            pp.y -= drop; q[Actor.Pelvis] = rp;
            for (int k = 0; k < 2; k++)
            {
                int th = k == 0 ? Actor.ThighL : Actor.ThighR, sh = th + 1, ft = th + 2; Vector3 hip = pp + rp * (B[th] - B[0]), goal = ankle[k], front = foot[k] * Vector3.forward; front.y = 0f; front = Vector3.Slerp(Vector3.forward, front.normalized, 0.75f) + rp * Vector3.forward * 0.35f;
                Vector3 knee = Bend(hip, ref goal, (B[sh] - B[th]).magnitude, (B[ft] - B[sh]).magnitude, front); Quaternion rt = Swing((B[sh] - B[th]).normalized, Vector3.forward, (knee - hip).normalized, front), rs = Swing((B[ft] - B[sh]).normalized, Vector3.forward, (goal - knee).normalized, front);
                q[th] = Quaternion.Inverse(rp) * rt; q[sh] = Quaternion.Inverse(rt) * rs; q[ft] = Quaternion.Inverse(rs) * foot[k];
            }
            // the back: breathing lifts the chest, the shoulders balance the hips. Torso and head angles are against the room, not against the hips
            Quaternion rt0 = Quaternion.Euler(s.torso + new Vector3(-br * 1.1f, -slow * 1.2f, -sway * 1.5f)), rh = Quaternion.Euler(s.head + new Vector3(Mathf.Sin(t * 0.7f + 1f) * 1.8f, Mathf.Sin(t * 0.43f) * 6f * e + slow * 3f, sway * 1.4f)); q[Actor.Torso] = Quaternion.Inverse(rp) * rt0; q[Actor.Head] = Quaternion.Inverse(rt0) * rh;
            Vector3 pt = pp + rp * (B[Actor.Torso] - B[0]), ph = pt + rt0 * (B[Actor.Head] - B[Actor.Torso]);
            for (int k = 0; k < 2; k++)
            {
                var a = k == 0 ? s.left : s.right; int u = k == 0 ? Actor.ArmUL : Actor.ArmUR, l = u + 1, h = u + 2; float sg = k == 0 ? -1f : 1f; if (a == null || string.IsNullOrEmpty(a.on)) { Vector3 up = a != null ? a.up : Vector3.zero, low = a != null ? a.low : new Vector3(-14f, 0f, 0f); q[u] = Quaternion.Euler(up + new Vector3(Mathf.Sin(t * 0.9f + k) * 2f * e, 0f, -sg * br * 0.8f)); q[l] = Quaternion.Euler(low + new Vector3(br * 1.5f, 0f, 0f)); continue; }
                Vector3 goal = a.on == "pelvis" ? pp + rp * (a.at - B[0]) : a.on == "head" ? ph + rh * (a.at - B[Actor.Head]) : pt + rt0 * (a.at - B[Actor.Torso]), from = pt + rt0 * (B[u] - B[Actor.Torso]), side = rt0 * a.elbow;
                Vector3 r1 = (B[l] - B[u]).normalized, r2 = (B[h] - B[l]).normalized, r3 = (m.Tip[h] - B[h]).normalized; Vector3 elbow = Bend(from, ref goal, (B[l] - B[u]).magnitude, (B[h] - B[l]).magnitude, side); Quaternion ru = Swing(r1, Vector3.forward, (elbow - from).normalized, -side), rl = Swing(r2, Vector3.forward, (goal - elbow).normalized, -side), rw = rl;
                if (a.fingers.sqrMagnitude > 0.01f)
                {
                    Quaternion on = a.on == "pelvis" ? rp : a.on == "head" ? rh : rt0; rw = Swing(r3, new Vector3(-sg, 0f, 0f), on * a.fingers.normalized, on * a.palm);
                    // the forearm takes over part of the turn, so that the wrist does not wring
                    Quaternion rel = Quaternion.Inverse(rl) * rw; float w = Vector3.Dot(new Vector3(rel.x, rel.y, rel.z), r2), turn = 2f * Mathf.Atan2(w, rel.w) * Mathf.Rad2Deg; if (turn > 180f) turn -= 360f; else if (turn < -180f) turn += 360f; rl = rl * Quaternion.AngleAxis(turn * 0.6f, r2);
                }
                q[u] = Quaternion.Inverse(rt0) * ru; q[l] = Quaternion.Inverse(ru) * rl; q[h] = Quaternion.Inverse(rl) * rw;
            }
            return pp;
        }
    }
}

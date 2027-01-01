// Plays back recorded motion: trains, coasters, the ferris wheel, traffic, walkers.
using UnityEngine;

namespace Ouch
{
    /// <summary>A looping 10 Hz path of positions and rotations.</summary>
    public sealed class Track
    {
        public const float Rate = 10f;
        readonly float[] d; public readonly int Count, Start;
        public Track(Blob b) { Count = b.Int(); Start = b.Int(); d = b.Floats(Count * 7); }
        public float Length { get { return (Count - 1) / Rate; } }
        Vector3 P(int i) { i *= 7; return new Vector3(d[i], d[i + 1], d[i + 2]); }
        Quaternion R(int i) { i = i * 7 + 3; return new Quaternion(d[i], d[i + 1], d[i + 2], d[i + 3]); }

        /// <summary>Pose at a clock time. Returns false when the path jumps (a car re-entering the street).</summary>
        public bool Sample(float clock, out Vector3 pos, out Quaternion rot)
        {
            if (Count < 2) { pos = P(0); rot = R(0); return true; }
            int span = Count - 1; float f = Mathf.Repeat(clock * Rate - Start, span); int i = Mathf.Min((int)f, span - 1); float t = f - i;
            Vector3 b = P(i), c = P(i + 1);
            if ((c - b).sqrMagnitude > 25f) { pos = t < 0.5f ? b : c; rot = t < 0.5f ? R(i) : R(i + 1); return false; }
            Vector3 a = P(i > 0 ? i - 1 : span - 1), e = P(i + 2 <= span ? i + 2 : 1);
            if ((b - a).sqrMagnitude > 25f) a = b; if ((e - c).sqrMagnitude > 25f) e = c;
            float t2 = t * t, t3 = t2 * t;
            pos = 0.5f * ((2f * b) + (c - a) * t + (2f * a - 5f * b + 4f * c - e) * t2 + (3f * b - a - 3f * c + e) * t3);
            rot = Quaternion.Slerp(R(i), R(i + 1), t); return true;
        }
    }

    public sealed class Mover : MonoBehaviour
    {
        public MoverData D { get; private set; }
        public bool Wrecked { get; private set; }
        public Vector3 Velocity { get; private set; }
        LevelWorld world; Track track; Rigidbody body; Renderer rend; Vector3 last; Quaternion lastRot; bool placed; float wreckTime;

        public static Mover Create(LevelWorld w, Transform parent, MoverData d)
        {
            var go = new GameObject(d.name) { layer = Layers.World }; go.transform.SetParent(parent, false);
            var m = go.AddComponent<Mover>(); m.D = d; m.world = w; m.track = w.Tracks[d.track];
            Vector3 p; Quaternion q; m.track.Sample(0f, out p, out q); go.transform.SetPositionAndRotation(p, q); m.last = p; m.lastRot = q;
            if (d.mesh >= 0)
            {
                var vis = new GameObject("mesh"); vis.transform.SetParent(go.transform, false); if (d.scale != null && d.scale.Length == 3) vis.transform.localScale = M.V3(d.scale);
                vis.AddComponent<MeshFilter>().sharedMesh = w.Meshes[d.mesh]; m.rend = vis.AddComponent<MeshRenderer>(); m.rend.sharedMaterials = LevelWorld.Pick(w.PropMats, w.MeshMats[d.mesh]);
            }
            if (d.cols != null && d.cols.Length > 0)
            {
                m.body = go.AddComponent<Rigidbody>(); m.body.isKinematic = true; m.body.interpolation = RigidbodyInterpolation.Interpolate;
                foreach (var c in d.cols) LevelWorld.AddCollider(go.transform, c, Layers.World, false);
            }
            return m;
        }

        void FixedUpdate()
        {
            if (Wrecked) { wreckTime += Time.fixedDeltaTime; return; }
            Vector3 p; Quaternion q; bool smooth = track.Sample(OuchGame.Clock, out p, out q);
            float dt = Time.fixedDeltaTime; Velocity = smooth && placed ? (p - last) / dt : Vector3.zero;
            if (body != null)
            {
                if (smooth && placed) { body.MovePosition(p); body.MoveRotation(q); }
                else { body.position = p; body.rotation = q; transform.SetPositionAndRotation(p, q); }
            }
            else transform.SetPositionAndRotation(p, q);
            last = p; lastRot = q; placed = true;
            if (rend != null && !string.IsNullOrEmpty(D.visTrack))
            {
                int n = D.visTrack.Length, i = (int)Mathf.Repeat(OuchGame.Clock * Track.Rate - track.Start, n); bool on = D.visTrack[Mathf.Clamp(i, 0, n - 1)] == '1';
                if (rend.enabled != on) rend.enabled = on;
            }
        }

        /// <summary>Knock a train car or a ride seat off its rails.</summary>
        public void Derail(Vector3 impulseVelocity)
        {
            if (Wrecked || body == null) return;
            Wrecked = true; wreckTime = 0f; body.isKinematic = false; body.mass = 900f; body.SetVel(Velocity * 0.8f + impulseVelocity); body.angularVelocity = Random.insideUnitSphere * 1.6f;
        }
        public void ResetMover() { if (!Wrecked) return; Wrecked = false; placed = false; body.SetVel(Vector3.zero); body.SetSpin(Vector3.zero); body.isKinematic = true; }
    }
}

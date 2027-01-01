// Chase camera with a sense of drama: loads with the sling, opens up with speed,
// ducks around walls, shakes on impact and circles the wreck at the end.
using UnityEngine;

namespace Ouch
{
    public sealed class CameraRig : MonoBehaviour
    {
        public Camera Cam { get; private set; }
        public float Yaw { get; private set; }
        float shake, punch, fovKick, dist = 6f, clip = 99f, restT, orbitX, orbitY, menuT; Vector3 pos, look, punchDir; float fov = 55f; Vector3 vel;
        public static CameraRig Create(Transform parent)
        {
            var go = new GameObject("Main Camera") { tag = "MainCamera" }; go.transform.SetParent(parent, false); var r = go.AddComponent<CameraRig>(); r.Cam = go.AddComponent<Camera>(); r.Cam.nearClipPlane = 0.12f; r.Cam.farClipPlane = 1100f; r.Cam.clearFlags = CameraClearFlags.SolidColor; r.Cam.backgroundColor = Color.black; r.Cam.allowHDR = true; go.AddComponent<AudioListener>();
            var cull = new float[32]; cull[Layers.Small] = 95f; cull[Layers.Crowd] = 120f; cull[Layers.Debris] = 70f; r.Cam.layerCullDistances = cull; r.Cam.layerCullSpherical = true; r.Cam.cullingMask = ~0; PostLook.Setup(r.Cam); return r;
        }
        public void SetDrawScale(bool low) { var c = Cam.layerCullDistances; c[Layers.Small] = low ? 60f : 95f; c[Layers.Crowd] = low ? 75f : 120f; Cam.layerCullDistances = c; }
        public Vector3 Forward { get { return new Vector3(Mathf.Sin(Yaw), 0f, Mathf.Cos(Yaw)); } }
        public Vector3 Right { get { return new Vector3(Mathf.Cos(Yaw), 0f, -Mathf.Sin(Yaw)); } }
        public void Shake(float a) { shake = Mathf.Max(shake, a); }
        public void Kick(float f) { fovKick = Mathf.Max(fovKick, f); }
        public void Punch(Vector3 from, float amount) { Vector3 d = transform.position - from; punchDir = d.sqrMagnitude > 0.01f ? d.normalized : Vector3.up; punch = Mathf.Max(punch, amount); }
        public void Orbit(Vector2 d) { orbitX += d.x * 0.0045f; orbitY = Mathf.Clamp(orbitY - d.y * 0.003f, -0.35f, 0.9f); }
        static float Aspect { get { return (float)Screen.width / Mathf.Max(1, Screen.height); } }
        static float Fov(LevelDef d) { return Mathf.Lerp(d.fovPortrait, d.fov, Mathf.InverseLerp(0.55f, 1.4f, Aspect)); }

        public void SnapAim(Launcher l, LevelDef d) { orbitX = orbitY = 0f; shake = punch = fovKick = restT = 0f; Yaw = 0f; AimAt(l, d, 0f, 0f, OuchGame.Tune.pitchBase, 1f, true); }
        void AimAt(Launcher l, LevelDef d, float power, float yaw, float pitch, float dt, bool snap)
        {
            Yaw = snap ? yaw : M.Ease(Yaw, yaw * 0.85f + orbitX, 7f, dt); Vector3 f = Forward, o = l.Origin; float lean = pitch - OuchGame.Tune.pitchBase, tall = Mathf.InverseLerp(1.2f, 0.55f, Aspect);
            Vector3 want = o - f * (d.camBack + power * 1.5f + tall * 1.6f) + Vector3.up * (d.camUp - 0.9f + lean * 1.6f + tall * 0.8f + orbitY * 5f), at = o + f * d.camAhead + Vector3.up * (0.2f - d.camDrop + lean * 5.5f); float k = snap ? 1f : 1f - Mathf.Exp(-8f * dt);
            pos = Vector3.Lerp(pos, want, k); look = Vector3.Lerp(look, at, k); fov = Mathf.Lerp(fov, Fov(d) - power * 5f, k); shake = Mathf.Max(shake, power > 0.8f ? (power - 0.8f) * 0.25f : 0f); vel = Vector3.zero;
        }
        public void Aim(Launcher l, LevelDef d, float power, float yaw, float pitch) { AimAt(l, d, power, yaw, pitch, Time.unscaledDeltaTime, false); Finish(Time.unscaledDeltaTime); }

        public void Launched() { dodge = over = overWant = 0f; orbitX = orbitY = 0f; fovKick = 1f; restT = 0f; clip = 99f; dist = Vector3.Distance(pos, look) * 0.6f; }
        /// <summary>Where a ray leaves a box again, or a big number if it misses or only grazes it.</summary>
        static float Leaves(Vector3 o, Vector3 d, float len, float cx, float cy, float cz, float sx, float sy, float sz)
        {
            float a = -1e9f, b = 1e9f; if (!Slab(o.x - cx, d.x, sx * 0.5f, ref a, ref b) || !Slab(o.y - cy, d.y, sy * 0.5f, ref a, ref b) || !Slab(o.z - cz, d.z, sz * 0.5f, ref a, ref b)) return 1e9f; return b < 0.6f || a > len ? 1e9f : b;
        }
        static bool Slab(float o, float d, float h, ref float a, ref float b) { if (Mathf.Abs(d) < 1e-6f) return Mathf.Abs(o) <= h; float t = (-h - o) / d, u = (h - o) / d; if (t > u) { float k = t; t = u; u = k; } a = Mathf.Max(a, t); b = Mathf.Min(b, u); return a <= b; }
        /// <summary>How far the camera may back off before something is in the way. It stops in front of walls. Roofs, trees and rocks are only
        /// drawn from outside, so it may sit inside them, but it must not come out behind them. A ride's own bodywork does not count.</summary>
        static float Room(Vector3 from, Vector3 dir, float len, bool riding)
        {
            var w = OuchGame.I.World; float free = len + 0.2f; if (w != null)
            {
                var q = w.Lens; for (int i = 0; i + 5 < q.Length; i += 6) free = Mathf.Min(free, Leaves(from, dir, len, q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5]));
                foreach (var p in w.Bulky)
                {
                    if (p.Broken) continue; Bounds b = p.Area; Vector3 c = b.center, s = b.size; if (p.BlastOnly) for (int k = 0; k < 3; k++) { float t = 1f - (k + 0.5f) / 3f; free = Mathf.Min(free, Leaves(from, dir, len, c.x, c.y + s.y * (k - 1) / 3f, c.z, s.x * t, s.y / 3f, s.z * t)); }
                    else free = Mathf.Min(free, Leaves(from, dir, len, c.x, c.y, c.z, s.x, s.y, s.z));
                }
            }
            len = Mathf.Max(0.5f, free - 0.2f);
            RaycastHit h; float done = 0f;
            for (int i = 0; i < 4 && done < len; i++)
            {
                if (!Physics.SphereCast(from + dir * done, 0.3f, dir, out h, len - done, Layers.CameraMask, QueryTriggerInteraction.Ignore)) return len;
                if (!riding || h.collider.GetComponentInParent<Mover>() == null) return Mathf.Max(riding ? 1.6f : 0.5f, done + h.distance - 0.1f); done += h.distance + 0.4f;
            }
            return len;
        }
        /// <summary>How much of the flyer shows from a point: head, hips and feet, 0 to 3. Walls hide him, and so do trees and roofs in between.</summary>
        static int Sees(Vector3 cam)
        {
            var h = OuchGame.I.Hero; if (h == null) return 3; int n = 0; RaycastHit hit;
            for (int i = 0; i < 3; i++) { Vector3 p = (i == 0 ? h.HeadPos : i == 1 ? h.Centre : (h.Bones[Actor.FootL].position + h.Bones[Actor.FootR].position) * 0.5f) + Vector3.up * 0.14f; Vector3 d = cam - p; if (!Physics.Raycast(p, d.normalized, out hit, d.magnitude, Layers.CameraMask, QueryTriggerInteraction.Ignore) && !Hidden(p, cam)) n++; }
            return n;
        }
        static bool Hidden(Vector3 p, Vector3 cam)
        {
            var w = OuchGame.I.World; if (w == null) return false; Vector3 d = cam - p; float len = d.magnitude; if (len < 0.01f) return false; d /= len; int run = 0;
            for (float t = 0.45f; t < len - 0.3f; t += 0.2f) { if (!w.Veiled(p + d * t)) run = 0; else if (++run >= 2) return true; }
            return false;
        }
        /// <summary>Wedged into a corner, or something hides the flyer? Then look for the side with the most air and the best view of him and swing round to it.</summary>
        void Dodge(Vector3 anchor, float up, float room, bool riding, bool body)
        {
            float best = Mathf.Min(4.6f, room) + 0.8f + (body ? Sees(pos) * 1.7f : 0f), from = Yaw; for (int i = 0; i < 20; i++)
            {
                // ten directions round the flyer, first at the usual height, then from high up
                int k = i % 10; bool high = i >= 10; float a = (k + 1) / 2 * 0.62f * (k % 2 == 0 ? -1f : 1f), y = from + a, back = high ? dist * 0.4f : dist; Vector3 off = new Vector3(-Mathf.Sin(y) * back, high ? 5f : up, -Mathf.Cos(y) * back), dir = off.normalized;
                float room_ = Room(anchor, dir, off.magnitude, riding), free = Mathf.Min(4.6f, room_) - Mathf.Abs(a) * 0.3f - (high ? 0.7f : 0f); if (body && free + 5.1f > best) free += Sees(anchor + dir * Mathf.Min(off.magnitude, room_)) * 1.7f; if (free > best) { best = free; dodgeYaw = y; dodge = 0.9f; overWant = high ? 1f : 0f; if (Mathf.Abs(a) > 0.1f) drift = a > 0f ? 0.16f : -0.16f; }
            }
        }
        float drift = 0.16f, seeT;
        float dodge, dodgeYaw, dodgeCheck, over, overWant;
        static float Turn(float from, float to) { return Mathf.DeltaAngle(from * Mathf.Rad2Deg, to * Mathf.Rad2Deg) * Mathf.Deg2Rad; }
        public void Chase(Vector3 target, Vector3 v, LevelDef d, bool down, bool wet, float sinceLaunch, bool riding = false)
        {
            float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime * Mathf.Lerp(0.55f, 1f, Time.timeScale)), speed = v.magnitude, flat = M.Flat(v).magnitude; restT = down && speed < 1.6f ? restT + dt : 0f; bool rest = restT > 1.1f;
            if (dodge > 0f) { dodge -= dt; Yaw += Turn(Yaw, dodgeYaw) * (1f - Mathf.Exp(-5f * dt)); }
            else if (flat > 2.2f && !rest) { float want = Mathf.Atan2(v.x, v.z); Yaw += Turn(Yaw, want) * (1f - Mathf.Exp(-Mathf.Lerp(1.1f, 3.4f, M.Smooth(3f, 16f, flat)) * dt)); }
            if (rest && dodge <= 0f) Yaw += dt * drift; if (Mathf.Abs(orbitX) > 0.001f) { Yaw += orbitX; orbitX = 0f; } orbitY = M.Ease(orbitY, 0f, 0.25f, dt);
            float tall = Mathf.InverseLerp(1.2f, 0.55f, Aspect), fast = M.Smooth(14f, 40f, speed), far = (riding ? 2.3f : rest ? 5.4f : 4.15f + fast * 1.35f) * (1f + tall * 0.3f), up = (riding ? 2.9f : rest ? 2.5f : 1.6f + fast * 0.35f) + orbitY * 5f; dist = M.Ease(dist, far, sinceLaunch < 0.5f ? 2.4f : 4.5f, dt);
            Vector3 ahead = Vector3.ClampMagnitude(v * 0.11f, 3.6f), at = target + Vector3.up * 0.35f + ahead; look = M.Ease(look, at, Mathf.Lerp(9f, 24f, fast), dt); over = M.Ease(over, dodge > 0f || rest ? overWant : 0f, 4f, dt); if (dodge <= 0f && !rest) overWant = 0f; Vector3 anchor = target + Vector3.up * 0.5f, off = -Forward * (dist * Mathf.Lerp(1f, 0.4f, over)) + Vector3.up * Mathf.Lerp(up, 5f, over), dir = off.normalized; float len = off.magnitude, hitAt = Room(anchor, dir, len, riding);
            if (hitAt < Mathf.Min(2.4f, len * 0.6f) && sinceLaunch > 0.4f && (dodgeCheck -= dt) <= 0f) { dodgeCheck = 0.2f; Dodge(anchor, up, hitAt, riding, down && !wet && !riding); }
            else if (down && !wet && !riding && speed < 4f && dodge <= 0f && (seeT -= dt) <= 0f) { seeT = 0.35f; if (Sees(pos) < 2) Dodge(anchor, up, hitAt, false, true); }
            clip = hitAt < clip ? hitAt : M.Ease(clip, hitAt, 3f, dt);
            Vector3 wantPos = anchor + dir * Mathf.Min(len, clip); pos = M.Ease(pos, wantPos, sinceLaunch < 0.35f ? 7f : Mathf.Lerp(8f, 30f, fast), dt); if (!wet) pos.y = Mathf.Max(pos.y, 0.35f); Vector3 away = pos - anchor; float gone = away.magnitude; if (gone > 0.6f) { float free = Room(anchor, away / gone, gone, riding); if (free < gone) pos = anchor + away * (free / gone); } fov = M.Ease(fov, Fov(d) + fast * 11f + (riding ? 8f : 0f), 4f, dt); Finish(dt);
        }
        /// <summary>Back to the flyer without a swoop across the level.</summary>
        public void Cut(Vector3 target) { clip = 99f; pos = target - Forward * 4.4f + Vector3.up * 2.2f; look = target; }
        /// <summary>Slow drift around a point, behind the menus.</summary>
        public void Menu(Vector3 centre, float radius, float height, float speed) { float dt = Time.unscaledDeltaTime; menuT += dt * speed; Vector3 want = centre + new Vector3(Mathf.Sin(menuT) * radius, height, Mathf.Cos(menuT) * radius); pos = want; look = centre + Vector3.up * 2f; fov = 58f; Finish(dt); }
        public void Fixed(Vector3 p, Vector3 l, float f, float rate) { float dt = Time.unscaledDeltaTime; pos = rate <= 0f ? p : M.Ease(pos, p, rate, dt); look = rate <= 0f ? l : M.Ease(look, l, rate, dt); fov = rate <= 0f ? f : M.Ease(fov, f, rate, dt); Finish(dt); }

        void Finish(float dt)
        {
            shake = Mathf.Max(0f, shake - dt * (0.9f + shake)); punch = M.Ease(punch, 0f, 9f, dt); fovKick = M.Ease(fovKick, 0f, 4.2f, dt); float t = Time.unscaledTime * 23f, s = Mathf.Min(1.2f, shake); s *= s;
            Vector3 jig = new Vector3(Mathf.PerlinNoise(t, 0f) - 0.5f, Mathf.PerlinNoise(0f, t) - 0.5f, Mathf.PerlinNoise(t, t) - 0.5f) * (s * 0.9f), d = look - pos; if (d.sqrMagnitude < 0.01f) d = Forward;
            transform.SetPositionAndRotation(pos + jig + punchDir * punch, Quaternion.LookRotation(d) * Quaternion.Euler(jig.y * 6f, jig.x * 6f, jig.z * 9f)); Cam.fieldOfView = Mathf.Clamp(fov + fovKick * 7f - punch * 5f, 20f, 100f);
        }
    }
}

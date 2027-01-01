// Records the flight at 30 Hz and plays it back with cinema cameras.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class Replay
    {
        const float Rate = 30f; const int Max = 30 * 45, PropMax = 160; readonly OuchGame g; readonly List<Vector3[]> pos = new List<Vector3[]>(); readonly List<Quaternion[]> rot = new List<Quaternion[]>(); readonly List<int> marks = new List<int>(); readonly Dictionary<Prop, List<Key>> props = new Dictionary<Prop, List<Key>>(); float next, t; bool playing; int cam; float camAt; Vector3 camPos; struct Key { public int f; public Vector3 p; public Quaternion q; }
        public Replay(OuchGame game) { g = game; } public bool Any { get { return pos.Count > 20; } } public bool Playing { get { return playing; } } public float Fraction { get { return pos.Count > 1 ? Mathf.Clamp01(t / (pos.Count - 1)) : 0f; } }
        public void Begin() { pos.Clear(); rot.Clear(); marks.Clear(); props.Clear(); next = 0f; playing = false; }
        public void Mark() { if (pos.Count > 0 && (marks.Count == 0 || pos.Count - marks[marks.Count - 1] > 24)) marks.Add(pos.Count); }
        public void End() { }
        public void Record()
        {
            if (OuchGame.Clock < next || pos.Count >= Max) return; next = OuchGame.Clock + 1f / Rate; var b = g.Hero.Bones; var p = new Vector3[Actor.Core]; var q = new Quaternion[Actor.Core]; for (int i = 0; i < Actor.Core; i++) { p[i] = b[i].position; q[i] = b[i].rotation; } pos.Add(p); rot.Add(q);
            if ((pos.Count & 1) == 0) { Vector3 c = p[0]; int n = 0; foreach (var o in g.World.Props) { if (o.Body == null || o.Body.isKinematic || o.Body.IsSleeping() || o.Moving) continue; if ((o.transform.position - c).sqrMagnitude > 900f) continue; List<Key> k; if (!props.TryGetValue(o, out k)) { if (props.Count >= PropMax) continue; k = new List<Key>(); props[o] = k; } k.Add(new Key { f = pos.Count, p = o.transform.position, q = o.transform.rotation }); if (++n > 60) break; } }
        }
        public void Play() { playing = true; t = 0f; cam = 0; camAt = -9f; if (g.Hero.Limp) g.Hero.GoStiff(); OuchGame.SetTime(1f); g.Hud.ReplayBar(true); }
        public void Stop() { if (!playing) return; playing = false; if (g.Hero != null && g.Hero.Face != null) g.Hero.Face.Rush = Vector3.zero; g.Hud.ReplayBar(false); }
        public void Finish() { Stop(); g.ReplayDone(); }
        public void Tick()
        {
            if (!playing || pos.Count < 2) { if (playing) Finish(); return; } int near = 999; foreach (int m in marks) near = Mathf.Min(near, Mathf.Abs(m - (int)t)); float speed = near < 7 ? 0.18f : near < 16 ? 0.45f : 1f; int was = (int)t; t += Time.unscaledDeltaTime * Rate * speed; if (g.Hero.Face != null) foreach (int m in marks) if (m > was && m <= (int)t) g.Hero.Face.Hit(1.4f); if (t >= pos.Count - 1) { Finish(); return; } int i = (int)t; float f = t - i; var b = g.Hero.Bones;
            for (int k = 0; k < Actor.Core; k++) b[k].SetPositionAndRotation(Vector3.Lerp(pos[i][k], pos[i + 1][k], f), Quaternion.Slerp(rot[i][k], rot[i + 1][k], f));
            foreach (var kv in props) { if (kv.Key == null) continue; var l = kv.Value; int j = l.FindLastIndex(x => x.f <= i); if (j < 0) j = 0; var a = l[j]; var z = l[Mathf.Min(j + 1, l.Count - 1)]; float w = z.f > a.f ? Mathf.Clamp01((t - a.f) / (z.f - a.f)) : 1f; kv.Key.transform.SetPositionAndRotation(Vector3.Lerp(a.p, z.p, w), Quaternion.Slerp(a.q, z.q, w)); }
            Vector3 c = Vector3.Lerp(pos[i][0], pos[i + 1][0], f), v = (pos[Mathf.Min(i + 4, pos.Count - 1)][0] - pos[i][0]) * (Rate / 4f), dir = M.Flat(v).sqrMagnitude > 0.5f ? M.Flat(v).normalized : Vector3.forward, side = Vector3.Cross(Vector3.up, dir); if (g.Hero.Face != null) g.Hero.Face.Rush = v;
            bool cut = camAt < 0f || Time.unscaledTime - camAt > 2.6f || (c - camPos).magnitude > 26f; if (cut) { cam = (cam + 1) % 4; camAt = Time.unscaledTime; int ahead = Mathf.Min(pos.Count - 1, i + 22); Vector3 a = pos[ahead][0]; camPos = cam == 0 ? a + side * 5f + Vector3.up * 0.8f : cam == 1 ? a + dir * 6f + Vector3.up * 2.5f : cam == 2 ? c - dir * 4f + Vector3.up * 1.6f + side * 1.5f : a - side * 7f + Vector3.up * 5f; RaycastHit h; Vector3 d = camPos - a; if (Physics.Raycast(a + Vector3.up * 0.4f, d.normalized, out h, d.magnitude, Layers.CameraMask, QueryTriggerInteraction.Ignore)) camPos = h.point - d.normalized * 0.4f; camPos.y = Mathf.Max(0.5f, camPos.y); }
            if (cam == 2) camPos = M.Ease(camPos, c - dir * 4f + Vector3.up * 1.6f + side * 1.5f, 6f, Time.unscaledDeltaTime); g.Rig.Fixed(camPos, c + Vector3.up * 0.2f, near < 16 ? 34f : 48f, cut ? 0f : 9f); g.Hud.ReplayAt(Fraction, speed < 0.9f);
        }
    }
}

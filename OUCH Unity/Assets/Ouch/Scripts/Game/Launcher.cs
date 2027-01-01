// The OUCH! launch rig: turntable, sliding carriage, rubber bands and the aiming arc.
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public sealed class Launcher : MonoBehaviour
    {
        const float DeckY = 1.77f, Travel = 1.05f; static MeshPack pack; Transform yoke, carriage; readonly Transform[] band = new Transform[2]; Transform[] dots; Transform marker; Material dotMat, ringMat; float load, loadVel, yaw; bool released;
        public Vector3 Origin { get; private set; }
        public float Load { get { return load; } }
        float BaseY { get { return Origin.y - 2.6f; } }

        public static Launcher Create(Transform parent)
        {
            var go = new GameObject("Launcher"); go.transform.SetParent(parent, false); var l = go.AddComponent<Launcher>(); if (pack == null || !pack.Alive) pack = MeshPack.Load("Ouch/Levels/sling_mesh");
            l.yoke = new GameObject("Yoke").transform; l.carriage = new GameObject("Carriage").transform;
            if (pack != null) { pack.Spawn(pack.Find("base"), go.transform, "Base", true, Layers.World); Destroy(l.yoke.gameObject); Destroy(l.carriage.gameObject); l.yoke = pack.Spawn(pack.Find("yoke"), go.transform, "Yoke", true, Layers.World).transform; l.carriage = pack.Spawn(pack.Find("carriage"), l.yoke, "Carriage", true, Layers.World).transform; }
            else { l.yoke.SetParent(go.transform, false); l.carriage.SetParent(l.yoke, false); }
            l.yoke.localPosition = new Vector3(0f, 0f, -0.4f); l.carriage.localPosition = new Vector3(0f, DeckY, 0f);
            var rubber = new Material(Assets.Shader("World")) { name = "Rubber" }; rubber.SetFloat("_Dynamic", 1f); rubber.SetColor("_Tint", new Color(0.75f, 0.09f, 0.05f));
            for (int i = 0; i < 2; i++) { var b = new GameObject("Band"); b.transform.SetParent(l.yoke, false); b.AddComponent<MeshFilter>().sharedMesh = Assets.Cube; b.AddComponent<MeshRenderer>().sharedMaterial = rubber; l.band[i] = b.transform; }
            l.dotMat = new Material(Assets.Shader("Particle")); l.dotMat.SetTexture("_MainTex", Assets.Tex("Fx/chevron")); l.dotMat.SetFloat("_Add", 1f); l.ringMat = new Material(Assets.Shader("Particle")); l.ringMat.SetTexture("_MainTex", Assets.Tex("Fx/target")); l.ringMat.SetFloat("_Add", 1f);
            l.dots = new Transform[30]; for (int i = 0; i < l.dots.Length; i++) l.dots[i] = l.Sprite("dot", l.dotMat); l.marker = l.Sprite("marker", l.ringMat); l.ShowArc(false); return l;
        }
        Transform Sprite(string n, Material m) { var g = new GameObject(n) { layer = Layers.Zone }; g.transform.SetParent(transform.parent, false); g.AddComponent<MeshFilter>().sharedMesh = Assets.Quad; var r = g.AddComponent<MeshRenderer>(); r.sharedMaterial = m; r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; return g.transform; }

        public void Place(Vector3 origin) { Origin = origin; transform.position = new Vector3(origin.x, BaseY, origin.z + 0.4f); released = false; load = loadVel = yaw = 0f; Apply(); }
        /// <summary>Where the flyer's hips sit for this pull.</summary>
        public Vector3 Pouch(float power, float yawR, float pitch) { var t = OuchGame.Tune; return Origin + new Vector3(-Mathf.Sin(yawR), 0f, -Mathf.Cos(yawR)) * (power * t.pouchPull) + Vector3.up * ((pitch - t.pitchBase) * 0.25f); }
        public float Deck { get { return BaseY + DeckY; } }

        public void Aim(float power, float yawR) { load = power; yaw = yawR; released = false; Apply(); }
        public void Release() { released = true; loadVel = -26f; }
        void Update() { if (!released) return; float k = 420f, d = 11f; loadVel += (-load * k - loadVel * d) * Time.deltaTime; load += loadVel * Time.deltaTime; if (Mathf.Abs(load) < 0.002f && Mathf.Abs(loadVel) < 0.02f) { load = 0f; released = false; } Apply(); }
        void Apply()
        {
            yoke.localRotation = Quaternion.Euler(0f, yaw * Mathf.Rad2Deg, 0f); carriage.localPosition = new Vector3(0f, DeckY, -load * Travel);
            for (int i = 0; i < 2; i++)
            {
                float s = i == 0 ? -1f : 1f; Vector3 a = new Vector3(s * 0.94f, 3.04f, 0.17f), b = new Vector3(s * 0.4f, DeckY + 0.86f, -0.28f - load * Travel); Vector3 d = b - a; band[i].localPosition = (a + b) * 0.5f; band[i].localRotation = Quaternion.LookRotation(d); float thin = Mathf.Lerp(1f, 0.6f, Mathf.Clamp01(load)); band[i].localScale = new Vector3(0.035f * thin, 0.1f * thin, d.magnitude);
            }
        }

        public void ShowArcIfHidden() { if (!marker.gameObject.activeSelf) marker.gameObject.SetActive(true); }
        public void ShowArc(bool on) { foreach (var d in dots) d.gameObject.SetActive(on); marker.gameObject.SetActive(on); }
        /// <summary>Draws the path the body will really take, with the same gravity and drag.</summary>
        public Vector3 DrawArc(Vector3 from, Vector3 vel, float drag, Transform cam, float power)
        {
            var t = OuchGame.Tune; const float dt = 0.02f; Vector3 p = from, v = vel, land = from; float gap = Mathf.Lerp(0.8f, 3.1f, power), walked = 0f, next = 1.8f, clock = Time.unscaledTime * 2.2f; int n = 0; Vector3 normal = Vector3.up; bool hit = false; next += Mathf.Repeat(clock, 1f) * gap;
            for (int i = 0; i < 520 && !hit; i++)
            {
                Vector3 q = p; v += Vector3.up * (t.gravity * dt); v *= 1f / (1f + drag * dt); p += v * dt; Vector3 d = p - q; float len = d.magnitude; RaycastHit h; if (i > 6 && Physics.Raycast(q, d / len, out h, len, 1 << Layers.World, QueryTriggerInteraction.Ignore)) { hit = true; land = h.point; normal = h.normal; }
                while (n < dots.Length && walked + len >= next) { Vector3 at = Vector3.Lerp(q, p, (next - walked) / len); var o = dots[n]; float far = Vector3.Distance(at, cam.position), size = Mathf.Clamp(far * 0.022f, 0.12f, 0.75f) * M.Smooth(3f, 9f, far); o.position = at; Vector3 f = (at - cam.position).normalized, u = d / len; if (Vector3.Cross(f, u).sqrMagnitude < 1e-4f) u = Vector3.up; o.rotation = Quaternion.LookRotation(f, u); o.localScale = Vector3.one * size; if (!o.gameObject.activeSelf) o.gameObject.SetActive(true); n++; next += gap; }
                walked += len; if (!hit) land = p; if (p.y < -6f) break;
            }
            for (int i = n; i < dots.Length; i++) if (dots[i].gameObject.activeSelf) dots[i].gameObject.SetActive(false);
            marker.gameObject.SetActive(hit); marker.position = land + normal * 0.06f; marker.rotation = Quaternion.LookRotation(-normal) * Quaternion.Euler(0f, 0f, Time.unscaledTime * 50f); marker.localScale = Vector3.one * (Mathf.Clamp(Vector3.Distance(land, cam.position) * 0.045f, 1.2f, 5.5f) * (1f + 0.07f * Mathf.Sin(Time.unscaledTime * 6f)));
            Color c = Color.Lerp(M.Hex(0x7df0c6), Color.Lerp(M.Hex(0xffd75e), M.Hex(0xff4d5e), M.Smooth(0.6f, 1f, power)), M.Smooth(0.1f, 0.6f, power)); dotMat.SetColor("_Tint", c * 1.5f); ringMat.SetColor("_Tint", c * 1.5f); return land;
        }
        void OnDestroy() { if (dots != null) foreach (var d in dots) if (d != null) Destroy(d.gameObject); if (marker != null) Destroy(marker.gameObject); }
    }
}

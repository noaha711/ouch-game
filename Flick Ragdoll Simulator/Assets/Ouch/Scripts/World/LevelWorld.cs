// Builds a playable level from its data files: baked scenery, colliders, props,
// people, traffic and rides.
using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public sealed class LevelWorld : MonoBehaviour
    {
        public string Id { get; private set; }
        public EnvData Env { get; private set; }
        public LevelDef Def { get; private set; }
        public readonly List<Prop> Props = new List<Prop>(); public readonly List<Collider> Fixed = new List<Collider>();
        public readonly List<Npc> Npcs = new List<Npc>();
        public readonly List<Mover> Movers = new List<Mover>();
        public Zones Zones { get; private set; } public SetPieces Pieces { get; private set; }
        public Extras Extras { get; private set; }
        public MeshPack Pack { get; private set; }
        public Mesh[] Meshes { get { return Pack.Meshes; } }
        public int[][] MeshMats { get { return Pack.Mats; } }
        /// <summary>Props big enough to swallow the camera, and boxes (centre, size) in scenery that can be seen but not touched.</summary>
        public readonly List<Prop> Bulky = new List<Prop>(); public float[] Lens = new float[0];
        byte[] veil; readonly float[] veilAt = new float[4]; readonly int[] veilN = new int[3];
        /// <summary>Is any scenery drawn at this spot? A coarse grid of the lowest five metres that knows benches, trees and signs without colliders too.</summary>
        public bool Veiled(Vector3 p)
        {
            if (veil == null) return false; int x = Mathf.FloorToInt((p.x - veilAt[0]) / veilAt[3]), y = Mathf.FloorToInt((p.y - veilAt[1]) / veilAt[3]), z = Mathf.FloorToInt((p.z - veilAt[2]) / veilAt[3]);
            if (x < 0 || y < 0 || z < 0 || x >= veilN[0] || y >= veilN[1] || z >= veilN[2]) return false; int i = x + veilN[0] * (y + veilN[1] * z); return (veil[28 + (i >> 3)] >> (i & 7) & 1) != 0;
        }
        public Material[] PropMats { get { return Pack.Dynamic; } }
        public Track[] Tracks { get; private set; }
        public Transform PropRoot { get; private set; }
        Texture3D probeUp, probeDown; readonly List<UnityEngine.Object> owned = new List<UnityEngine.Object>();
        Light sun;


        public static IEnumerator Build(string id, Action<LevelWorld> done, Action<float> progress)
        {
            var go = new GameObject("Level " + id); var w = go.AddComponent<LevelWorld>(); w.Id = id; w.Def = LevelDef.Get(id);
            yield return w.Load(progress);
            done(w);
        }

        IEnumerator Load(Action<float> progress)
        {
            progress(0.02f);
            var jsonAsset = Resources.Load<TextAsset>("Ouch/Levels/" + Id); var blobAsset = Resources.Load<TextAsset>("Ouch/Levels/" + Id + "_mesh");
            if (jsonAsset == null || blobAsset == null) { Debug.LogError("[OUCH] Level files missing for " + Id); yield break; }
            var data = JsonUtility.FromJson<LevelData>(jsonAsset.text); Env = data.env;
            var blob = new Blob(blobAsset.bytes); Resources.UnloadAsset(blobAsset);
            if (!blob.Magic("OUCHLVL2")) { Debug.LogError("[OUCH] Level file is damaged: " + Id); yield break; }
            yield return null;

            Pack = new MeshPack(); Pack.Header(blob); progress(0.2f); yield return null;
            while (!Pack.More(blob, 60)) { progress(0.2f + 0.4f * Pack.Progress); yield return null; }
            int tn = blob.Int(); Tracks = new Track[tn]; for (int i = 0; i < tn; i++) Tracks[i] = new Track(blob);
            ReadProbes(blob);
            progress(0.62f); yield return null;

            ApplyEnvironment();
            // scenery
            var scenery = new GameObject("Scenery").transform; scenery.SetParent(transform, false);
            foreach (var s in data.statics)
            {
                var go = new GameObject(Meshes[s.mesh].name) { layer = s.far != 0 ? Layers.Far : Layers.World, isStatic = false }; go.transform.SetParent(scenery, false);
                go.AddComponent<MeshFilter>().sharedMesh = Meshes[s.mesh]; var r = go.AddComponent<MeshRenderer>(); r.sharedMaterials = Pick(Pack.Static, MeshMats[s.mesh]);
                r.shadowCastingMode = s.far == 0 && s.op != 0 ? ShadowCastingMode.On : ShadowCastingMode.Off; r.receiveShadows = s.far == 0;
                r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off;
            }
            progress(0.68f); yield return null;
            // solid world
            var solid = new GameObject("Colliders").transform; solid.SetParent(transform, false); int k = 0;
            Edges.Clear(); foreach (var c in Solid(data.cols)) { var made = AddCollider(solid, c, Layers.World, false); Fixed.Add(made); if (c.s[1] > 300f) Edges.Add(new Edge { col = made, c = c }); if ((++k & 1023) == 0) yield return null; } SetEdges();
            Lens = data.lens ?? new float[0];
            var hide = Resources.Load<TextAsset>("Ouch/Levels/" + Id + "_veil"); if (hide != null) { veil = hide.bytes; for (int i = 0; i < 4; i++) veilAt[i] = BitConverter.ToSingle(veil, i * 4); for (int i = 0; i < 3; i++) veilN[i] = BitConverter.ToInt32(veil, 16 + i * 4); Resources.UnloadAsset(hide); }
            progress(0.76f); yield return null;
            // props
            PropRoot = new GameObject("Props").transform; PropRoot.SetParent(transform, false); k = 0;
            foreach (var p in data.props) { var made = Prop.Create(this, p); Props.Add(made); if (p.type == "castle" || p.type == "truck") Bulky.Add(made); if ((++k & 127) == 0) { progress(0.76f + 0.12f * k / data.props.Length); yield return null; } }
            // rides, trains and anything else on rails
            var rides = new GameObject("Rides").transform; rides.SetParent(transform, false);
            foreach (var m in data.movers) Movers.Add(Mover.Create(this, rides, m));
            progress(0.9f); yield return null;
            // people
            var crowd = new GameObject("Crowd").transform; crowd.SetParent(transform, false); k = 0;
            foreach (var c in data.npcs) { var npc = Npc.Create(this, crowd, c, k); if (npc != null) Npcs.Add(npc); if ((++k & 15) == 0) { progress(0.9f + 0.09f * k / data.npcs.Length); yield return null; } }
            Zones = gameObject.AddComponent<Zones>(); Zones.Init(this); Extras = gameObject.AddComponent<Extras>(); Extras.Init(this); Pieces = gameObject.AddComponent<SetPieces>(); Pieces.Init(this);
            Sky.Create(transform, Env, data.sprites);
            Resources.UnloadAsset(jsonAsset);
            Physics.SyncTransforms();
            progress(1f);
        }

        public static Material[] Pick(Material[] from, int[] idx) { return MeshPack.Pick(from, idx); }

        void ReadProbes(Blob b)
        {
            int nx = b.Int(), ny = b.Int(), nz = b.Int(); Vector3 o = b.Vec3(), cell = b.Vec3(); int len = b.Int();
            probeUp = Volume(nx, ny, nz, b.Bytes(len)); probeDown = Volume(nx, ny, nz, b.Bytes(len));
            Shader.SetGlobalTexture("_OuchProbeUp", probeUp); Shader.SetGlobalTexture("_OuchProbeDown", probeDown);
            Vector3 size = new Vector3(cell.x * nx, cell.y * ny, cell.z * nz), min = o - cell * 0.5f;
            Shader.SetGlobalVector("_OuchProbeMin", min); Shader.SetGlobalVector("_OuchProbeInv", new Vector4(1f / size.x, 1f / size.y, 1f / size.z, 1f));
        }
        Texture3D Volume(int x, int y, int z, byte[] data)
        {
            var t = new Texture3D(x, y, z, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear, name = "OuchProbes" };
            t.SetPixelData(data, 0); t.Apply(false, true); owned.Add(t); return t;
        }

        void ApplyEnvironment()
        {
            var e = Env; Vector3 toSun = M.V3(e.sun).normalized;
            sun = new GameObject("Sun").AddComponent<Light>(); sun.transform.SetParent(transform, false); sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.LookRotation(-toSun); sun.shadows = LightShadows.Soft; sun.shadowStrength = 1f; sun.shadowBias = 0.05f; sun.shadowNormalBias = 0.4f;
            float peak = Mathf.Max(e.sunCol[0], Mathf.Max(e.sunCol[1], e.sunCol[2]));
            sun.color = new Color(e.sunCol[0] / peak, e.sunCol[1] / peak, e.sunCol[2] / peak).gamma; sun.intensity = peak;
            RenderSettings.sun = sun; RenderSettings.fog = false; RenderSettings.ambientMode = AmbientMode.Flat; RenderSettings.ambientLight = M.C(e.hor).gamma;
            RenderSettings.skybox = null; RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
            Shader.SetGlobalVector("_OuchZenith", M.C(e.zen)); Shader.SetGlobalVector("_OuchHorizon", M.C(e.hor)); Shader.SetGlobalVector("_OuchGround", M.C(e.gnd));
            Shader.SetGlobalVector("_OuchSunCol", new Vector4(e.sunCol[0], e.sunCol[1], e.sunCol[2], 1f)); Shader.SetGlobalVector("_OuchSunDir", toSun);
            Shader.SetGlobalVector("_OuchFog", new Vector4(e.fogN, 1f / Mathf.Max(1f, e.fogF - e.fogN), 0f, 0f)); Shader.SetGlobalVector("_OuchFogCol", M.C(e.fog));
            Shader.SetGlobalFloat("_OuchNight", e.night); Shader.SetGlobalFloat("_OuchExpo", e.expo); Shader.SetGlobalFloat("_OuchBounce", e.night != 0 ? 1.15f : 1.3f); Shader.SetGlobalFloat("_OuchStudio", 0f);
            Shader.SetGlobalTexture("_OuchDetail", Assets.Tex("Fx/detail")); Shader.SetGlobalTexture("_OuchRipple", Assets.Tex("Fx/ripple"));
        }

        /// <summary>All solid boxes of the level. A file "<level>_fronts" adds the houses along its edge, moves the invisible walls behind them and sets the new limits.</summary>
        IEnumerable<ColData> Solid(ColData[] own)
        {
            var file = Resources.Load<TextAsset>("Ouch/Levels/" + Id + "_fronts"); var more = file != null ? JsonUtility.FromJson<FrontData>(file.text) : null; if (file != null) Resources.UnloadAsset(file);
            if (more == null || more.cols == null || more.cols.Length == 0) return own;
            if (more.field != null && more.field.Length == 4) Env.field = more.field; var all = new List<ColData>(own.Length + more.cols.Length); foreach (var c in own) if (c.s[1] <= 300f) all.Add(c); all.AddRange(more.cols); return all;
        }

        // The level ends at invisible walls, 400 m high. A flyer may not crash into them or hold on to them: the air
        // in front of them slows him down softly, so that he never seems to hit something that nobody can see.
        sealed class Edge { public Collider col; public ColData c; public Vector3 at, n, along; public float half; }
        readonly List<Edge> Edges = new List<Edge>();
        void SetEdges()
        {
            Vector3 mid = Vector3.zero; foreach (var e in Edges) mid += new Vector3(e.c.p[0], 0f, e.c.p[2]) / Edges.Count;
            foreach (var e in Edges) { Quaternion q = M.Q(e.c.q); bool thinX = e.c.s[0] < e.c.s[2]; e.n = q * (thinX ? Vector3.right : Vector3.forward); e.along = q * (thinX ? Vector3.forward : Vector3.right); e.half = (thinX ? e.c.s[2] : e.c.s[0]) * 0.5f; Vector3 c = new Vector3(e.c.p[0], 0f, e.c.p[2]); if (Vector3.Dot(mid - c, e.n) < 0f) e.n = -e.n; e.at = c + e.n * ((thinX ? e.c.s[0] : e.c.s[2]) * 0.5f); }
        }
        /// <summary>Is this one of the invisible walls around the level?</summary>
        public bool IsEdge(Collider c) { for (int i = 0; i < Edges.Count; i++) if (Edges[i].col == c) return true; return false; }
        /// <summary>The push (per second) that stops a flyer softly before the end of the level.</summary>
        public Vector3 Cushion(Vector3 p, Vector3 v)
        {
            Vector3 push = Vector3.zero;
            for (int i = 0; i < Edges.Count; i++)
            {
                var e = Edges[i]; Vector3 d = new Vector3(p.x - e.at.x, 0f, p.z - e.at.z); float away = Vector3.Dot(d, e.n), toward = -Vector3.Dot(v, e.n); if (toward <= 0f || away > 14f || away < -1f || Mathf.Abs(Vector3.Dot(d, e.along)) > e.half + 1.5f) continue;
                float need = toward * toward / (2f * Mathf.Max(away - 0.9f, 0.3f)); if (need > 14f) push += e.n * Mathf.Min(need, 400f);
            }
            return push;
        }

        public static Collider AddCollider(Transform parent, ColData c, int layer, bool lowFriction)
        {
            var go = new GameObject("c") { layer = layer }; var t = go.transform; t.SetParent(parent, false); t.localPosition = M.V3(c.p); t.localRotation = M.Q(c.q);
            Vector3 s = M.V3(c.s); Collider col;
            if (c.t == 1) { var sp = go.AddComponent<SphereCollider>(); sp.radius = s.x * 0.5f; col = sp; }
            else if (c.t == 3) { var cp = go.AddComponent<CapsuleCollider>(); cp.radius = s.x * 0.5f; cp.height = s.y + s.x; col = cp; }
            else if (c.t == 2) { var mc = go.AddComponent<MeshCollider>(); mc.convex = true; mc.sharedMesh = Assets.Cylinder; t.localScale = s; col = mc; }
            else { var bx = go.AddComponent<BoxCollider>(); bx.size = s; col = bx; }
            if (c.sensor != 0) col.isTrigger = true; else Compat.Surface(col, c.fr, c.re, lowFriction);
            return col;
        }

        /// <summary>Put every prop, person and ride back where the level started.</summary>
        public void ResetAll()
        {
            for (int i = 0; i < Props.Count; i++) Props[i].ResetProp();
            for (int i = 0; i < Npcs.Count; i++) Npcs[i].ResetNpc();
            Zones.ResetZones(); Extras.ResetAll(); Pieces.ResetAll();
        }

        public bool Outside(Vector3 p)
        {
            if (Def.circle > 0f) { float dx = p.x - Def.centre.x, dz = p.z - Def.centre.z; return dx * dx + dz * dz > (Def.circle + 3f) * (Def.circle + 3f); }
            var f = Env.field; return p.x < f[0] || p.x > f[1] || p.z < f[2] || p.z > f[3];
        }

        void OnDestroy() { for (int i = 0; i < owned.Count; i++) if (owned[i] != null) Destroy(owned[i]); owned.Clear(); if (Pack != null) Pack.Dispose(); }
    }

    /// <summary>Things that differ per level but are not art: sling position, camera, throw strength.</summary>
    public sealed class LevelDef
    {
        public string id, name, tagline, tag; public Color accent; public float photoX = 0.5f; public Vector3 sling; public float throwScale, airDrag, circle; public Vector3 centre;
        public float camBack, camUp, camAhead, camDrop, fov, fovPortrait; public int price; public string[] music; public string ambience; public string[] tiers; public int[] tierAt;

        static readonly LevelDef[] all =
        {
            new LevelDef { id = "downtown", name = "URBAN JUNGLE", tag = "STREET", accent = M.Hex(0xffb02e), tagline = "Crates, shopfronts and an elevated train, all in one block.", sling = new Vector3(0f, 2.6f, -10.5f), throwScale = 1f, airDrag = 0.2f,
                camBack = 7.0f, camUp = 3.9f, camAhead = 11f, camDrop = 0.25f, fov = 57f, fovPortrait = 70f, price = 0, ambience = "ambience/amb_city_traffic",
                tiers = new[] { "SIX FIGURE SLAM", "MAYHEM MACHINE", "CITY WRECKER", "LEGENDARY RUN" }, tierAt = new[] { 100000, 250000, 500000, 1000000 } },
            new LevelDef { id = "waterpark", name = "SPLASH WORLD", tag = "WATER PARK", accent = M.Hex(0x37b6e8), tagline = "Slide towers, a lazy river and a wave pool that never stops.", sling = new Vector3(0f, 2.6f, -10.5f), throwScale = 1.25f, airDrag = 0.05f,
                camBack = 7.2f, camUp = 2.8f, camAhead = 6f, camDrop = 0f, fov = 55f, fovPortrait = 70f, price = 80000, ambience = "ambience/amb_pool",
                tiers = new[] { "PARK WIPEOUT", "SPLASH MACHINE", "WAVE WRECKER", "LEGENDARY PARK RUN" }, tierAt = new[] { 90000, 220000, 450000, 900000 } },
            new LevelDef { id = "themepark", name = "THEME PARK", tag = "AMUSEMENT PARK", accent = M.Hex(0xff9f43), photoX = 0.6f, tagline = "A moonlit castle, a looping coaster and a midway full of lights.", sling = new Vector3(0f, 14f, -26f), throwScale = 1.35f, airDrag = 0.2f, circle = 114f, centre = new Vector3(0f, 0f, 80f),
                camBack = 6.4f, camUp = 2.3f, camAhead = 17f, camDrop = 1.45f, fov = 62f, fovPortrait = 74f, price = 80000, ambience = "wp/wp_crowd_01",
                tiers = new[] { "MIDWAY MAYHEM", "RIDE WRECKER", "PARK PANIC", "LEGENDARY RUN" }, tierAt = new[] { 95000, 240000, 480000, 950000 } },
        };
        public static LevelDef[] All { get { return all; } }
        public static LevelDef Get(string id) { foreach (var d in all) if (d.id == id) return d; return all[0]; }
    }
}

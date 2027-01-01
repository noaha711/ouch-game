// A bundle of textures, materials and meshes from one binary file. Levels, the
// slingshot and the flying extras all use it.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class MeshPack
    {
        public Texture2D[] Textures; public Material[] Static, Dynamic; public Mesh[] Meshes; public int[][] Mats; int read;
        readonly List<Object> owned = new List<Object>(); readonly Dictionary<string, int> names = new Dictionary<string, int>();
        static readonly int IdMain = Shader.PropertyToID("_MainTex"), IdNorm = Shader.PropertyToID("_NormalTex"), IdNormK = Shader.PropertyToID("_NormalStrength"), IdDyn = Shader.PropertyToID("_Dynamic"), IdCut = Shader.PropertyToID("_Cutoff"), IdTile = Shader.PropertyToID("_Tiled"), IdCull = Shader.PropertyToID("_Cull");

        public void Header(Blob b)
        {
            int nt = b.Int(); Textures = new Texture2D[nt]; var norm = new Texture2D[nt];
            for (int i = 0; i < nt; i++) { string n = b.Str(); Textures[i] = Resources.Load<Texture2D>("Ouch/Levels/Tex/" + n); norm[i] = Resources.Load<Texture2D>("Ouch/Levels/Tex/" + n + "_n"); }
            int nm = b.Int(); Static = new Material[nm]; Dynamic = new Material[nm];
            for (int i = 0; i < nm; i++) { int cls = b.Int(), tex = b.Int(), two = b.Int(), tile = b.Int(); Static[i] = Make(cls, Textures[tex], norm[tex], two != 0, tile != 0, false); Dynamic[i] = Make(cls, Textures[tex], norm[tex], two != 0, tile != 0, true); }
            int n2 = b.Int(); Meshes = new Mesh[n2]; Mats = new int[n2][]; read = 0;
        }
        /// <summary>Read up to count meshes; true when all are in.</summary>
        public bool More(Blob b, int count)
        {
            for (int i = 0; i < count && read < Meshes.Length; i++, read++) { Meshes[read] = b.ReadMesh(out Mats[read]); owned.Add(Meshes[read]); names[Meshes[read].name] = read; }
            return read >= Meshes.Length;
        }
        /// <summary>False once the editor has thrown the meshes away between two plays.</summary>
        public bool Alive { get { return Meshes != null && Meshes.Length > 0 && Meshes[0] != null; } }
        public float Progress { get { return Meshes == null || Meshes.Length == 0 ? 1f : (float)read / Meshes.Length; } }
        public int Find(string name) { int i; return names.TryGetValue(name, out i) ? i : -1; }
        public static MeshPack Load(string path)
        {
            var a = Resources.Load<TextAsset>(path); if (a == null) return null; var b = new Blob(a.bytes); Resources.UnloadAsset(a); if (!b.Magic("OUCHLVL2")) return null; var p = new MeshPack(); p.Header(b); p.More(b, int.MaxValue); return p;
        }
        Material Make(int cls, Texture2D tex, Texture2D normal, bool two, bool tiled, bool dynamic)
        {
            string shader = cls == 1 ? "Cutout" : cls == 2 ? "Glass" : cls == 3 ? "Glow" : cls == 4 ? "Water" : "World"; var m = new Material(Assets.Shader(shader)) { name = shader + (tex != null ? " " + tex.name : "") };
            m.SetTexture(IdMain, tex); m.SetFloat(IdDyn, dynamic ? 1f : 0f); m.SetFloat(IdTile, tiled ? 1f : 0f); if (normal != null) { m.SetTexture(IdNorm, normal); m.SetFloat(IdNormK, 1f); }
            if (cls == 1) { m.SetFloat(IdCut, 0.5f); m.renderQueue = 2450; }
            m.SetFloat(IdCull, two ? 0f : 2f); owned.Add(m); return m;
        }
        public GameObject Spawn(int mesh, Transform parent, string name, bool dynamic, int layer)
        {
            var go = new GameObject(name) { layer = layer }; go.transform.SetParent(parent, false); if (mesh < 0) return go; go.AddComponent<MeshFilter>().sharedMesh = Meshes[mesh]; var r = go.AddComponent<MeshRenderer>(); r.sharedMaterials = Pick(dynamic ? Dynamic : Static, Mats[mesh]);
            r.lightProbeUsage = UnityEngine.Rendering.LightProbeUsage.Off; r.reflectionProbeUsage = UnityEngine.Rendering.ReflectionProbeUsage.Off; return go;
        }
        public static Material[] Pick(Material[] from, int[] idx) { var r = new Material[idx.Length]; for (int i = 0; i < idx.Length; i++) r[i] = from[idx[i]]; return r; }
        public void Dispose() { foreach (var o in owned) if (o != null) Object.Destroy(o); owned.Clear(); }
    }
}

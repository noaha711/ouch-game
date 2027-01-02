// The roster and the skinned models behind it.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    [Serializable] public class FlightMoves { public float spread = 1f, lift, elbowBend, knee, armSwing, legKick, flutter = 1f, sweep, spin = 1f, asymL, asymR, legLift, legSpread = 1f, headUp; }
    [Serializable] public class ImpactMoves { public float curl = 1f, arm = 1f, leg = 1f, head = 1f, twist = 1f, tumble = 1f, bias; }
    [Serializable] public class LandingMoves { public float flop = 0.5f, kick = 0.5f, roll = 0.1f; public bool stiff, tuck, brace, graceful, rattle; }
    [Serializable]
    public class FlyerInfo
    {
        public string id, name, tagline, quote, rarity, personality, description, gender, gesture, voice, model; public int price; public float pitch = 1f;
        /// <summary>The face at rest, such as "sig:1,angry:0.3", and how calm this flyer stays in the air (0 screams, 1 grins).</summary>
        public string face; public float nerve = 0.5f;
        public FlightMoves flight = new FlightMoves(); public ImpactMoves impact = new ImpactMoves(); public LandingMoves landing = new LandingMoves();
        public bool Female { get { return gender == "female"; } }
    }
    [Serializable] public class FlyerFile { public FlyerInfo[] flyers; }

    public static class Roster
    {
        static FlyerInfo[] all;
        public static FlyerInfo[] All
        {
            get
            {
                if (all == null) { var t = Resources.Load<TextAsset>("Ouch/Data/flyers"); all = t != null ? JsonUtility.FromJson<FlyerFile>(t.text).flyers : new FlyerInfo[0]; }
                return all;
            }
        }
        public static FlyerInfo Get(string id) { foreach (var f in All) if (f.id == id) return f; return All[0]; }
        public static int IndexOf(string id) { for (int i = 0; i < All.Length; i++) if (All[i].id == id) return i; return 0; }
        public static Color RarityColor(string r)
        {
            switch (r) { case "uncommon": return M.Hex(0x7df0c6); case "rare": return M.Hex(0x5aa9ff); case "epic": return M.Hex(0xc9a4ff); case "legendary": return M.Hex(0xffd75e); default: return M.Hex(0x9fb0c0); }
        }
    }

    /// <summary>One collision shape on a body part.</summary>
    public struct BodyShape { public int part, kind; public Vector3 centre, size; public Quaternion rot; }

    /// <summary>A skinned character: bones (all unrotated in the rest pose), mesh, face shapes, textures. The crowd uses a light version of its own.</summary>
    public sealed class FlyerModel
    {
        public string Id; public string[] Names; public int[] Parent; public Vector3[] Bind; public Vector3[] Tip; public Mesh Mesh; public BodyShape[] Shapes; public float Height; public Material Mat; public bool IsLow; public int Users;
        /// <summary>Combed hair: strips of strands on the same bones. Only the flyer wears it, the crowd keeps its simple hair.</summary>
        public Mesh Hair; public Material HairMat;
        /// <summary>From the floor to the tip of the hat.</summary>
        public float Tall { get { return Mathf.Max(Height, Mesh != null ? Mesh.bounds.max.y : 0f); } }
        static readonly Dictionary<string, FlyerModel> cache = new Dictionary<string, FlyerModel>(); static readonly List<FlyerModel> recent = new List<FlyerModel>(); Texture2D map, relief, face;

        public static FlyerModel Load(string id, string skin = null, bool low = false)
        {
            string key = low ? (skin ?? id) + "*" : id; FlyerModel m; if (cache.TryGetValue(key, out m) && m.Mesh != null) { if (!low) { recent.Remove(m); recent.Add(m); } return m; }
            if (low && skin != null && skin != id) { var b = Load(id, null, true); if (b == null) return null; m = (FlyerModel)b.MemberwiseClone(); m.MakeMat(skin, true); cache[key] = m; return m; }
            var asset = Resources.Load<TextAsset>("Ouch/Flyers/" + id + (low ? "_low" : "")); if (asset == null) { Debug.LogWarning("[OUCH] No model for " + id); return id == "jack-crash" ? null : Load("jack-crash", null, low); }
            var d = new Blob(asset.bytes); Resources.UnloadAsset(asset); if (!d.Magic("OUCHFLY2")) { Debug.LogError("[OUCH] Damaged flyer file " + id); return null; }
            m = new FlyerModel { Id = id, IsLow = low }; int nb = d.Int(); m.Names = new string[nb]; m.Parent = new int[nb]; m.Bind = new Vector3[nb]; m.Tip = new Vector3[nb];
            for (int i = 0; i < nb; i++) { m.Names[i] = d.Str(); m.Parent[i] = d.Int(); m.Bind[i] = d.Vec3(); m.Tip[i] = d.Vec3(); }
            m.Height = d.Float(); int ns = d.Int(); m.Shapes = new BodyShape[ns];
            for (int i = 0; i < ns; i++) { var s = new BodyShape { part = d.Int(), kind = d.Int(), centre = d.Vec3(), size = d.Vec3() }; s.rot = new Quaternion(d.Float(), d.Float(), d.Float(), d.Float()); m.Shapes[i] = s; }
            m.Mesh = ReadSkin(d, id + (low ? "_low" : ""), m.Bind, low); m.MakeMat(id, low); cache[key] = m; if (!low) { m.ReadHair(); recent.Add(m); Trim(); } return m;
        }
        /// <summary>Full models are big, so only the last few stay in memory.</summary>
        static void Trim()
        {
            for (int i = 0; i < recent.Count - 1 && recent.Count > 4; i++)
            {
                var m = recent[i]; if (m.Users > 0) continue; recent.RemoveAt(i--); cache.Remove(m.Id); UnityEngine.Object.Destroy(m.Mesh); UnityEngine.Object.Destroy(m.Mat); if (m.Hair != null) { UnityEngine.Object.Destroy(m.Hair); UnityEngine.Object.Destroy(m.HairMat); } if (m.map != null) Resources.UnloadAsset(m.map); if (m.relief != null) Resources.UnloadAsset(m.relief); if (m.face != null) Resources.UnloadAsset(m.face);
            }
        }

        void MakeMat(string skin, bool low)
        {
            Mat = new Material(Assets.Shader("Flyer")) { name = "Flyer " + skin }; string file = "Ouch/Flyers/" + skin + (low && skin == Id ? "_low" : ""); map = Resources.Load<Texture2D>(file); if (map == null && low) map = Resources.Load<Texture2D>("Ouch/Flyers/" + Id + "_low"); Mat.SetTexture("_MainTex", map);
            if (low) return; relief = Resources.Load<Texture2D>("Ouch/Flyers/" + Id + "_n"); if (relief != null) { Mat.SetTexture("_NormalTex", relief); Mat.SetFloat("_NormalStrength", 1f); }
            face = Resources.Load<Texture2D>("Ouch/Flyers/" + Id + "_face"); if (face != null) Mat.SetTexture("_FaceTex", face); // face and eyes have a large picture of their own
            var s = Surfaces; if (s != null) { Mat.SetTexture("_Surfaces", s); Mat.SetFloat("_Close", 1f); }
        }

        void ReadHair()
        {
            var asset = Resources.Load<TextAsset>("Ouch/Flyers/" + Id + "_hair"); if (asset == null) return; var b = new Blob(asset.bytes); Resources.UnloadAsset(asset); if (!b.Magic("OUCHHAIR")) { Debug.LogError("[OUCH] Damaged hair file " + Id); return; }
            Vector4 shine = new Vector4(b.Float(), b.Float(), b.Float(), b.Float()), body = new Vector4(b.Float(), b.Float(), b.Float(), b.Float()); int nv = b.Int(); Vector3 lo = b.Vec3(), hi = b.Vec3(), size = (hi - lo) / 65535f;
            ushort[] p = b.UShorts(nv * 3); byte[] n = b.Bytes(nv * 3), t = b.Bytes(nv * 4); ushort[] u = b.UShorts(nv * 2); byte[] c = b.Bytes(nv * 4), h = b.Bytes(nv * 4), bi = b.Bytes(nv * 4), bw = b.Bytes(nv * 4); int ni = b.Int(); int[] idx;
            if (nv < 65536) { ushort[] x = b.UShorts(ni); idx = new int[ni]; for (int i = 0; i < ni; i++) idx[i] = x[i]; } else idx = b.Ints(ni);
            var P = new Vector3[nv]; var N = new Vector3[nv]; var T = new Vector4[nv]; var U = new Vector2[nv]; var W = new BoneWeight[nv]; var C = new List<Vector4>(nv); var H = new List<Vector4>(nv);
            for (int i = 0; i < nv; i++)
            {
                int k = i * 4, a = i * 3; P[i] = new Vector3(lo.x + p[a] * size.x, lo.y + p[a + 1] * size.y, lo.z + p[a + 2] * size.z); N[i] = new Vector3((sbyte)n[a], (sbyte)n[a + 1], (sbyte)n[a + 2]).normalized; T[i] = new Vector4((sbyte)t[k] / 127f, (sbyte)t[k + 1] / 127f, (sbyte)t[k + 2] / 127f, (sbyte)t[k + 3] < 0 ? -1f : 1f); U[i] = new Vector2(u[i * 2] / 65535f, u[i * 2 + 1] / 65535f);
                float r = c[k] / 255f, g = c[k + 1] / 255f, q = c[k + 2] / 255f; C.Add(new Vector4(r * r, g * g, q * q, c[k + 3] / 255f)); H.Add(new Vector4(h[k] / 255f, h[k + 1] / 255f, h[k + 2] / 255f, h[k + 3] / 127f)); // colours are kept as square roots, eight bits go further that way
                W[i] = new BoneWeight { boneIndex0 = bi[k], boneIndex1 = bi[k + 1], boneIndex2 = bi[k + 2], boneIndex3 = bi[k + 3], weight0 = bw[k] / 255f, weight1 = bw[k + 1] / 255f, weight2 = bw[k + 2] / 255f, weight3 = bw[k + 3] / 255f };
            }
            Hair = new Mesh { name = Id + "_hair" }; if (nv > 65535) Hair.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32; Hair.vertices = P; Hair.normals = N; Hair.tangents = T; Hair.uv = U; Hair.boneWeights = W; Hair.SetUVs(1, C); Hair.SetUVs(2, H); Hair.triangles = idx; ReadShapes(b, Hair, nv); Hair.bindposes = Mesh.bindposes; Hair.RecalculateBounds();
            HairMat = new Material(Assets.Shader("Hair")) { name = "Hair " + Id }; HairMat.SetTexture("_MainTex", Assets.Tex("Fx/strands")); HairMat.SetVector("_Shine", shine); HairMat.SetVector("_Body", body);
        }

        // The close-up tiles: skin, cotton, denim, leather, fleece, knit, rubber, web, gauze, satin, hair, bone. Metres covered by one tile.
        static readonly float[] tile = { 0.022f, 0.022f, 0.024f, 0.045f, 0.045f, 0.05f, 0.04f, 0.022f, 0.035f, 0.02f, 0.04f, 0.05f }; static Texture2DArray surfaces;
        static Texture2DArray Surfaces
        {
            get
            {
                if (surfaces != null) return surfaces; var sheet = Resources.Load<Texture2D>("Ouch/Fx/surfaces"); if (sheet == null || !sheet.isReadable) return null; int s = sheet.width / 4; surfaces = new Texture2DArray(s, s, tile.Length, TextureFormat.RGBA32, true, true) { name = "OuchSurfaces", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 2 };
                Color32[] all = sheet.GetPixels32(), one = new Color32[s * s]; for (int i = 0; i < tile.Length; i++) { int x = i % 4 * s, y = (2 - i / 4) * s; for (int r = 0; r < s; r++) Array.Copy(all, (y + r) * sheet.width + x, one, r * s, s); surfaces.SetPixels32(one, i); } surfaces.Apply(true, true); return surfaces;
            }
        }

        /// <summary>Expressions: how far each point moves, and how its surface turns.</summary>
        static void ReadShapes(Blob b, Mesh mesh, int nv)
        {
            int shapes = b.Int(); if (shapes > 0)
            {
                Vector3[] dv = new Vector3[nv], dn = new Vector3[nv];
                for (int k = 0; k < shapes; k++)
                {
                    string label = b.Str(); int c = b.Int(); float s = b.Float() / 32767f; int[] at = b.Ints(c); byte[] d = b.Bytes(c * 6), g = b.Bytes(c * 3); Array.Clear(dv, 0, nv); Array.Clear(dn, 0, nv);
                    for (int i = 0; i < c; i++) { int q = i * 6; dv[at[i]] = new Vector3(BitConverter.ToInt16(d, q) * s, BitConverter.ToInt16(d, q + 2) * s, BitConverter.ToInt16(d, q + 4) * s); dn[at[i]] = new Vector3((sbyte)g[i * 3] / 63f, (sbyte)g[i * 3 + 1] / 63f, (sbyte)g[i * 3 + 2] / 63f); }
                    mesh.AddBlendShapeFrame(label, 100f, dv, dn, null);
                }
            }
        }

        static Mesh ReadSkin(Blob b, string name, Vector3[] bind, bool low)
        {
            int nv = b.Int(); if (nv == 0) return null; Vector3 lo = b.Vec3(), hi = b.Vec3(), size = (hi - lo) / 65535f; ushort[] p = b.UShorts(nv * 3); byte[] n = b.Bytes(nv * 3), t = b.Bytes(nv * 4); ushort[] u = b.UShorts(nv * 2); byte[] layer = b.Bytes(nv), ao = b.Bytes(nv), bi = b.Bytes(nv * 4), bw = b.Bytes(nv * 4);
            var P = new Vector3[nv]; var N = new Vector3[nv]; var T = new Vector4[nv]; var U = new Vector2[nv]; var W = new BoneWeight[nv]; var R = low ? null : new List<Vector4>(nv); var Q = low ? null : new List<Vector4>(nv);
            for (int i = 0; i < nv; i++)
            {
                int k = i * 4, a = i * 3; P[i] = new Vector3(lo.x + p[a] * size.x, lo.y + p[a + 1] * size.y, lo.z + p[a + 2] * size.z); N[i] = new Vector3((sbyte)n[a], (sbyte)n[a + 1], (sbyte)n[a + 2]).normalized; T[i] = new Vector4((sbyte)t[k] / 127f, (sbyte)t[k + 1] / 127f, (sbyte)t[k + 2] / 127f, (sbyte)t[k + 3] < 0 ? -1f : 1f); U[i] = new Vector2(u[i * 2] / 65535f, u[i * 2 + 1] / 65535f);
                float s = Mathf.Max(1f, bw[k] + bw[k + 1] + bw[k + 2] + bw[k + 3]); W[i] = new BoneWeight { boneIndex0 = bi[k], boneIndex1 = bi[k + 1], boneIndex2 = bi[k + 2], boneIndex3 = bi[k + 3], weight0 = bw[k] / s, weight1 = bw[k + 1] / s, weight2 = bw[k + 2] / s, weight3 = bw[k + 3] / s };
                if (low) continue; int l = layer[i] & 31; // +32 = this point lies on the face picture
                 float m = l > 0 ? 1f / tile[(l > 16 ? l - 16 : l) - 1] : 1f; R.Add(new Vector4(P[i].x * m, P[i].y * m, P[i].z * m, layer[i])); Q.Add(new Vector4(N[i].x, N[i].y, N[i].z, ao[i] / 255f));
            }
            int ni = b.Int(); int[] idx = b.Ints(ni);
            var mesh = new Mesh { name = name }; if (nv > 65535) mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.vertices = P; mesh.normals = N; mesh.tangents = T; mesh.uv = U; mesh.boneWeights = W; if (!low) { mesh.SetUVs(1, R); mesh.SetUVs(2, Q); } mesh.triangles = idx;
            ReadShapes(b, mesh, nv);
            var poses = new Matrix4x4[bind.Length]; for (int i = 0; i < bind.Length; i++) poses[i] = Matrix4x4.Translate(-bind[i]); mesh.bindposes = poses;
            mesh.RecalculateBounds(); return mesh;
        }
    }
}

// Reads the little-endian binary files the asset pipeline writes (levels, flyers).
using System;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch
{
    public sealed class Blob
    {
        readonly byte[] b; int p;
        public Blob(byte[] data) { b = data; p = 0; }
        public int Pos { get { return p; } }
        public bool Magic(string s) { for (int i = 0; i < s.Length; i++) if (b[p + i] != (byte)s[i]) return false; p += s.Length; return true; }
        public int Int() { int v = BitConverter.ToInt32(b, p); p += 4; return v; }
        public float Float() { float v = BitConverter.ToSingle(b, p); p += 4; return v; }
        public Vector3 Vec3() { return new Vector3(Float(), Float(), Float()); }
        public string Str() { int n = Int(); string s = Encoding.UTF8.GetString(b, p, n); p += n; return s; }
        public byte[] Bytes(int n) { var r = new byte[n]; Buffer.BlockCopy(b, p, r, 0, n); p += n; return r; }
        public float[] Floats(int n) { var r = new float[n]; Buffer.BlockCopy(b, p, r, 0, n * 4); p += n * 4; return r; }
        public ushort[] UShorts(int n) { var r = new ushort[n]; Buffer.BlockCopy(b, p, r, 0, n * 2); p += n * 2; if ((n & 1) != 0) p += 2; return r; }
        public int[] Ints(int n) { var r = new int[n]; Buffer.BlockCopy(b, p, r, 0, n * 4); p += n * 4; return r; }

        /// <summary>The packed 36-byte vertex every level mesh uses.</summary>
        public static readonly VertexAttributeDescriptor[] Layout =
        {
            new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
            new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.UNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord2, VertexAttributeFormat.UNorm8, 4),
        };
        public const int Stride = 36;

        /// <summary>One level mesh: name, packed vertices, indices, submeshes, bounds.</summary>
        public Mesh ReadMesh(out int[] materials)
        {
            string name = Str(); int nv = Int();
            var mesh = new Mesh { name = name };
            const MeshUpdateFlags quiet = MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontNotifyMeshUsers;
            mesh.SetVertexBufferParams(nv, Layout);
            mesh.SetVertexBufferData(b, p, 0, nv * Stride, 0, quiet); p += nv * Stride;
            int ni = Int(); bool wide = Int() != 0;
            mesh.SetIndexBufferParams(ni, wide ? IndexFormat.UInt32 : IndexFormat.UInt16);
            if (wide) mesh.SetIndexBufferData(Ints(ni), 0, 0, ni, quiet); else mesh.SetIndexBufferData(UShorts(ni), 0, 0, ni, quiet);
            int ns = Int(); materials = new int[ns]; var subs = new int[ns * 2];
            for (int i = 0; i < ns; i++) { materials[i] = Int(); subs[i * 2] = Int(); subs[i * 2 + 1] = Int(); }
            Vector3 lo = Vec3(), hi = Vec3(); var bounds = new Bounds((lo + hi) * 0.5f, hi - lo);
            mesh.subMeshCount = ns;
            for (int i = 0; i < ns; i++) mesh.SetSubMesh(i, new SubMeshDescriptor(subs[i * 2], subs[i * 2 + 1]) { bounds = bounds }, quiet);
            mesh.bounds = bounds;
            return mesh;
        }
    }
}

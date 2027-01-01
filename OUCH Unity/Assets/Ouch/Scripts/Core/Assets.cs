// Shared bits every system needs: shaders, simple meshes, sprites, fonts.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public static class Assets
    {
        static readonly Dictionary<string, Shader> shaders = new Dictionary<string, Shader>(); static Mesh cylinder, drum, cube, quad, shard, ball; static readonly Dictionary<string, Sprite> sprites = new Dictionary<string, Sprite>(); static readonly Dictionary<string, Texture2D> textures = new Dictionary<string, Texture2D>(); static Font display, body;

        /// <summary>One of the game's own shaders. If it will not run on this device, falls back to a stock URP one.</summary>
        public static Shader Shader(string name)
        {
            Shader s; if (shaders.TryGetValue(name, out s) && s != null) return s; s = Resources.Load<Shader>("Ouch/Shaders/" + name);
            if (s == null || !s.isSupported) { Debug.LogWarning("[OUCH] Shader " + name + " is not available, using a stock one"); string fb = name == "World" || name == "Flyer" ? "Universal Render Pipeline/Lit" : "Universal Render Pipeline/Unlit"; s = UnityEngine.Shader.Find(fb) ?? UnityEngine.Shader.Find("Sprites/Default") ?? s; }
            shaders[name] = s; return s;
        }
        public static Texture2D Tex(string path) { Texture2D t; if (!textures.TryGetValue(path, out t) || t == null) { t = Resources.Load<Texture2D>("Ouch/" + path); textures[path] = t; } return t; }
        public static Sprite Sprite(string path, float border = 0f)
        {
            Sprite s; string k = path + border; if (sprites.TryGetValue(k, out s) && s != null) return s; var t = Tex(path); if (t == null) return null;
            s = UnityEngine.Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, Vector4.one * border); sprites[k] = s; return s;
        }
        public static Font Display { get { if (display == null) display = Resources.Load<Font>("Ouch/Fonts/Display"); if (display == null) display = Fallback(); return display; } }
        public static Font Body { get { if (body == null) body = Resources.Load<Font>("Ouch/Fonts/Body"); if (body == null) body = Fallback(); return body; } }
        static Font Fallback() { return Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); }

        /// <summary>16-sided cylinder, 1 unit tall and wide, used for barrel and pole colliders.</summary>
        public static Mesh Cylinder
        {
            get
            {
                if (cylinder != null) return cylinder; const int n = 16; var v = new Vector3[n * 2]; var t = new List<int>();
                for (int i = 0; i < n; i++) { float a = i * Mathf.PI * 2f / n; v[i] = new Vector3(Mathf.Cos(a) * 0.5f, -0.5f, Mathf.Sin(a) * 0.5f); v[i + n] = v[i] + Vector3.up; int j = (i + 1) % n; t.AddRange(new[] { i, i + n, j, j, i + n, j + n }); if (i > 1) { t.AddRange(new[] { 0, i - 1, i, n, n + i, n + i - 1 }); } }
                cylinder = new Mesh { name = "OuchCylinder", vertices = v, triangles = t.ToArray() }; cylinder.RecalculateBounds(); return cylinder;
            }
        }
        static readonly Color32 white = new Color32(255, 255, 255, 255);
        /// <summary>The same cylinder to look at: proper normals, and a softened edge that catches the light.</summary>
        public static Mesh Drum
        {
            get
            {
                if (drum != null) return drum; const int n = 28; var v = new List<Vector3>(); var no = new List<Vector3>(); var t = new List<int>(); float[] r = { 0f, 0.45f, 0.5f, 0.5f, 0.45f, 0f }, y = { 0.5f, 0.5f, 0.46f, -0.46f, -0.5f, -0.5f };
                for (int k = 0; k < 5; k++) { Vector2 e = new Vector2(r[k + 1] - r[k], y[k + 1] - y[k]).normalized; for (int i = 0; i < n; i++) { float a = i * Mathf.PI * 2f / n, b = (i + 1) * Mathf.PI * 2f / n; int s = v.Count; foreach (float g in new[] { a, b }) for (int q = 0; q < 2; q++) { v.Add(new Vector3(Mathf.Cos(g) * r[k + q], y[k + q], Mathf.Sin(g) * r[k + q])); no.Add(new Vector3(Mathf.Cos(g) * -e.y, e.x, Mathf.Sin(g) * -e.y).normalized); } if (r[k] > 0f) t.AddRange(new[] { s, s + 2, s + 1 }); if (r[k + 1] > 0f) t.AddRange(new[] { s + 2, s + 3, s + 1 }); } }
                drum = Finish("OuchDrum", v, no, t); return drum;
            }
        }
        /// <summary>Unit cube with the vertex data the level shader expects.</summary>
        public static Mesh Ball
        {
            get
            {
                if (ball != null) return ball; var v = new List<Vector3>(); var n = new List<Vector3>(); var t = new List<int>(); const int A = 16, B = 10;
                for (int j = 0; j <= B; j++) for (int i = 0; i <= A; i++) { float a = i * 2f * Mathf.PI / A, b = j * Mathf.PI / B; Vector3 d = new Vector3(Mathf.Sin(b) * Mathf.Cos(a), Mathf.Cos(b), Mathf.Sin(b) * Mathf.Sin(a)); v.Add(d * 0.5f); n.Add(d); }
                for (int j = 0; j < B; j++) for (int i = 0; i < A; i++) { int k = j * (A + 1) + i; if (j > 0) t.AddRange(new[] { k, k + 1, k + A + 1 }); if (j < B - 1) t.AddRange(new[] { k + 1, k + A + 2, k + A + 1 }); }
                return ball = Finish("OuchBall", v, n, t);
            }
        }
        public static Mesh Cube { get { if (cube == null) cube = Box(Vector3.one); return cube; } }
        public static Mesh Shard { get { if (shard == null) { shard = Flat(new[] { new Vector3(-0.5f, -0.4f, 0f), new Vector3(0.1f, 0.55f, 0f), new Vector3(0.5f, -0.25f, 0f) }); } return shard; } }
        public static Mesh Quad { get { if (quad == null) { quad = new Mesh { name = "OuchQuad", vertices = new[] { new Vector3(-0.5f, -0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f), new Vector3(0.5f, 0.5f, 0f), new Vector3(0.5f, -0.5f, 0f) }, uv = new[] { new Vector2(0, 0), new Vector2(0, 1), new Vector2(1, 1), new Vector2(1, 0) }, triangles = new[] { 0, 1, 2, 0, 2, 3 } }; quad.SetColors(new List<Color32> { white, white, white, white }); quad.RecalculateNormals(); } return quad; } }

        static Mesh Box(Vector3 s)
        {
            var v = new List<Vector3>(); var n = new List<Vector3>(); var t = new List<int>(); Vector3[] dirs = { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back };
            foreach (var d in dirs) { Vector3 a = Mathf.Abs(d.y) > 0.5f ? Vector3.right : Vector3.up, b = Vector3.Cross(d, a); int k = v.Count; v.Add((d - a - b) * 0.5f); v.Add((d + a - b) * 0.5f); v.Add((d + a + b) * 0.5f); v.Add((d - a + b) * 0.5f); for (int i = 0; i < 4; i++) n.Add(d); t.AddRange(new[] { k, k + 1, k + 2, k, k + 2, k + 3 }); }
            return Finish("OuchCube", v, n, t);
        }
        static Mesh Flat(Vector3[] tri)
        {
            var v = new List<Vector3>(tri); var n = new List<Vector3>(); var t = new List<int> { 0, 1, 2 }; for (int i = 0; i < 3; i++) n.Add(Vector3.back); foreach (var p in tri) { v.Add(p); n.Add(Vector3.forward); } t.AddRange(new[] { 3, 5, 4 }); return Finish("OuchShard", v, n, t);
        }
        static Mesh Finish(string name, List<Vector3> v, List<Vector3> n, List<int> t)
        {
            // make sure every face looks outwards whatever the corner order above
            for (int i = 0; i < t.Count; i += 3) { Vector3 f = Vector3.Cross(v[t[i + 1]] - v[t[i]], v[t[i + 2]] - v[t[i]]); if (Vector3.Dot(f, n[t[i]]) < 0f) { int x = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = x; } }
            var m = new Mesh { name = name }; m.SetVertices(v); m.SetNormals(n); m.SetTriangles(t, 0); var c = new List<Color32>(); var uv = new List<Vector2>(); var p1 = new List<Vector4>(); var p2 = new List<Vector4>();
            for (int i = 0; i < v.Count; i++) { c.Add(new Color32(255, 255, 255, 70)); uv.Add(Vector2.zero); p1.Add(new Vector4(0f, 0f, 1f, 1f)); p2.Add(new Vector4(0.6f, 0.6f, 0.6f, 1f)); }
            m.SetColors(c); m.SetUVs(0, uv); m.SetUVs(1, p1); m.SetUVs(2, p2); m.RecalculateBounds(); return m;
        }
    }
}

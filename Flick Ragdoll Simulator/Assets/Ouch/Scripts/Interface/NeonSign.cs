// The neon sign on the title screen: the sling with the crash dummy, FLICK, and RAGDOLL SIMULATOR.
// The letters switch on one after another, now and then a tube flickers, and the dummy swings in his pouch.
// The pictures are Ui/sign.png and the other Ui/sign_*.png files, all cut from one picture of the sign.
using UnityEngine;
using UnityEngine.UI;

namespace Ouch
{
    public sealed class NeonSign : MonoBehaviour
    {
        /// <summary>How high the sign is for its width.</summary>
        public const float Ratio = 0.3776f;
        // the parts that go dark, each in shares of the sign: left, top, width, height
        static readonly string[] names = { "f", "l", "i", "c", "k", "sub" };
        static readonly Rect[] places = { new Rect(0.2923f, 0.1052f, 0.1608f, 0.6828f), new Rect(0.4030f, 0.1190f, 0.1478f, 0.6690f), new Rect(0.5247f, 0.1207f, 0.1094f, 0.6672f), new Rect(0.5898f, 0.1207f, 0.1751f, 0.6672f), new Rect(0.7200f, 0.1035f, 0.2363f, 0.6845f), new Rect(0.2956f, 0.7621f, 0.6289f, 0.1931f) };
        static readonly Rect dummyAt = new Rect(0.0150f, 0.2707f, 0.1966f, 0.3862f); static readonly Vector2 strap = new Vector2(0.1836f, 0.4328f); // where the straps touch the sling
        const float Gap = 0.16f, Wake = 0.34f; static bool awake; // it switches on once, when the game starts

        readonly Image[] dark = new Image[6]; Image sign, glow; RectTransform board, seat; float t, rest = 5f, fault = 9f, pull = -3.5f; int tube;

        public static NeonSign Hang(Transform parent, float x, float y, float width)
        {
            float w = width, h = width * Ratio; var box = Ui.Box(parent, "neon sign", x, y, w, h); var s = box.gameObject.AddComponent<NeonSign>(); s.board = box;
            s.glow = Ui.Img(box, "sign_glow", -0.15f * w, -0.35f * h, 1.3f * w, 1.7f * h, Color.white);
            // the dummy hangs behind the sling, on a hook where the straps touch it
            s.seat = Ui.Box(box, "dummy", strap.x * w, strap.y * h, 0f, 0f); Ui.Img(s.seat, "sign_dummy", (dummyAt.x - strap.x) * w, (dummyAt.y - strap.y) * h, dummyAt.width * w, dummyAt.height * h, Color.white);
            s.sign = Ui.Img(box, "sign", 0f, 0f, w, h, Color.white);
            for (int i = 0; i < names.Length; i++) { var r = places[i]; s.dark[i] = Ui.Img(box, "sign_off_" + names[i], r.x * w, r.y * h, r.width * w, r.height * h, new Color(1f, 1f, 1f, awake ? 0f : 1f)); }
            Ui.Button(box, s.Poke, "ui_select_002"); if (awake) s.t = 60f; s.Update(); return s;
        }

        /// <summary>A tap on the sign: the dummy is pulled back and let go, and a tube loses contact.</summary>
        void Poke() { pull = 0.25f; fault = 0f; tube = Random.Range(0, names.Length); }

        void Update()
        {
            float dt = Mathf.Min(0.05f, Time.unscaledDeltaTime); t += dt; fault += dt; pull += dt; if (t > 3f) awake = true;
            if (fault > rest) { fault = 0f; rest = Random.Range(5f, 11f); tube = Random.Range(0, names.Length); }
            float off = 0f;
            for (int i = 0; i < names.Length; i++)
            {
                float on = 0.3f + Gap * i, a = 0f; if (t < on) a = 1f; else if (t < on + Wake) a = Mathf.PerlinNoise(t * 37f, i * 7.3f) > 0.5f ? 0.1f : 0.92f; else if (t > 3f && i == tube && fault < 0.55f) a = Mathf.PerlinNoise(fault * 31f, i * 3.1f + rest) > 0.46f ? 0.82f : 0.04f;
                dark[i].color = new Color(1f, 1f, 1f, a); off += a / names.Length;
            }
            float hum = 0.96f + 0.04f * Mathf.PerlinNoise(t * 6f, 0.4f); sign.color = new Color(hum, hum, hum, 1f); glow.color = new Color(1f, 1f, 1f, 0.72f * (1f - off) * (0.9f + 0.1f * Mathf.PerlinNoise(t * 3f, 5f)));
            board.localRotation = Quaternion.Euler(0f, 0f, 0.35f * Mathf.Sin(t * 0.9f));
            // the dummy: a slow swing, and now and then he is pulled back and let go
            if (pull > 9f) pull = Random.Range(-1.5f, 0f); float swing = 1.1f * Mathf.Sin(t * 2.1f) + 0.5f * Mathf.Sin(t * 1.27f + 1f), kick = pull <= 0f ? 0f : pull < 0.7f ? 7f * Mathf.SmoothStep(0f, 1f, pull / 0.7f) : 7f * Mathf.Exp(-4.2f * (pull - 0.7f)) * Mathf.Cos(15f * (pull - 0.7f));
            seat.localRotation = Quaternion.Euler(0f, 0f, swing + kick);
        }
    }
}

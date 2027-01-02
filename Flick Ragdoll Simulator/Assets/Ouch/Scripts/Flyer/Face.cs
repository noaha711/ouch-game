// The flyer's face and hands. Blends the sculpted shapes of the model into expressions that follow
// what is happening: aiming, screaming, bracing, wincing, seeing stars, showing off, talking.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public enum Mood { Rest, Aim, Fly, Fall, Swim, Down, Win }

    public sealed class Face
    {
        const int BlinkL = 0, BlinkR = 1, Wide = 2, Squint = 3, Angry = 4, Up = 5, Sad = 6, Jaw = 7, Smile = 8, Grin = 9, Frown = 10, Grit = 11, Ooh = 12, Puff = 13, Sig = 14, Fist = 15, Splay = 16, Scream = 17, Press = 18, Sneer = 19, UpL = 20, UpR = 21, Tongue = 22, MidL = 23, MidR = 24, Smirk = 25, Kiss = 26, FistL = 27, FistR = 28, Count = 29;
        static readonly string[] names = { "blinkL", "blinkR", "wide", "squint", "angry", "up", "sad", "jaw", "smile", "grin", "frown", "grit", "ooh", "puff", "sig", "fist", "splay", "scream", "press", "sneer", "upL", "upR", "tongue", "midL", "midR", "smirk", "kiss", "fistL", "fistR" };
        static readonly List<Face> all = new List<Face>();
        public static bool IsEye(string bone) { return bone == "EyeL" || bone == "EyeR"; }

        /// <summary>What is going on, how hard the sling is pulled or the air rushes (0..1), and how much the hands grip.</summary>
        public Mood Mood; public float Effort, Grip = -1f; public Vector3 Gaze, Rush; public bool HasGaze;
        /// <summary>How far each hand is closed when nothing else says so (0..1, less than zero: as the moment asks).</summary>
        public float CurlL = -1f, CurlR = -1f;
        readonly Actor a; readonly SkinnedMeshRenderer skin, beard; readonly int[] at = new int[Count], atBeard = new int[Count]; readonly float[] goal = new float[Count], now = new float[Count], sent = new float[Count], rest = new float[Count];
        readonly Transform eyeL, eyeR; readonly FlyerInfo info; readonly float nerve; float t, blink = 1.5f, blinkT = 1f, dart, hurt, dizzy, talk, talkLen, talkWide, voiceT, voicePitch, bruise, scrape, flush, lidDown, lidUp, wink, turn, look1, look2, sweat; int mind, blackEye = 1; bool woke, loud; string voice; Vector4 sentLines, sentMarks; Vector2 eye, eyeTo;

        public Face(Actor actor)
        {
            a = actor; skin = a.Skin; info = Roster.Get(a.Model.Id); nerve = info != null ? info.nerve : 0.5f; for (int i = 0; i < Count; i++) { at[i] = skin.sharedMesh.GetBlendShapeIndex(names[i]); sent[i] = -1f; }
            if (a.Hair != null && a.Hair.sharedMesh.blendShapeCount > 0) { beard = a.Hair; for (int i = 0; i < Count; i++) atBeard[i] = beard.sharedMesh.GetBlendShapeIndex(names[i]); } // whiskers go along with the face
            for (int i = Actor.Core; i < a.Bones.Length; i++) { if (a.Model.Names[i] == "EyeL") eyeL = a.Bones[i]; else if (a.Model.Names[i] == "EyeR") eyeR = a.Bones[i]; }
            foreach (string part in (info != null && !string.IsNullOrEmpty(info.face) ? info.face : "sig:1").Split(',')) { var kv = part.Split(':'); int i = System.Array.IndexOf(names, kv[0].Trim()); float v; if (i >= 0 && kv.Length == 2 && float.TryParse(kv[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out v)) rest[i] = v; }
            var own = Stances.Get(a.Model.Id); if (own != null) { likes = own.Faces; air = own.Air; smiles = own.smile; } t = Random.value * 10f; all.Add(this);
            // where the eyes sit at rest: the shader lays frown lines, flushed cheeks and bruises around them
            for (int i = Actor.Core; i < a.Bones.Length; i++) { Vector3 e = a.Model.Bind[i]; float r = (a.Model.Tip[i] - e).magnitude; if (a.Model.Names[i] == "EyeL") markL = new Vector4(e.x, e.y, e.z, r); else if (a.Model.Names[i] == "EyeR") markR = new Vector4(e.x, e.y, e.z, r); }
        }
        Vector4 markL, markR; Material marked;
        static readonly int IdEyeL = Shader.PropertyToID("_EyeL"), IdEyeR = Shader.PropertyToID("_EyeR"), IdLines = Shader.PropertyToID("_Lines"), IdMarks = Shader.PropertyToID("_Marks");
        /// <summary>A drawn face is smooth: only a strong expression leaves lines.</summary>
        static float Deep(float x) { return Mathf.Clamp01((x - 0.24f) * 1.32f); }
        void Paint()
        {
            var m = skin.sharedMaterial; if (m == null) return; if (m != marked) { marked = m; m.SetVector(IdEyeL, markL); m.SetVector(IdEyeR, markR); sentLines = sentMarks = new Vector4(-1f, 0f, 0f, 0f); }
            var l = new Vector4(Deep(Mathf.Max(now[Up], (now[UpL] + now[UpR]) * 0.5f) + now[Sad] * 0.55f), Deep(now[Angry] + now[Sneer] * 0.7f + hurt * 0.4f), Deep(now[Squint] * 0.7f + now[Grin] * 0.45f + now[Smile] * 0.3f + now[Grit] * 0.4f), Deep(now[Sneer] + now[Grit] * 0.4f));
            if (info != null && info.Female) l = new Vector4(l.x * 0.18f, l.y * 0.40f, l.z * 0.22f, l.w * 0.45f); // smooth foreheads: the brows say it already
            var k = new Vector4(Mathf.Clamp01(bruise), blackEye, Mathf.Clamp01(scrape), Mathf.Clamp01(flush));
            if ((l - sentLines).sqrMagnitude > 0.0002f) { sentLines = l; m.SetVector(IdLines, l); } if ((k - sentMarks).sqrMagnitude > 0.0002f) { sentMarks = k; m.SetVector(IdMarks, k); }
        }
        public void Close() { all.Remove(this); }
        public void Calm() { hurt = dizzy = talk = bruise = scrape = flush = 0f; voice = null; blackEye = Random.value < 0.5f ? 1 : -1; }

        /// <summary>A knock. 1 is a proper one, 3 breaks something.</summary>
        public void Hit(float strength, bool head = false) { if (head) { bruise = Mathf.Min(1f, bruise + strength * 0.22f); scrape = Mathf.Min(1f, scrape + strength * 0.30f); } else scrape = Mathf.Min(0.7f, scrape + strength * 0.05f); hurt = Mathf.Max(hurt, Mathf.Clamp(0.35f + strength * 0.35f, 0f, 1.6f)); if (strength > 0.9f) dizzy = Mathf.Min(6f, dizzy + strength * 1.6f); mind = -1; }
        /// <summary>Moves the mouth along with a shout, groan or cheer.</summary>
        public static void Speak(FlyerInfo who, string kind, string clip = null, float pitch = 1f)
        {
            if (lips == null) { lips = new Dictionary<string, string>(); var file = Resources.Load<TextAsset>("Ouch/Data/lips"); if (file != null) foreach (var line in file.text.Split('\n')) { int i = line.IndexOf(' '); if (i > 0) lips[line.Substring(0, i)] = line.Substring(i + 1).TrimEnd('\r'); } }
            foreach (var f in all) if (f.info == who)
            {
                f.loud = kind == "scream" || kind == "yell"; f.talkLen = f.talk = f.loud ? 1.15f : kind == "pain" ? 0.6f : 0.45f; f.talkWide = f.loud ? 1f : kind == "pain" ? 0.75f : 0.42f;
                string track; f.voice = clip != null && lips.TryGetValue(clip, out track) ? track : null; f.voiceT = 0f; f.voicePitch = pitch;
            }
        }
        static Dictionary<string, string> lips;
        /// <summary>The mouth follows the recording itself: how loud it is opens the jaw, how bright the vowel rounds or spreads the lips.</summary>
        bool Mouth()
        {
            if (voice == null) return false; voiceT += Time.unscaledDeltaTime * voicePitch * Mathf.Lerp(1f, Mathf.Clamp(Time.timeScale, 0.35f, 1f), 0.6f); float at = voiceT * 30f; int i = (int)at; if (i * 2 + 3 >= voice.Length) { voice = null; talk = 0f; return false; }
            float k = at - i, open = Mathf.Lerp(voice[i * 2] - 48, voice[i * 2 + 2] - 48, k) / 60f, tone = Mathf.Lerp(voice[i * 2 + 1] - 48, voice[i * 2 + 3] - 48, k) / 60f, w = Mathf.Clamp01(open * 1.8f), ee = Mathf.Clamp01(tone * 2f - 1f), oo = Mathf.Clamp01(1f - tone * 2f), size = loud ? 1f : Mathf.Lerp(0.55f, 0.8f, talkWide);
            for (int j = Jaw; j <= Sig; j++) goal[j] *= 1f - Mathf.Max(w, 0.6f); goal[Smirk] *= 1f - Mathf.Max(w, 0.6f); goal[Kiss] *= 1f - Mathf.Max(w, 0.6f); goal[Scream] *= 1f - w; goal[Sneer] *= 1f - w; goal[Tongue] *= 0.3f; talk = 0.1f;
            float ah = open * size * (1f - 0.75f * oo) * (1f - 0.35f * ee); if (loud) { Set(Scream, ah * 0.85f); Set(Jaw, ah * 0.15f); } else Set(Jaw, ah); Set(Ooh, open * oo * 0.9f); Set(Grit, open * ee * 0.45f); if (open < 0.12f) Set(Press, 0.5f * (1f - open / 0.12f)); if (loud) { Set(Up, open * 0.35f * (1f - nerve)); Set(Squint, open * 0.35f); } return true;
        }

        void Set(int i, float v) { goal[i] = Mathf.Max(goal[i], v); }

        // ------------------------------------------------------------------ expressions with a name
        /// <summary>One expression: the shapes, how the head goes along (degrees: down, to the flyer's right, tilt), where the eyes go (right, up) and a bit of life.</summary>
        sealed class Look { public readonly float[] w = new float[Count]; public Vector3 head; public Vector2 eyes; public bool away; public string life = ""; }
        static readonly string[] book =
        {
            "grin|grin:1,squint:.3,up:.35|-3,0,4||", "smile|smile:1,squint:.35,up:.25,blinkL:.08,blinkR:.08|2,-3,5||", "laugh|grin:1,jaw:.46,squint:1,blinkL:.85,blinkR:.85,up:.6|-10,0,4||laugh", "cheer|grin:1,jaw:.50,up:1,wide:.55|-7,0,-5||laugh",
            "wink|blinkR:1,smile:.55,smirk:.9,upL:1,squint:.35|3,-5,9||", "kiss|kiss:1,blinkL:.42,blinkR:.42,up:.5,upL:.3|5,0,8||", "smolder|squint:.60,angry:.30,upL:.75,smirk:.55,press:.12,blinkL:.20,blinkR:.20|8,7,-5||", "smirk|smirk:1,upL:1,squint:.45,angry:.15|3,6,6||",
            "brow|upL:1,squint:.30,angry:.25,smirk:.7|4,-7,4||", "skeptic|upR:1,squint:.55,frown:.55,press:.45,angry:.2|5,9,-8||", "cold|angry:.45,blinkL:.36,blinkR:.36,frown:.45,press:.25,upR:.4|-9,-9,0||", "roll|up:.55,press:.55,frown:.35,blinkL:.12,blinkR:.12|-5,11,7|0,1|roll",
            "evil|angry:1,grin:1,squint:.6,sneer:.25|11,-6,-6||", "snarl|sneer:1,grit:.95,angry:1,squint:.5|7,0,4||shiver", "tongue|tongue:1,jaw:.40,grin:.45,blinkL:1,upR:.9,squint:.4|0,3,-9||", "shock|wide:1,up:1,ooh:.75,jaw:.55|-8,0,0||",
            "scared|wide:.9,sad:1,up:.6,grit:.95,frown:.4|-5,0,0||shiver", "nervous|sad:.8,up:.45,grit:.6,frown:.2,wide:.3|3,0,4||dart", "gulp|press:1,puff:.35,wide:.8,sad:.9,up:.5|-4,0,0|0,.5|gulp", "crazy|wide:1,grin:1,up:.6,upR:1,jaw:.14|2,0,10||twitch",
            "side|up:.35,smirk:.6,squint:.2|2,16,3|-1,0|", "pout|frown:.8,kiss:.55,sad:1,up:.2|9,0,8|0,.6|flutter", "proud|smile:1,blinkL:.40,blinkR:.40,up:.45|-11,0,0|0,-.35|", "flirt|smile:.8,smirk:.4,blinkL:.18,blinkR:.18,upL:.6|8,-11,10||flutter"
        };
        static Dictionary<string, Look> looks;
        static Look Named(string name)
        {
            if (looks == null)
            {
                looks = new Dictionary<string, Look>(); var inv = System.Globalization.CultureInfo.InvariantCulture;
                foreach (string line in book)
                {
                    var p = line.Split('|'); var l = new Look { life = p[4] }; foreach (string kv in p[1].Split(',')) { int c = kv.IndexOf(':'); l.w[System.Array.IndexOf(names, kv.Substring(0, c))] = float.Parse(kv.Substring(c + 1), inv); }
                    var h = p[2].Split(','); l.head = new Vector3(float.Parse(h[0], inv), float.Parse(h[1], inv), float.Parse(h[2], inv)); if (p[3] != "") { var e = p[3].Split(','); l.eyes = new Vector2(float.Parse(e[0], inv), float.Parse(e[1], inv)); l.away = true; } looks[p[0]] = l;
                }
            }
            Look r; return name != null && looks.TryGetValue(name, out r) ? r : null;
        }
        public static IEnumerable<string> Names { get { Named(null); return looks.Keys; } }
        static readonly string[] none = new string[0]; string[] likes = none, air = none; int smiles;
        /// <summary>A flyer whose picture shows a big smile grins with exactly that smile.</summary>
        float Part(Look l, int i)
        {
            float v = l.w[i]; if (smiles == 0) return v; if (i == Sig) return Mathf.Max(v, l.w[Grin] * 0.96f); if (i == Grin) return v * 0.10f; return i == Jaw && smiles == 2 && l.w[Grin] > 0.6f ? v * 0.40f : v;
        }
        Look look, flying; float lookT, lookLen; int last = -1; Vector3 nod;
        /// <summary>The expression that is on right now, or null.</summary>
        public string Showing { get; private set; }
        /// <summary>Plays the flyer's expressions one after the other, without the long breaks.</summary>
        public bool Eager;
        /// <summary>Whoever poses the body turns the head by this much on top (degrees).</summary>
        public Vector3 Nod { get { return nod; } }
        /// <summary>Pulls one of the named expressions for a while.</summary>
        public void Show(string name, float seconds = 2.4f) { var l = Named(name); if (l == null) return; look = l; Showing = name; lookT = 0f; lookLen = seconds; turn = Random.Range(0.5f, 1.1f); }
        /// <summary>The next one of this flyer's own expressions; the favourite first.</summary>
        public void ShowNext(float seconds = 2.4f, bool favourite = false) { if (likes.Length == 0) return; last = favourite ? 0 : (last + 1) % likes.Length; Show(likes[last], seconds); }
        /// <summary>Lays the running expression over the resting face.</summary>
        Vector3 Pull(float dt, ref Vector2 want, ref bool away)
        {
            Vector3 head = Vector3.zero; if (look == null) return head; lookT += dt; if (lookT >= lookLen) { look = null; Showing = null; return head; }
            float k = Mathf.Clamp01(lookT / 0.20f) * Mathf.Clamp01((lookLen - lookT) / 0.34f); k = k * k * (3f - 2f * k); for (int i = 0; i < FistL; i++) if (i != Fist && i != Splay) goal[i] = Mathf.Lerp(goal[i], Part(look, i), k); head = look.head * k; if (look.away) { want = Vector2.Lerp(want, new Vector2(look.eyes.x * 20f, look.eyes.y * 11f), k); away = k > 0.5f; }
            switch (look.life)
            {
                case "laugh": { float b = Mathf.Sin(lookT * 24f); goal[Jaw] = Mathf.Max(0f, goal[Jaw] + 0.10f * b * k); head.x += 2.2f * b * k; break; }
                case "shiver": head.z += Mathf.Sin(lookT * 61f) * 1.1f * k; head.y += Mathf.Sin(lookT * 47f) * 0.9f * k; break;
                case "twitch": { float b = Mathf.Sin(lookT * 9f) * Mathf.Sin(lookT * 23f); goal[Squint] = Mathf.Max(goal[Squint], b * k); goal[UpL] = Mathf.Max(goal[UpL], b * k); head.z += 5f * b * k; break; }
                case "roll": { float a = Mathf.Clamp01((lookT - 0.15f) / 0.95f) * Mathf.PI; want = Vector2.Lerp(want, new Vector2(-Mathf.Cos(a) * 20f, Mathf.Sin(a) * 12f), k); away = true; head.y += Mathf.Cos(a) * -5f * k; break; }
                case "gulp": { float b = Mathf.Clamp01(1f - Mathf.Abs(lookT - 0.75f) / 0.22f); head.x += 5f * b; goal[Puff] *= 1f - b; break; }
                case "dart": want.x += Mathf.Sign(Mathf.Sin(lookT * 5.3f)) * 13f * k; away = true; break;
                case "flutter": { float b = lookT > 0.55f && lookT < 1.25f ? Mathf.Abs(Mathf.Sin((lookT - 0.55f) * 13.5f)) : 0f; Set(BlinkL, b * 0.95f); Set(BlinkR, b * 0.95f); break; }
            }
            return head;
        }

        public void Step(float dt)
        {
            if (dt <= 0f || !skin.enabled) return; dt = Mathf.Min(dt, 0.05f); t += dt; hurt = Mathf.Max(0f, hurt - dt * 1.5f); dizzy = Mathf.Max(0f, dizzy - dt); talk = Mathf.Max(0f, talk - dt); wink = Mathf.Max(0f, wink - dt); float hot = 0f; for (int i = 0; i < Count; i++) goal[i] = 0f;
            Vector3 going = a.Limp ? a.Velocity : Rush; float speed = going.magnitude; Quaternion head = a.Bones[Actor.Head].rotation; float rate = 9f; Vector2 want = Vector2.zero; float dartSize = 1f;
            switch (Mood)
            {
                case Mood.Rest: case Mood.Win:
                    for (int i = 0; i < Count; i++) goal[i] = rest[i]; if (Mood == Mood.Win) { if (wink <= 0f && nerve > 0.35f && Random.value < dt * 0.5f) wink = 0.55f; Set(Grin, 1f - rest[Sig]); Set(Up, 0.5f); goal[Angry] *= 0.3f; goal[Sad] *= 0.2f; }
                    if (likes.Length > 0) { if (look == null && (turn -= dt) <= 0f) { int pick = Random.value < 0.34f ? 0 : Random.Range(0, likes.Length); if (pick == last) pick = (pick + 1) % likes.Length; last = pick; Show(Mood == Mood.Win && nerve > 0.3f && Random.value < 0.5f ? (Random.value < 0.5f ? "laugh" : "cheer") : likes[pick], Random.Range(1.7f, 2.9f)); turn = Eager ? Random.Range(0.35f, 0.8f) : Random.Range(1.3f, 3.4f); } look1 = 1f; }
                    else
                    {
                        // now and then the face does something of its own
                        if ((turn -= dt) <= 0f) { turn = Random.Range(2.2f, 5f); look1 = Random.value; look2 = Random.value; } if (look1 < 0.22f) Set(Up, 0.7f); else if (look1 < 0.36f) { goal[Sig] *= 0.35f; Set(Smile, 0.8f); } else if (look1 < 0.46f) Set(Squint, 0.8f);
                        else if (look1 < 0.58f) { Set(look2 < 0.5f ? UpL : UpR, 1f); Set(Squint, 0.25f); } else if (look1 < 0.64f) { goal[Sig] *= 0.15f; Set(Press, 0.9f); Set(Up, 0.35f); } else if (look1 < 0.69f && nerve > 0.4f) { goal[Sig] *= 0.4f; Set(Sneer, 0.75f); } else if (look1 < 0.73f) { goal[Sig] *= 0.1f; Set(Puff, 0.55f); Set(Ooh, 0.25f); }
                    }
                    if (wink > 0f) { float b = Mathf.Sin(Mathf.Clamp01(wink / 0.55f) * Mathf.PI); b = Mathf.Clamp01(b * 1.6f); Set(look2 < 0.5f ? BlinkR : BlinkL, b); Set(look2 < 0.5f ? UpL : UpR, b * 0.8f); Set(Smile, b * 0.6f); } goal[Fist] = 0.12f; rate = 6f; break;
                case Mood.Aim:
                    for (int i = 0; i < Count; i++) goal[i] = rest[i] * (1f - Effort); Set(Grit, Effort * (1f - nerve * 0.3f)); Set(Grin, Effort * nerve * 0.4f); Set(Angry, Effort * (0.3f + 0.6f * nerve)); Set(Sad, Effort * (1f - nerve) * 0.9f); Set(Squint, Effort * 0.7f); Set(Wide, Effort * (1f - nerve) * 0.6f); Set(Sneer, Mathf.Clamp01(Effort * 2f - 1f) * nerve * 0.7f); Set(nerve > 0.5f ? UpL : UpR, (1f - Effort) * 0.35f); hot = Effort * 0.9f; goal[Fist] = 0.9f; dartSize = 0.5f; break;
                case Mood.Fly:
                {
                    if ((turn -= dt) <= 0f || mind < 0) { turn = Random.Range(0.9f, 2.1f); float pick = Random.value; mind = Random.value < nerve ? (pick < 0.45f ? 0 : pick < 0.75f ? 1 : 4) : (pick < 0.5f ? 2 : pick < 0.8f ? 3 : 5); if (air.Length > 0 && Random.value < 0.6f) { flying = Named(air[Random.Range(0, air.Length)]); if (flying != null) mind = 6; } }
                    float k = Mathf.Clamp01(speed / 14f); if (mind == 6 && flying != null) { for (int i = 0; i < Count; i++) goal[i] = Mathf.Max(goal[i], Part(flying, i) * Mathf.Lerp(0.6f, 1f, k)); if (flying.life == "laugh") Set(Jaw, 0.35f + 0.12f * Mathf.Sin(t * 24f)); } else if (mind == 0) { Set(Grin, k); Set(Up, 0.55f * k); Set(Jaw, 0.22f * k); Set(Wide, 0.3f * k); } else if (mind == 1) { Set(Sig, rest[Sig] > 0f ? 1f : 0f); Set(Smile, 0.8f); Set(Squint, 0.5f); Set(Angry, 0.4f); } else if (mind == 4) { Set(Jaw, 0.5f * k); Set(Tongue, k * (0.85f + 0.15f * Mathf.Sin(t * 23f))); Set(Grin, 0.35f * k); Set(Up, 0.8f * k); Set(Wide, 0.35f * k); } else if (mind == 5) { Set(Press, k); Set(Puff, 0.8f * k); Set(Wide, k); Set(Sad, k); Set(Up, 0.5f * k); } else if (mind == 2) { Set(Scream, 0.9f * k); Set(Wide, k); Set(Sad, 0.8f * k); Set(Up, 0.6f * k); } else { Set(Grit, k); Set(Wide, 0.8f * k); Set(Sad, k); }
                    float rush = Mathf.Clamp01((speed - 15f) / 16f); Set(Puff, rush * (0.45f + 0.45f * Mathf.Sin(t * 41f))); Set(Squint, rush * 0.35f); hot = 0.25f * k; goal[Splay] = 0.55f; break;
                }
                case Mood.Fall: Set(nerve > 0.75f ? Grit : Scream, 1f); hot = 0.3f; Set(Wide, 0.9f); Set(Up, 0.7f * (1f - nerve)); Set(Sad, 1f - nerve); Set(Angry, nerve * 0.7f); goal[Splay] = 1f; rate = 14f; break;
                case Mood.Swim: Set(Puff, 0.8f); Set(Wide, 0.5f); Set(Up, 0.4f); goal[Splay] = 0.4f; break;
                case Mood.Down:
                    Set(BlinkL, 0.42f); Set(BlinkR, 0.50f); Set(Sad, 0.8f); Set(Jaw, 0.20f + 0.07f * Mathf.Sin(t * 2.3f)); Set(Frown, 0.45f); if ((turn -= dt) <= 0f) { turn = Random.Range(1.6f, 3.6f); sweat = 0.7f; } sweat = Mathf.Max(0f, sweat - dt); if (sweat > 0f) { Set(Grit, 0.8f); goal[Jaw] *= 0.3f; Set(BlinkL, 0.95f); Set(BlinkR, 0.95f); } if (dizzy > 0.5f && sweat <= 0f) { float d = Mathf.Clamp01(dizzy - 0.5f); Set(Tongue, d); Set(Jaw, 0.42f * d); goal[Frown] *= 1f - d; Set(UpL, 0.7f * d); } hot = 0.35f; goal[Fist] = 0.25f; rate = 5f; break;
            }
            bool away = false; Vector3 lean = Vector3.zero; if (Mood == Mood.Rest || Mood == Mood.Win) lean = hurt > 0f ? Vector3.zero : Pull(dt, ref want, ref away); else { look = null; Showing = null; } if (look != null) rate = Mathf.Max(rate, 15f); nod = Vector3.Lerp(nod, lean, 1f - Mathf.Exp(-9f * dt));
            // pain wins over everything else for a moment
            if (hurt > 0f) { float w = Mathf.Clamp01(hurt * 1.6f); for (int i = Jaw; i <= Sig; i++) goal[i] *= 1f - w; goal[Scream] *= 1f - w; goal[Press] *= 1f - w; goal[Tongue] *= 1f - w; goal[UpL] *= 1f - w; goal[UpR] *= 1f - w; goal[Smirk] *= 1f - w; goal[Kiss] *= 1f - w; Set(Sneer, w * 0.8f); goal[Wide] *= 1f - w; Set(BlinkL, w); Set(BlinkR, w); Set(Grit, w); Set(Sad, w * 0.9f); Set(Squint, w); goal[Fist] = Mathf.Max(goal[Fist], w * 0.8f); goal[Splay] *= 1f - w; rate = 26f; }
            if (Mouth()) rate = Mathf.Max(rate, 30f); else if (talk > 0f) { float w = talk / talkLen, open = talkWide * Mathf.Sin(Mathf.Clamp01(1f - w) * Mathf.PI * 0.92f + 0.22f) * (0.78f + 0.22f * Mathf.Sin(t * 27f)); for (int i = Smile; i <= Sig; i++) goal[i] *= 1f - Mathf.Clamp01(open); goal[Scream] *= 1f - Mathf.Clamp01(open); goal[Tongue] = 0f; Set(loud ? Scream : Jaw, open); rate = Mathf.Max(rate, 22f); }
            if (Grip >= 0f) { goal[Fist] = Mathf.Max(goal[Fist] * (1f - Grip), Grip); goal[Splay] *= 1f - Grip; }
            goal[FistL] = Grip < 0f && CurlL >= 0f ? CurlL : goal[Fist]; goal[FistR] = Grip < 0f && CurlR >= 0f ? CurlR : goal[Fist];
            // blinking
            if ((blink -= dt) <= 0f) { blink = Random.value < 0.18f ? 0.22f : Random.Range(1.8f, 5.2f); blinkT = 0f; } if (blinkT < 1f) { blinkT += dt / 0.17f; float b = Mathf.Sin(Mathf.Clamp01(blinkT) * Mathf.PI); Set(BlinkL, b); Set(BlinkR, b); }
            // the lids ride on the eyes: they sink when the flyer looks down and lift when looking up
            Set(BlinkL, lidDown * 0.30f); Set(BlinkR, lidDown * 0.30f); Set(Wide, lidUp * 0.35f);
            if (goal[BlinkL] > 0.3f) goal[Wide] *= 1f - goal[BlinkL];
            float e = 1f - Mathf.Exp(-rate * dt), quick = 1f - Mathf.Exp(-34f * dt);
            for (int i = 0; i < Count; i++) { if (at[i] < 0) continue; if (i == MidL || i == MidR) { float b = Mathf.Clamp01(now[i - MidL]); now[i] = goal[i] = 4f * b * (1f - b); } else now[i] = woke ? Mathf.Lerp(now[i], goal[i], i <= BlinkR || i == Puff ? quick : e) : goal[i]; if (i == Tongue) now[i] = Mathf.Min(now[i], Mathf.Clamp01((now[Jaw] + now[Scream] - now[Grit] * 0.5f - 0.15f) * 4f)); /* never through closed lips */ float v = Mathf.Round(Mathf.Clamp(now[i], 0f, 1.1f) * 200f) * 0.5f; if (v != sent[i]) { sent[i] = v; skin.SetBlendShapeWeight(at[i], v); if (beard != null && atBeard[i] >= 0) beard.SetBlendShapeWeight(atBeard[i], v); } } woke = true; flush = Mathf.Lerp(flush, Mathf.Max(hot, hurt * 0.5f), 1f - Mathf.Exp(-2.2f * dt)); Paint();

            // eyes: towards what matters, with little darts; round and round after a bad knock
            if (eyeL == null || eyeR == null) return;
            if (away) dart = 0.5f; else if (HasGaze) { Vector3 d = Quaternion.Inverse(head) * (Gaze - eyeL.position).normalized; if (d.z > 0.2f) want = new Vector2(Mathf.Atan2(d.x, d.z), Mathf.Atan2(d.y, d.z)) * Mathf.Rad2Deg; }
            else if (speed > 3f) { Vector3 d = Quaternion.Inverse(head) * (going / speed); if (d.z > -0.2f) want = new Vector2(Mathf.Atan2(d.x, Mathf.Max(0.3f, d.z)), Mathf.Atan2(d.y, Mathf.Max(0.3f, d.z))) * Mathf.Rad2Deg; }
            if (away) eyeTo = Vector2.zero; else if ((dart -= dt) <= 0f) { dart = Random.Range(0.35f, 1.9f); eyeTo = Random.value < 0.45f ? Vector2.zero : new Vector2(Random.Range(-11f, 11f), Random.Range(-5f, 5f)) * dartSize; }
            want += eyeTo; want.x = Mathf.Clamp(want.x, -21f, 21f); want.y = Mathf.Clamp(want.y, -12f, 12f); eye = Vector2.Lerp(eye, want, 1f - Mathf.Exp(-22f * dt)); float daze = Mathf.Clamp01(dizzy * 0.7f) * (hurt > 0.5f ? 0f : 1f), r = 15f * daze; Vector2 keep = eye * (1f - daze); lidDown = Mathf.Clamp01(-keep.y / 12f); lidUp = Mathf.Clamp01(keep.y / 12f);
            Turn(eyeL, keep.x + Mathf.Cos(t * 7.5f) * r, keep.y + Mathf.Sin(t * 7.5f) * r * 0.8f, now[BlinkL] + now[Squint] * 0.2f); Turn(eyeR, keep.x - Mathf.Cos(t * 7.5f + 0.9f) * r, keep.y + Mathf.Sin(t * 7.5f + 0.9f) * r * 0.8f, now[BlinkR] + now[Squint] * 0.2f);
        }
        /// <summary>The eyes stand well forward; while the lids close they give way a little, so that round eyes never show through.</summary>
        static void Turn(Transform eye, float yaw, float pitch, float shut) { eye.localRotation = Quaternion.Euler(-pitch, yaw, 0f); eye.localScale = Vector3.one * (1f - 0.14f * Mathf.Clamp01(shut * 1.15f)); }
    }
}

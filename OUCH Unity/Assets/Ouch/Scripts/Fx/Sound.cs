// Everything you hear. Clips are your own library from Resources/Ouch/Audio.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class Sound : MonoBehaviour
    {
        static Sound me; readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>(); AudioSource[] pool; int next; AudioSource music, wind, tension, slide; AudioSource[] beds; Bed[] scene; float eventAt; readonly Dictionary<string, float> loud = new Dictionary<string, float>(); float musicVol = 0.55f, sfxVol = 1f, voiceAt = -9f, musicDuck = 1f; string musicName;
        readonly Dictionary<string, float> lastAt = new Dictionary<string, float>();
        public static readonly string[] Tracks = { "nerve-damage", "beachside-rebels", "clowning-around", "elizabeth-instrumental", "insatiable-human", "johnny-silverhand-instrumental", "profiteers-instrumental", "punk-rock-holiday", "ship-of-theseus", "two-atomic-heroes-instrumental" };
        public static readonly string[] TrackNames = { "Nerve Damage", "Beachside Rebels", "Clowning Around", "Elizabeth (Instrumental)", "Insatiable Human", "Johnny Silverhand (Instrumental)", "Profiteers (Instrumental)", "Punk Rock Holiday", "Ship of Theseus", "Two Atomic Heroes (Instrumental)" };

        public static void Create(Transform parent)
        {
            var go = new GameObject("Sound"); go.transform.SetParent(parent, false); me = go.AddComponent<Sound>(); me.pool = new AudioSource[20];
            for (int i = 0; i < me.pool.Length; i++) { var s = new GameObject("voice" + i).AddComponent<AudioSource>(); s.transform.SetParent(go.transform, false); s.playOnAwake = false; s.spatialBlend = 0.85f; s.rolloffMode = AudioRolloffMode.Linear; s.minDistance = 6f; s.maxDistance = 95f; s.dopplerLevel = 0f; me.pool[i] = s; }
            me.music = me.Loop("music"); me.beds = new AudioSource[6]; for (int i = 0; i < me.beds.Length; i++) me.beds[i] = me.Loop("bed" + i); me.Levels(); me.wind = me.Loop("wind"); me.tension = me.Loop("tension"); me.slide = me.Loop("slide");
            me.wind.clip = me.Clip("air/air_wind_01"); me.tension.clip = me.Clip("sling/sl_tension_02"); me.slide.clip = me.Clip("body/body_slide_01"); foreach (var s in new[] { me.wind, me.tension, me.slide }) { s.volume = 0f; if (s.clip != null) s.Play(); }
        }
        AudioSource Loop(string n) { var s = new GameObject(n).AddComponent<AudioSource>(); s.transform.SetParent(transform, false); s.loop = true; s.playOnAwake = false; s.spatialBlend = 0f; return s; }
        AudioClip Clip(string path) { AudioClip c; if (!clips.TryGetValue(path, out c)) { c = Resources.Load<AudioClip>("Ouch/Audio/" + path); clips[path] = c; } return c; }

        public static void Volumes(float musicV, float sfxV) { if (me == null) return; me.musicVol = musicV * 0.6f; me.sfxVol = sfxV; }
        public static void Play(string path, Vector3 at, float vol = 1f, float pitch = 1f, float spread = 0.07f) { if (me != null) me.Fire(path, at, vol, pitch * Random.Range(1f - spread, 1f + spread), 0.85f); }
        public static void Ui(string path, float vol = 0.7f, float pitch = 1f) { if (me != null) me.Fire("ui/" + path, Vector3.zero, vol, pitch, 0f); }
        public static void Flat(string path, float vol = 1f, float pitch = 1f) { if (me != null) me.Fire(path, Vector3.zero, vol, pitch, 0f); }
        /// <summary>Plays "name_01".."name_0n" at random, never more often than the gap allows.</summary>
        public static void Any(string stem, int count, Vector3 at, float vol = 1f, float pitch = 1f, float gap = 0.04f, string format = "00", int first = 1)
        {
            if (me == null) return; float was; if (me.lastAt.TryGetValue(stem, out was) && Time.unscaledTime - was < gap) return; me.lastAt[stem] = Time.unscaledTime; Play(stem + (first + Random.Range(0, count)).ToString(format), at, vol, pitch);
        }
        void Fire(string path, Vector3 at, float vol, float pitch, float spatial)
        {
            var c = Clip(path); float even; if (loud.TryGetValue(path, out even)) vol *= even; if (c == null || vol * sfxVol < 0.01f) return; AudioSource s = null; for (int i = 0; i < pool.Length; i++) { var q = pool[(next + i) % pool.Length]; if (!q.isPlaying) { s = q; next = (next + i + 1) % pool.Length; break; } } if (s == null) { s = pool[next]; next = (next + 1) % pool.Length; }
            s.transform.position = at; s.spatialBlend = spatial; s.clip = c; s.volume = Mathf.Clamp01(vol * sfxVol); s.pitch = pitch * Mathf.Lerp(1f, Mathf.Clamp(Time.timeScale, 0.35f, 1f), 0.6f); s.Play();
        }

        // ---------------------------------------------------------------- moments
        public static void Hit(Stuff s, float strength, Vector3 at)
        {
            float v = Mathf.Clamp(0.35f + strength * 0.4f, 0.3f, 1f); bool heavy = strength > 1.1f; string w = heavy ? "heavy" : strength > 0.55f ? "medium" : "light";
            switch (s)
            {
                case Stuff.Glass: Any("impacts/impactGlass_" + (heavy ? "heavy" : "medium") + "_", heavy ? 3 : 2, at, v, 1f, 0.05f, "000", 0); break;
                case Stuff.Metal: if (heavy) { Any("impacts/impactMetal_heavy_", 3, at, v, 1f, 0.05f, "000", 0); Any("breaks/brk_metal_hit_", 3, at, v * 0.8f); if (strength > 1.6f) Any("dst/dst_bend_", 2, at, v * 0.8f); } else if (w == "medium") { if (Random.value < 0.5f) Any("impacts/impactMetal_medium_", 2, at, v, 1f, 0.05f, "000", 0); else Any("impacts/impactTin_medium_", 2, at, v, 1f, 0.05f, "000", 0); Any("dst/dst_rattle_", 3, at, v * 0.5f); } else Any("impacts/impactMetal_light_", 2, at, v, 1f, 0.05f, "000", 0); break;
                case Stuff.Wood: if (heavy) { Any("impacts/impactWood_heavy_", 3, at, v, 1f, 0.05f, "000", 0); Any("breaks/crash_wooden_", 3, at, v * 0.7f); } else if (w == "medium") Any(Random.value < 0.5f ? "impacts/impactPlank_medium_" : "impacts/impactWood_medium_", 2, at, v, 1f, 0.05f, "000", 0); else Any("impacts/impactWood_light_", 2, at, v, 1f, 0.05f, "000", 0); break;
                case Stuff.Plastic: Any("impacts/impactSoft_" + (heavy ? "heavy" : "medium") + "_", 2, at, v, 1.35f, 0.05f, "000", 0); Any("body/body_bounce_", 2, at, v * 0.7f, 1.2f); break;
                case Stuff.Leaf: Any("nat/nat_leaves_", 2, at, v); if (heavy) Play("nat/nat_branch_01", at, v); break;
                case Stuff.Soft: Any("impacts/impactSoft_" + (heavy ? "heavy" : "medium") + "_", 2, at, v, 1f, 0.05f, "000", 0); break;
                default: Any("impacts/impactGeneric_light_", 3, at, v, 0.85f, 0.05f, "000", 0); break;
            }
        }
        public static void Break(Stuff s, float strength, Vector3 at)
        {
            float v = Mathf.Clamp(0.6f + strength * 0.25f, 0.5f, 1f);
            switch (s) { case Stuff.Glass: Any("breaks/crash_glass_", 5, at, v); Any("dst/dst_glass_", 2, at, v * 0.7f); break; case Stuff.Wood: Any("breaks/brk_wood_breaking_", 3, at, v); Any("dst/dst_splinter_", 2, at, v * 0.7f); break; case Stuff.Leaf: Play("nat/nat_branch_01", at, v); Any("breaks/brk_wood_breaking_", 3, at, v * 0.8f); break; case Stuff.Stone: Any("breaks/brk_rock_breaking_", 2, at, v); Any("dst/dst_rubble_", 1, at, v * 0.7f); break; case Stuff.Plastic: Play("fx/fx_pop_0" + Random.Range(1, 5), at, v); break; default: Any("breaks/crash_metal_", 3, at, v); Any("dst/dst_metal_fall_", 2, at, v * 0.6f); break; }
        }
        public static void Thump(int rank, Vector3 at) { Any("body/body_land_", 3, at, 0.45f + rank * 0.18f, 1.05f - rank * 0.06f, 0.07f); if (rank >= 2) Any("impacts/impactPunch_heavy_", 2, at, 0.75f, 0.9f, 0.09f, "000", 0); }
        public static void Crack(Vector3 at) { Any("breaks/brk_breaking_", 2, at, 0.8f, 1.35f); }
        public static void Explosion(Vector3 at, float size) { Any("fx/fx_heavy_", 3, at, 1f, 1.02f - size * 0.06f, 0.05f); Any("fx/fx_blast_", 4, at, 0.85f, 1f, 0.05f); Any("fx/fx_far_", 2, at, 0.5f, 0.9f, 0.3f); if (size > 1.2f) Any("dst/dst_rubble_", 1, at, 0.6f); }
        public static void Splash(Vector3 at, float size) { Any("water/water_splash_", 5, at, Mathf.Clamp(0.35f + size * 0.35f, 0.3f, 1f), 1.12f - size * 0.12f, 0.08f); if (size > 1.2f) Any("wp/wp_crash_", 2, at, 0.8f); }
        /// <summary>Voices share the library's takes; pitch and take keep each flyer recognisable.</summary>
        public static void Voice(string kind, FlyerInfo f, Vector3 at, float vol = 0.9f, float gap = 0.5f)
        {
            if (me == null || Time.unscaledTime - me.voiceAt < gap) return; me.voiceAt = Time.unscaledTime; bool she = f != null ? f.Female : Random.value < 0.5f; if (f != null && f.voice == "mime") { Face.Speak(f, kind); if (kind == "scream" || kind == "yell") Play("fx/fx_pop_0" + Random.Range(1, 5), at, vol * 0.8f, 1.2f); return; }
            // the library has its own male and female takes of everything but one: men yell where women scream
            string k = kind == "yell" && she ? "scream" : kind == "scream" && !she ? "yell" : kind; int[] set; if (!takes.TryGetValue(k + (she ? "F" : "M"), out set)) return; string clip = "voice/voice_" + k + "_0" + set[Random.Range(0, set.Length)]; float pitch = (f != null ? f.pitch : Random.Range(0.9f, 1.15f)) * Random.Range(0.96f, 1.04f); if (f != null) Face.Speak(f, kind, clip, pitch); Play(clip, at, vol, pitch, 0f);
        }

        // ---------------------------------------------------------------- beds
        public static void Wind(float speed, bool airborne) { if (me == null) return; float w = airborne ? M.Smooth(8f, 40f, speed) : 0f; me.wind.volume = M.Ease(me.wind.volume, w * 0.8f * me.sfxVol, 6f, Time.unscaledDeltaTime); me.wind.pitch = 0.8f + w * 0.7f; }
        public static void Tension(float load) { if (me == null) return; me.tension.volume = M.Ease(me.tension.volume, load * 0.5f * me.sfxVol, 14f, Time.unscaledDeltaTime); me.tension.pitch = 0.75f + load * 0.6f; }
        public static void Slide(float amount) { if (me == null) return; me.slide.volume = M.Ease(me.slide.volume, amount * 0.55f * me.sfxVol, 10f, Time.unscaledDeltaTime); me.slide.pitch = 0.8f + amount * 0.4f; }
        struct Bed { public string clip; public float vol, breath; public Bed(string c, float v, float b) { clip = c; vol = v; breath = b; } }
        static readonly Dictionary<string, int[]> takes = new Dictionary<string, int[]> { { "gruntM", new[] { 1, 2, 3, 4 } }, { "gruntF", new[] { 5, 6 } }, { "painM", new[] { 1, 2, 3, 6 } }, { "painF", new[] { 4, 5 } }, { "screamF", new[] { 1, 2, 3, 4, 5, 6 } }, { "yellM", new[] { 1, 2, 3, 4, 5, 6, 7 } }, { "surpriseM", new[] { 1, 2 } }, { "surpriseF", new[] { 3, 4 } }, { "swimM", new[] { 1 } }, { "swimF", new[] { 2 } } };
        // Several recorded beds per level, each breathing at its own rate, plus passing events.
        static readonly Dictionary<string, Bed[]> places = new Dictionary<string, Bed[]>
        {
            { "downtown", new[] { new Bed("ambience/amb_city_traffic", 0.30f, 0.05f), new Bed("uj/uj_crowd_01", 0.13f, 0.11f), new Bed("uj/uj_birds_01", 0.10f, 0.07f), new Bed("uj/uj_wind_01", 0.08f, 0.09f), new Bed("uj/uj_hum_01", 0.06f, 0.04f), new Bed("uj/uj_rail_01", 0.05f, 0.03f) } },
            { "waterpark", new[] { new Bed("ambience/amb_pool", 0.28f, 0.05f), new Bed("wp/wp_crowd_01", 0.13f, 0.09f), new Bed("wp/wp_kids_01", 0.10f, 0.06f), new Bed("wp/wp_river_01", 0.10f, 0.08f), new Bed("wp/wp_waves_01", 0.12f, 0.12f), new Bed("wp/wp_pump_01", 0.05f, 0.04f) } },
            { "themepark", new[] { new Bed("wp/wp_crowd_01", 0.20f, 0.07f), new Bed("uj/uj_crowd_01", 0.10f, 0.05f), new Bed("wp/wp_kids_01", 0.08f, 0.06f), new Bed("uj/uj_wind_01", 0.09f, 0.10f) } },
        };
        static readonly Dictionary<string, string[]> events = new Dictionary<string, string[]> { { "downtown", new[] { "uj/uj_car_01", "uj/uj_bus_01", "veh/veh_pass_01", "uj/uj_siren_01", "uj/uj_jack_01", "uj/uj_train_01", "uj/uj_bell_01" } }, { "waterpark", new[] { "wp/wp_whistle_01", "wp/wp_kid_01", "wp/wp_drip_01", "wp/wp_drip_02", "wp/wp_bubbles_01" } }, { "themepark", new[] { "breaks/crash_bell_01", "breaks/crash_bell_02", "wp/wp_kid_01", "uj/uj_bell_01", "fx/fx_crackle_01", "fx/fx_far_01", "fx/fx_far_02" } } };
        string place;
        public static void Ambience(string level) { if (me == null || me.place == level) return; me.place = level; Bed[] b = null; if (level != null) places.TryGetValue(level, out b); me.scene = b; for (int i = 0; i < me.beds.Length; i++) { var s = me.beds[i]; s.Stop(); s.clip = b != null && i < b.Length ? me.Clip(b[i].clip) : null; s.volume = 0f; if (s.clip != null) s.Play(); } me.eventAt = Time.unscaledTime + 6f; }
        /// <summary>Loudness of every clip, measured when the library was built, so nothing jumps out.</summary>
        void Levels() { var t = Resources.Load<TextAsset>("Ouch/Data/loudness"); if (t == null) return; foreach (var line in t.text.Split('\n')) { int i = line.LastIndexOf(' '); float v; if (i > 0 && float.TryParse(line.Substring(i + 1).Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out v)) loud[line.Substring(0, i)] = Mathf.Lerp(1f, v, 0.75f); } }
        void Beds()
        {
            if (scene == null) return; float t = Time.unscaledTime, dt = Time.unscaledDeltaTime; for (int i = 0; i < scene.Length && i < beds.Length; i++) { float want = scene[i].vol * (0.72f + 0.28f * Mathf.Sin(t * scene[i].breath * 6.283f + i * 1.7f)) * sfxVol; beds[i].volume = M.Ease(beds[i].volume, want, 0.8f, dt); }
            if (t < eventAt) return; eventAt = t + Random.Range(9f, 22f); string[] e; if (OuchGame.I == null || OuchGame.I.Rig == null || !events.TryGetValue(place, out e)) return; Vector3 off = Random.onUnitSphere; off.y = 0.1f; Play(e[Random.Range(0, e.Length)], OuchGame.I.Rig.transform.position + off.normalized * Random.Range(22f, 45f), 0.45f);
        }
        public static string Music { get { return me != null ? me.musicName : null; } }
        public static void PlayMusic(string name)
        {
            if (me == null || me.musicName == name) return; me.musicName = name; if (name == null) { me.music.Stop(); return; }
            var c = Resources.Load<AudioClip>("Ouch/Music/" + name); if (c == null) return; me.music.clip = c; me.music.volume = 0f; me.music.Play();
        }
        public static void Duck(float to) { if (me != null) me.musicDuck = to; }
        void Update() { Beds(); musicDuck = Mathf.MoveTowards(musicDuck, 1f, Time.unscaledDeltaTime * 0.8f); music.volume = M.Ease(music.volume, musicVol * musicDuck, 3f, Time.unscaledDeltaTime); music.pitch = M.Ease(music.pitch, Mathf.Lerp(0.72f, 1f, Mathf.Clamp01(Time.timeScale * 1.3f)), 9f, Time.unscaledDeltaTime); }
    }
}

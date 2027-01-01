// Saved progress: Ouch Bucks, owned flyers and levels, bests, medals, missions, settings.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    [Serializable] public class Settings { public float music = 0.8f, sfx = 1f; public bool slowMo = true, haptics = true, batterySaver = false, faceCam = true; public int quality = 1; }
    [Serializable] public class Tally { public string key; public long value; }
    [Serializable]
    public class SaveData
    {
        public int version = 1; public long bucks = 0; public string flyer = "noah", level = "downtown", scene = "street"; public List<string> flyers = new List<string> { "noah" }, levels = new List<string> { "downtown" }, claimed = new List<string>(), scenes = new List<string> { "street" }; public List<Tally> tallies = new List<Tally>(); public Settings settings = new Settings(); public string day = ""; public int runs; public bool taught, testAccess = true; public long launchAt; public int launchUsed;
    }
    /// <summary>A painted set behind the flyer in the gallery.</summary>
    [Serializable] public class SceneDef { public string id, name, blurb, image; public int price, accent; public float cropY, horizon, foot; }
    [Serializable] public class SceneFile { public SceneDef[] list; }
    [Serializable] public class MissionDef { public string id, name, text, level, metric, difficulty, mode; public float goal; public int reward; }
    [Serializable] public class MissionFile { public MissionDef[] daily, legendary; }

    public static class Progress
    {
        const string Key = "ouch.save.v1"; static SaveData d; static readonly Dictionary<string, Tally> map = new Dictionary<string, Tally>(); static MissionFile missions; public static readonly Dictionary<string, float> Run = new Dictionary<string, float>();
        public static SaveData Data { get { if (d == null) Load(); return d; } }
        static void Load() { try { string s = PlayerPrefs.GetString(Key, ""); d = string.IsNullOrEmpty(s) ? new SaveData() : JsonUtility.FromJson<SaveData>(s); } catch (Exception) { d = null; } if (d == null) d = new SaveData(); if (d.flyers.Count == 0) d.flyers.Add("noah"); if (d.levels.Count == 0) d.levels.Add("downtown"); map.Clear(); foreach (var t in d.tallies) map[t.key] = t; }
        public static void Save() { if (d == null) return; PlayerPrefs.SetString(Key, JsonUtility.ToJson(d)); PlayerPrefs.Save(); }
        public static long Get(string k) { Tally t; if (d == null) Load(); return map.TryGetValue(k, out t) ? t.value : 0; }
        public static void Set(string k, long v) { Tally t; if (d == null) Load(); if (!map.TryGetValue(k, out t)) { t = new Tally { key = k }; map[k] = t; d.tallies.Add(t); } t.value = v; }
        public static bool Best(string k, long v) { if (v <= Get(k)) return false; Set(k, v); return true; }
        /// <summary>Counts something towards missions and lifetime stats.</summary>
        public static void Count(string metric, long n) { float v; Run.TryGetValue(metric, out v); Run[metric] = v + n; Set("all." + metric, Get("all." + metric) + n); NewDay(); Set("day." + metric, Get("day." + metric) + n); }
        /// <summary>Records a best-of-run number (distance, combo, air time...).</summary>
        public static void Peak(string metric, float v) { Run[metric] = v; Best("top." + metric, (long)(v * 100f)); }
        /// <summary>The most this player ever managed of something in one run.</summary>
        public static float Top(string metric) { return Get("top." + metric) / 100f; }

        public static bool Owns(FlyerInfo f) { return f.price <= 0 || Data.flyers.Contains(f.id); }
        public static bool Owns(LevelDef l) { return l.price <= 0 || Data.levels.Contains(l.id); }
        public static bool Buy(FlyerInfo f) { if (Owns(f) || Data.bucks < f.price) return false; Data.bucks -= f.price; Data.flyers.Add(f.id); Save(); return true; }
        public static bool Buy(LevelDef l) { if (Owns(l) || Data.bucks < l.price) return false; Data.bucks -= l.price; Data.levels.Add(l.id); Save(); return true; }

        static SceneDef[] scenes; public static SceneDef[] Scenes { get { if (scenes == null) { var t = Resources.Load<TextAsset>("Ouch/Data/scenes"); scenes = t != null ? JsonUtility.FromJson<SceneFile>(t.text).list : new SceneDef[0]; } return scenes; } }
        public static SceneDef Scene { get { foreach (var s in Scenes) if (s.id == Data.scene) return s; return Scenes.Length > 0 ? Scenes[0] : null; } }
        public static bool Owns(SceneDef s) { return s.price <= 0 || Data.scenes.Contains(s.id); }
        public static bool Buy(SceneDef s) { if (Owns(s) || Data.bucks < s.price) return false; Data.bucks -= s.price; Data.scenes.Add(s.id); Save(); return true; }

        // ---- missions
        public static MissionFile Missions { get { if (missions == null) { var t = Resources.Load<TextAsset>("Ouch/Data/missions"); missions = t != null ? JsonUtility.FromJson<MissionFile>(t.text) : new MissionFile { daily = new MissionDef[0], legendary = new MissionDef[0] }; } return missions; } }
        public static string Today { get { return DateTime.Now.ToString("yyyyMMdd"); } }
        /// <summary>For finishing all three daily challenges of a level.</summary>
        public const int DailyBonus = 540;
        /// <summary>A new date clears yesterday's counters and claims.</summary>
        static void NewDay()
        {
            if (Data.day == Today) return; Data.day = Today; Data.claimed.RemoveAll(c => c.Length > 8 && c.StartsWith("20") && !c.StartsWith(Today)); foreach (var t in Data.tallies) if (t.key.StartsWith("day.")) t.value = 0;
        }
        /// <summary>Three per level per day, three different things to do, the same for everyone.</summary>
        public static List<MissionDef> Daily(string level)
        {
            var picked = new List<MissionDef>(); uint h = 2166136261; foreach (char c in level + Today) h = (h ^ c) * 16777619; foreach (var diff in new[] { "easy", "medium", "hard" })
            {
                var pool = new List<MissionDef>(); foreach (var m in Missions.daily) if (m.level == level && m.difficulty == diff && !picked.Exists(p => p.metric == m.metric)) pool.Add(m); if (pool.Count == 0) continue; h ^= h << 13; h ^= h >> 17; h ^= h << 5; picked.Add(pool[(int)(h % (uint)pool.Count)]);
            }
            return picked;
        }
        public static bool Done(MissionDef m, bool daily) { return Data.claimed.Contains(daily ? Today + m.id : m.id); }
        /// <summary>After a run: pays every mission it completed and returns them.</summary>
        public static List<MissionDef> Settle(string level)
        {
            NewDay(); var won = new List<MissionDef>(); var today = Daily(level); foreach (var m in today) Check(m, true, won); string all = Today + "all." + level; if (today.Count == 3 && !Data.claimed.Contains(all) && today.TrueForAll(m => Done(m, true))) { Data.claimed.Add(all); Data.bucks += DailyBonus; won.Add(new MissionDef { id = all, name = "ALL THREE DAILIES", reward = DailyBonus }); }
            foreach (var m in Missions.legendary) if (m.level == level) Check(m, false, won); return won;
        }
        /// <summary>How far along a mission is: today's count, the lifetime count, or this run's number.</summary>
        public static float Value(MissionDef m, bool daily) { if (m.mode == "sum") { if (daily) NewDay(); return Get((daily ? "day." : "all.") + m.metric); } float v; if (Run.TryGetValue(m.metric, out v)) return v; if (m.metric.EndsWith("Run") && Run.TryGetValue(m.metric.Substring(0, m.metric.Length - 3), out v)) return v; return 0f; }
        static void Check(MissionDef m, bool daily, List<MissionDef> won) { if (Done(m, daily) || Value(m, daily) < m.goal) return; Data.claimed.Add(daily ? Today + m.id : m.id); Data.bucks += m.reward; won.Add(m); }
        public static void Reset() { PlayerPrefs.DeleteKey(Key); d = null; Load(); }
    }
}

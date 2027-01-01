// The trophy shelf, from the web game's career.js.
using System;
using UnityEngine;

namespace Ouch
{
    [Serializable] public class TrophyDef { public string id, cat, title, brief, stat; public float goal; public int reward, inverse; }
    [Serializable] public class TrophyFile { public TrophyDef[] list; }

    public static class Trophies
    {
        static TrophyDef[] all; public static TrophyDef[] All { get { if (all == null) { var t = Resources.Load<TextAsset>("Ouch/Data/trophies"); all = t != null ? JsonUtility.FromJson<TrophyFile>(t.text).list : new TrophyDef[0]; } return all; } }
        public static bool Has(TrophyDef a) { return Progress.Data.claimed.Contains("trophy." + a.id); }
        public static int Won() { int n = 0; foreach (var a in All) if (Has(a)) n++; return n; }
        public static int Medals() { int n = 0; foreach (var d in Arena.All) n += (int)Progress.Get("medal." + d.id); return n; }

        /// <summary>Where each trophy reads its number from.</summary>
        static float Stat(string s)
        {
            if (s.StartsWith("top.")) return Progress.Top(s.Substring(4)); if (s.StartsWith("all.")) return Progress.Get(s); if (s.StartsWith("arena.")) return Progress.Get(s) / 100f; int n = 0;
            switch (s)
            {
                case "medals": return Medals(); case "runs": return Progress.Data.runs; case "games": foreach (var d in Arena.All) if (Progress.Get("medal." + d.id) > 0) n++; return n; case "golds": foreach (var d in Arena.All) if (Progress.Get("medal." + d.id) >= 3) n++; return n;
                case "maps": foreach (var l in LevelDef.All) if (Progress.Get("flown." + l.id) > 0) n++; return n; case "score": foreach (var l in LevelDef.All) n = Mathf.Max(n, (int)Mathf.Min(2e9f, Progress.Get("best." + l.id))); return n;
                case "cups": { string cup = null; bool full = true; foreach (var d in Arena.All) { if (d.cup != cup) { if (cup != null && full) n++; cup = d.cup; full = true; } if (Progress.Get("medal." + d.id) <= 0) full = false; } if (cup != null && full) n++; return n; }
                default: return 0f;
            }
        }
        /// <summary>Hands out anything newly earned. Returns the last one, for a banner.</summary>
        public static TrophyDef Check() { TrophyDef got = null; foreach (var a in All) { if (Has(a)) continue; float v = Stat(a.stat); if (a.inverse != 0 ? v <= 0f || v > a.goal : v < a.goal) continue; Progress.Data.claimed.Add("trophy." + a.id); Progress.Data.bucks += a.reward; got = a; } return got; }
    }
}

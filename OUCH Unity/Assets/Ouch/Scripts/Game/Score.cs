// The scoring rules, ported one for one from scoring.js, impact.js and the
// per-level sheets in config.js.
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public sealed class ScoreSheet
    {
        public int basePoints = 150, npc = 2500, minProp = 500, explosion = 12000, fountain = 60000, landing = 130, biker = 2500, truckBed = 4000, chimney = 12000, shop = 20000;
        public float refSpeed = 6f, maxFactor = 3f, propScale = 1f, beatScale = 1f, comboWindow = 3f, comboStep = 0.5f; public int comboMax = 25;
        public int[] mileAt = { 7, 12, 18, 24, 32, 42, 52 }, milePay = { 3000, 12000, 30000, 65000, 150000, 250000, 500000 };
        public int perMetre = 100, freeMetres = 12, newObject = 300, newType = 600, topple = 400, destroy = 5000, vehicle = 800, chain = 1500, nearMiss = 200;
        public int[] tier = { 0, 180, 800, 1800 }, glass = { 0, 0, 3500, 8000, 14000, 22000, 32000, 45000 }, timber = { 0, 900, 2200, 4200, 6800, 10000, 14000, 19000 };
        public int scorePerBuck = 1000, wreckedPerBuck = 10, comboPerBuck = 20;

        public static ScoreSheet For(string level)
        {
            if (level == "waterpark") return new ScoreSheet { basePoints = 135, npc = 1900, explosion = 8000, fountain = 30000, landing = 100, biker = 1800, truckBed = 2800, chimney = 8000, shop = 12000, refSpeed = 7f, maxFactor = 2.9f, propScale = 0.75f, beatScale = 0.6f, comboWindow = 2.6f, comboStep = 0.45f, comboMax = 20,
                mileAt = new[] { 5, 10, 17, 24, 32, 42, 52 }, milePay = new[] { 3000, 12000, 26000, 52000, 100000, 180000, 340000 }, perMetre = 18, freeMetres = 25, newObject = 270, newType = 540, topple = 360, destroy = 4400, vehicle = 700, chain = 1300, nearMiss = 150,
                tier = new[] { 0, 165, 720, 1600 }, glass = new[] { 0, 0, 2500, 5500, 9500, 15000, 22000, 30000 }, timber = new[] { 0, 700, 1700, 3200, 5100, 7500, 10500, 14000 }, scorePerBuck = 900, wreckedPerBuck = 18, comboPerBuck = 18 };
            if (level == "themepark") return new ScoreSheet { basePoints = 140, npc = 2050, explosion = 9000, fountain = 40000, landing = 95, biker = 1800, truckBed = 2500, chimney = 8000, shop = 12000, refSpeed = 7.5f, maxFactor = 2.95f, propScale = 0.8f, beatScale = 0.68f, comboWindow = 2.8f, comboStep = 0.48f, comboMax = 22,
                mileAt = new[] { 5, 14, 20, 28, 36, 46, 56 }, milePay = new[] { 2800, 11000, 24000, 50000, 105000, 180000, 340000 }, perMetre = 27, freeMetres = 18, newObject = 280, newType = 560, topple = 380, destroy = 4600, vehicle = 750, chain = 1350, nearMiss = 160,
                tier = new[] { 0, 170, 740, 1650 }, glass = new[] { 0, 0, 2800, 6200, 11000, 17000, 25000, 34000 }, timber = new[] { 0, 800, 1900, 3500, 5600, 8200, 11500, 15500 }, scorePerBuck = 950, wreckedPerBuck = 18, comboPerBuck = 17 };
            return new ScoreSheet();
        }
    }

    public struct HitResult { public int points, combo, milestone, rank; public float mult; public string notice; }

    public sealed class Score
    {
        public ScoreSheet Sheet { get; private set; }
        public long Total { get; private set; }
        /// <summary>Hard landings on the map itself.</summary>
        public int Slams, BestSlam; public int Impacts, Destroyed, Knocked, Chains, NearMisses, Npcs, Cars, Explosions, GlassPanes, Trees; public float BestCombo = 1f, MaxDistance, TopSpeed, AirTime, MaxHeight; public int BestImpact, TierHit, KindSwitches; string lastKind;
        readonly HashSet<string> hits = new HashSet<string>(), types = new HashSet<string>(), once = new HashSet<string>(); readonly HashSet<int> miles = new HashSet<int>(); readonly Dictionary<string, float> carAt = new Dictionary<string, float>();
        public readonly HashSet<string> ComboTypes = new HashSet<string>(); readonly HashSet<string> named = new HashSet<string>();
        Vector3 start; int distPaid, combo; float mult = 1f, last = -99f; bool active;
        public int UniqueTypes { get { return types.Count; } }
        public int UniqueHits { get { return hits.Count; } }

        public void Reset(string level, Vector3 origin)
        {
            Sheet = ScoreSheet.For(level); start = origin; Total = 0; Slams = BestSlam = 0; Impacts = Destroyed = Knocked = Chains = NearMisses = Npcs = Cars = Explosions = GlassPanes = Trees = BestImpact = TierHit = KindSwitches = 0; lastKind = null; BestCombo = 1f; MaxDistance = TopSpeed = AirTime = MaxHeight = 0f;
            hits.Clear(); types.Clear(); once.Clear(); miles.Clear(); carAt.Clear(); ComboTypes.Clear(); named.Clear(); distPaid = combo = 0; mult = 1f; last = -99f; active = false;
        }

        // ---- impact.js
        public static float Hardness(string t)
        {
            switch (t)
            {
                case "car": case "vehicle": return 1.25f; case "dumpster": case "hydrant": return 1.2f; case "wreckingBall": return 1.3f; case "lamp": case "window": case "billboard": return 1.15f; case "mailbox": case "tree": return 1.1f;
                case "bench": case "bin": return 0.95f; case "barrel": case "boom": return 0.9f; case "crate": return 0.85f; case "bike": return 0.7f; case "chair": return 0.6f; case "cone": return 0.5f; case "canopy": case "parasol": return 0.4f; case "npc": return 0.2f; default: return 1f;
            }
        }
        static readonly float[] partWeight = { 0.95f, 1f, 1.3f, 0.8f, 0.7f, 0.7f, 0.8f, 0.7f, 0.7f, 0.85f, 0.75f, 0.75f, 0.85f, 0.75f, 0.75f };
        public static float Strength(float speed, string type, int part, float mass)
        {
            if (speed <= 0f) return 0f; float mf = mass > 0f ? Mathf.Clamp(Mathf.Sqrt(mass / 8f), 0.75f, 1.3f) : 1f; return Mathf.Clamp(speed / 9f * Hardness(type) * partWeight[Mathf.Clamp(part, 0, 14)] * mf, 0f, 2.4f);
        }
        public static int Rank(float s) { return s >= 1.75f ? 3 : s >= 1.1f ? 2 : s >= 0.55f ? 1 : 0; }

        // ---- scoring.js
        void Bump(float now, float strength, bool force, out bool ok, out int mile)
        {
            ok = strength >= 0.5f || force; mile = 0; if (!ok) return;
            if (!active || now - last > Sheet.comboWindow) { active = true; combo = 1; mult = 1f; ComboTypes.Clear(); named.Clear(); } else { combo++; mult = Mathf.Min(Sheet.comboMax, 1f + (combo - 1) * Sheet.comboStep); }
            last = now; if (mult > BestCombo) BestCombo = mult;
            for (int i = 0; i < Sheet.mileAt.Length; i++) if (Sheet.mileAt[i] == combo && miles.Add(combo)) mile = Sheet.milePay[i];
        }
        public float Multiplier { get { return active ? mult : 1f; } }
        public int Combo { get { return active ? combo : 0; } }
        public float ComboLeft(float now) { return active ? Mathf.Clamp01(1f - (now - last) / Sheet.comboWindow) : 0f; }
        public void Tick(float now) { if (active && now - last > Sheet.comboWindow) { active = false; combo = 0; mult = 1f; } }

        public HitResult Impact(float now, string id, string type, float speed, float strength, bool car)
        {
            Impacts++; int rank = Rank(strength); bool ok; int mile; Bump(now, strength, true, out ok, out mile);
            int b = Mathf.RoundToInt(Sheet.basePoints * Mathf.Clamp(speed / Sheet.refSpeed, 0.25f, Sheet.maxFactor)) + Sheet.tier[rank], one = 0, cb = 0;
            if (id != null && hits.Add(id)) one += Sheet.newObject; if (type != null && types.Add(type)) one += Sheet.newType;
            if (car && id != null) { float at; if (!carAt.TryGetValue(id, out at) || now - at >= 1.2f) { carAt[id] = now; cb = Sheet.vehicle; Cars++; } }
            int m = Mathf.RoundToInt((b + cb) * mult); if (m > BestImpact) BestImpact = m; if (type != null) { ComboTypes.Add(type); if (lastKind != null && lastKind != type) KindSwitches++; lastKind = type; }
            string note = car && rank >= 2 ? "WRECKING BALL" : rank >= 3 ? "MASSIVE COLLISION" : rank == 2 ? "BIG IMPACT" : combo >= 2 && mult >= 1.5f ? "COMBO x" + Mult(mult) : null;
            return new HitResult { points = m + one + mile, combo = combo, mult = mult, milestone = mile, rank = rank, notice = note };
        }
        public int Beat(float now, string kind, int points) { bool ok; int mile; Bump(now, 0.7f, true, out ok, out mile); ComboTypes.Add(kind); return Mathf.RoundToInt(points * Sheet.beatScale * mult) + mile; }
        public int Destroy(string id) { if (!once.Add("d" + id)) return 0; Destroyed++; return Mathf.RoundToInt(Sheet.destroy * Multiplier); }
        public int Topple(string id) { if (!once.Add("t" + id)) return 0; Knocked++; return Mathf.RoundToInt(Sheet.topple * Multiplier); }
        public int Chain(string key, float now) { if (!once.Add("c" + key)) return 0; Chains++; if (active) last = now; return Mathf.RoundToInt(Sheet.chain * Multiplier); }
        public int NearMiss(string id) { if (hits.Contains(id) || !once.Add("m" + id)) return 0; NearMisses++; return Sheet.nearMiss; }
        public int Glass() { GlassPanes++; return Sheet.glass[Mathf.Min(GlassPanes, Sheet.glass.Length - 1)]; }
        public int Timber() { Trees++; return Sheet.timber[Mathf.Min(Trees, Sheet.timber.Length - 1)]; }
        public bool Once(string key) { return once.Add(key); }
        public int Distance(Vector3 p)
        {
            float d = M.Flat(p - start).magnitude; if (d <= MaxDistance) return 0; MaxDistance = d; int total = Mathf.RoundToInt(Mathf.Max(0f, d - Sheet.freeMetres) * Sheet.perMetre), gain = total - distPaid; if (gain > 0) distPaid = total; return Mathf.Max(0, gain);
        }
        public void Add(long v) { if (v > 0) Total += v; }
        public static string Mult(float m) { m = Mathf.Round(m * 10f) / 10f; return Mathf.Approximately(m, Mathf.Round(m)) ? ((int)m).ToString() : m.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture); }
        /// <summary>Money for a run, from score, wreckage and the best combo.</summary>
        public int Payout() { return Mathf.Max(0, (int)(Total / Sheet.scorePerBuck) + Destroyed * Sheet.wreckedPerBuck + Mathf.RoundToInt((BestCombo - 1f) / Sheet.comboStep) * Sheet.comboPerBuck / 4); }

        // ---- combos.js: named recipes, paid when every ingredient lands inside one combo
        public struct Recipe { public string name; public string[] need; public int bonus; }
        static readonly Dictionary<string, Recipe[]> book = new Dictionary<string, Recipe[]>
        {
            { "downtown", new[] { R("BIN JUICE", 5000, "crate", "dumpster"), R("SIGN SPINNER", 7500, "canopy", "sign"), R("PIER PRESSURE", 12000, "barrel", "dumpster", "crate"), R("GLASS HOUSE", 9000, "window", "crate"), R("SHARD STORM", 11000, "window", "dumpster") } },
            { "waterpark", new[] { R("SPLASH DOWN", 6000, "slide", "water"), R("POOL PARTY", 8000, "water", "npc"), R("FLOATILLA", 7000, "ball", "tube"), R("LOUNGE POOL", 7500, "lounger", "water"), R("THE FLUSH", 12000, "bowl", "water"), R("FULL SEND", 15000, "vent", "water"), R("COOLER RUN", 8000, "cooler", "water"), R("BUOY BASH", 6500, "buoy", "ball"), R("TERRACE TUMBLE", 7500, "lounger", "parasol") } },
            { "themepark", new[] { R("BENCH PRESS", 6000, "bench", "bin"), R("CAFETERIA", 7000, "table", "chair"), R("QUEUE LINE", 8000, "cone", "barrier"), R("PRIZE FIGHT", 9000, "floatToy", "ball"), R("CARNIVAL", 12000, "parasol", "board", "pallet"), R("CASTLE CASCADE", 14000, "crate", "floatToy", "can"), R("LIGHT SHOW", 10000, "lightString", "balloon"), R("SKY BOUNCE", 12000, "trampoline", "balloon") } },
        };
        static Recipe R(string n, int b, params string[] need) { return new Recipe { name = n, need = need, bonus = b }; }
        public bool NamedCombo(string level, out Recipe found)
        {
            Recipe[] list; if (active && book.TryGetValue(level, out list)) foreach (var r in list) { if (named.Contains(r.name)) continue; bool all = true; foreach (var n in r.need) if (!ComboTypes.Contains(n)) { all = false; break; } if (all) { named.Add(r.name); found = r; return true; } }
            found = new Recipe(); return false;
        }
    }

    /// <summary>Broken bones and the bill for fixing them (injuries.js).</summary>
    public sealed class Injuries
    {
        public const int Ambulance = 850;
        public struct Break { public int part, rank, cost; public string label, severity; }
        /// <summary>0 fine, 1 crack, 2 fracture, 3 shattered, one entry per body part.</summary>
        public readonly int[] Level = new int[Actor.Core];
        static readonly string[] label = { "PELVIS", "RIBS", "SKULL", "L HUMERUS", "L FOREARM", null, "R HUMERUS", "R FOREARM", null, "L FEMUR", "L TIBIA", null, "R FEMUR", "R TIBIA", null }, sev = { "", "CRACK", "FRACTURE", "SHATTERED" }; static readonly int[] cost = { 0, 1150, 4900, 12800 }; static readonly float[] factor = { 1.3f, 1.1f, 1.6f, 1f, 0.9f, 0f, 1f, 0.9f, 0f, 1.25f, 0.9f, 0f, 1.25f, 0.9f, 0f };
        /// <summary>Hands count towards the forearm and feet towards the shin.</summary>
        public static int BoneOf(int part) { return label[part] == null ? part - 1 : part; }
        public static string Name(int part) { return label[BoneOf(part)]; }
        public static string Severity(int rank) { return sev[Mathf.Clamp(rank, 0, 3)]; }
        public void Reset() { for (int i = 0; i < Level.Length; i++) Level[i] = 0; }
        /// <summary>Returns true when this hit broke something, or made a break worse.</summary>
        public bool Hit(int part, int rank) { if (rank <= 0) return false; part = BoneOf(part); int was = Level[part], now = Mathf.Min(3, was > 0 ? Mathf.Max(was, rank) + 1 : rank); if (now == was) return false; Level[part] = now; return true; }
        /// <summary>Worst first, ready for the results screen.</summary>
        public List<Break> List() { var r = new List<Break>(); for (int i = 0; i < Level.Length; i++) if (Level[i] > 0) r.Add(new Break { part = i, rank = Level[i], label = label[i], severity = sev[Level[i]], cost = Mathf.RoundToInt(cost[Level[i]] * factor[i]) }); r.Sort((a, b) => b.rank != a.rank ? b.rank - a.rank : b.cost - a.cost); return r; }
        public int Bones { get { int n = 0; foreach (int l in Level) if (l > 0) n++; return n; } }
        public int Total { get { int sum = 0; foreach (var b in List()) sum += b.cost; return sum > 0 ? sum + Ambulance : 0; } }
        public float Pain { get { int s = 0; foreach (int l in Level) s += l; return Mathf.Clamp01(s / 14f); } }
    }
}

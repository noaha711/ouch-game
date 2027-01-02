// Plain data read from Resources/Ouch/Levels/<level>.json
using System;

namespace Ouch
{
    [Serializable] public class EnvData { public float[] field, sun, sunCol, zen, hor, gnd, fog, sky; public float fogN, fogF, expo; public int night; }
    [Serializable] public class StaticData { public int mesh, far, op; }
    [Serializable] public class ColData { public int t; public float[] p, q, s; public float fr, re; public int sensor; }
    [Serializable] public class FrontData { public float[] field; public ColData[] cols; } // Levels/<level>_fronts.json
    [Serializable] public class MoverData { public string name, path, visTrack; public int mesh, track, vis; public float[] scale; public ColData[] cols; }
    [Serializable] public class SpriteData { public float[] p, col; public float w, h, op; public int tex, add; }
    [Serializable] public class NpcData { public string id, look, act, gear, mascot, pool; public int sit, female, track; public float[] p, q, walk, stopT, stopW; public float pace; }
    [Serializable]
    public class PropData
    {
        public string id, type, name, foodKind, boomKind, kind, breakable, signText;
        public float[] p, q, col; public int mesh, bt, bonus, track; public float mass, ld, ad; public ColData[] cols; public int[] skip;
        public int explosive, armed, kinematic, traffic, vehicle, fountain, inPool, floats, riverFloat, craneBall, hidden, showRack, bounce;
    }
    [Serializable]
    public class LevelData
    {
        public string name; public EnvData env; public StaticData[] statics; public ColData[] cols; public MoverData[] movers;
        public PropData[] props; public NpcData[] npcs; public SpriteData[] sprites; public float[] lens;
    }

    // Hand-placed gameplay zones, from Resources/Ouch/Data/zones.json
    [Serializable] public class PoolZone { public string id, label; public float x0, x1, z0, z1, surface, floor; public int wave; }
    [Serializable] public class PathZone { public string id, kind; public float width, speed, exitSpeed, exitLift; public float[] pts; public int closed; }
    [Serializable] public class SpotZone { public string id, kind, label; public float[] p, dir; public float r, h, power, cooldown; public int points; }
    [Serializable] public class ZoneSet { public string level; public PoolZone[] pools; public PathZone[] paths; public SpotZone[] spots; }
    [Serializable] public class ZoneFile { public ZoneSet[] sets; }
}

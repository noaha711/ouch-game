// DAILY LAUNCH: one free shot at the prize wheel every 24 hours, then two that cost.
using System;
using UnityEngine;

namespace Ouch
{
    public static class Daily
    {
        /// <summary>The twelve sectors, clockwise from the top. The picture is Ui/wheel.</summary>
        public static readonly int[] Prizes = { 90, 180, 630, 90, 360, 900, 90, 630, 180, 1350, 360, 4500 };
        public const int Shots = 3; static readonly int[] cost = { 0, 500, 1000 };
        public static readonly ArenaDef Wheel = new ArenaDef { id = "daily", level = "downtown", name = "DAILY LAUNCH", brief = "Hit the wheel. You keep whatever you hit.", hint = "", goal = "ONE SHOT AT THE WHEEL", mode = "wheel", kind = "wheel", layout = "wheel", unit = "BUCKS", launches = 1, time = 60f, atX = 44f };

        static long Now { get { return DateTimeOffset.UtcNow.ToUnixTimeSeconds(); } }
        static bool Test { get { return OuchGame.I != null && OuchGame.I.TestAccess; } }
        static void Roll() { var d = Progress.Data; long since = Now - d.launchAt; if (d.launchUsed > 0 && (since >= 86400 || since < -300)) d.launchUsed = 0; }
        /// <summary>Shots still open in this 24 hour window.</summary>
        public static int Left { get { Roll(); return Test ? Shots : Mathf.Max(0, Shots - Progress.Data.launchUsed); } }
        public static bool Free { get { Roll(); return Test || Progress.Data.launchUsed == 0; } }
        public static int Price { get { Roll(); return Free ? 0 : cost[Mathf.Clamp(Progress.Data.launchUsed, 0, cost.Length - 1)]; } }
        /// <summary>Seconds until the next free shot.</summary>
        public static long Wait { get { return Free ? 0 : Math.Max(0, 86400 - (Now - Progress.Data.launchAt)); } }
        public static string Clock() { long s = Wait; return s <= 0 ? "READY!" : s >= 3600 ? s / 3600 + "H " + (s / 60 % 60).ToString("00") + "M" : s / 60 + "M " + (s % 60).ToString("00") + "S"; }
        /// <summary>Takes the shot off the day's allowance, and the bucks if it is a paid one.</summary>
        public static bool Take()
        {
            var d = Progress.Data; int p = Price; if (Left <= 0 || d.bucks < p) return false; d.bucks -= p; if (!Test) { if (d.launchUsed == 0) d.launchAt = Now; d.launchUsed++; } Progress.Save(); return true;
        }
    }
}

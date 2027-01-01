// The one object in the scene. Boots everything, owns the state of play, reads
// touch, mouse and keyboard, and hands control between menus, sling and flight.
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Ouch
{
    public enum Phase { Boot, Menu, Loading, Aim, Live, Results, Paused, Replay }

    [DefaultExecutionOrder(-50)]
    public sealed class OuchGame : MonoBehaviour
    {
        public static OuchGame I { get; private set; }
        public static Tuning Tune { get { return I != null ? I.tuning : fallback; } } static readonly Tuning fallback = new Tuning();
        public static float Clock { get; private set; }
        public static bool LowPower { get; private set; }
        [Tooltip("Every gameplay number. Safe to change while playing.")] public Tuning tuning = new Tuning();
        /// <summary>Everything open for testing, nothing charged. Same idea as TEST_LEVEL_ACCESS in the web game.</summary>
        public bool TestAccess { get { return Progress.Data.testAccess; } set { Progress.Data.testAccess = value; } }

        public Phase Phase { get; private set; } public LevelWorld World { get; private set; } public Actor Hero { get; private set; } public FlyerInfo Flyer { get; private set; } public Launcher Launcher { get; private set; } public CameraRig Rig { get; private set; } public HeroRun Run { get; private set; } public Hud Hud { get; private set; } public FaceCam FaceCam { get; private set; } public Menus Menus { get; private set; } public Arena Arena { get; private set; } public Replay Replay { get; private set; }
        public Settings Settings { get { return Progress.Data.settings; } }
        Phase resumeTo; float power, yaw, pitch, aimT, resultsAt; bool pulling, proud, awake; int pullId = -1; Vector2 pullFrom, pullNow; readonly Quaternion[] pose = Poses.New(); bool loading;
        sealed class Finger { public int id; public Vector2 from, now; public float t; public bool ui, steer; } readonly List<Finger> fingers = new List<Finger>(); Vector2 keySteer; bool keyGrab, uiGrab; int trick;

        void Awake()
        {
            if (I != null && I != this) { Destroy(gameObject); return; } I = this; Phase = Phase.Boot; Application.targetFrameRate = 60; QualitySettings.vSyncCount = 0; Screen.sleepTimeout = SleepTimeout.NeverSleep;
            Physics.gravity = new Vector3(0f, tuning.gravity, 0f); Physics.defaultSolverIterations = 6; Physics.defaultSolverVelocityIterations = 1; Physics.defaultMaxDepenetrationVelocity = 5f; Physics.bounceThreshold = 1.2f; Physics.defaultContactOffset = 0.012f; Physics.reuseCollisionCallbacks = true; Layers.Setup(); SetTime(1f);
            LowPower = Application.isMobilePlatform && SystemInfo.systemMemorySize > 0 && SystemInfo.systemMemorySize < 3500 || Settings.batterySaver;
            PostLook.FitScreen(); Rig = CameraRig.Create(transform); Rig.SetDrawScale(LowPower); Sound.Create(transform); Sound.Volumes(Settings.music, Settings.sfx); Fx.Create(transform); Run = new HeroRun(this); Hud = Hud.Create(transform); FaceCam = FaceCam.Create(transform, this); Menus = Menus.Create(transform, this); Replay = new Replay(this); Launcher = Launcher.Create(transform); Launcher.gameObject.SetActive(false);
        }
        IEnumerator Start() { Menus.Splash(); yield return null; Sound.PlayMusic(Sound.Tracks[Random.Range(0, Sound.Tracks.Length)]); yield return LoadLevel(LevelDef.Get(Progress.Data.level).id); Menus.Show("title"); Phase = Phase.Menu; }

        /// <summary>Slow motion. The physics step stays the same length: with smaller steps the joints of a crumpled ragdoll spring
        /// back so fast that they throw the whole body into the sky. Interpolation keeps the picture smooth.</summary>
        public static void SetTime(float s) { Time.timeScale = s; Time.fixedDeltaTime = Tune.physicsStep; Time.maximumDeltaTime = 0.05f; }
        public bool Owns(FlyerInfo f) { return TestAccess || Progress.Owns(f); } public bool Owns(LevelDef l) { return TestAccess || Progress.Owns(l); }

        // ------------------------------------------------------------------ loading
        IEnumerator LoadLevel(string id)
        {
            if (loading) yield break; loading = true; Phase = Phase.Loading; if (Hero != null) { Destroy(Hero.gameObject); Hero = null; } if (World != null && World.Id != id) { Destroy(World.gameObject); World = null; Fx.Clear(); yield return null; yield return Resources.UnloadUnusedAssets(); }
            if (World == null) { LevelWorld w = null; yield return LevelWorld.Build(id, x => w = x, p => Menus.Loading(p, LevelDef.Get(id))); World = w; Npc.AddRiders(World, World.transform); PostLook.Level(World.Env.night != 0, World.Env.expo); Sound.Ambience(World.Id); }
            Clock = 0f; Launcher.gameObject.SetActive(true); Launcher.Place(World.Def.sling); SetFlyer(Progress.Data.flyer); Rig.SnapAim(Launcher, World.Def); loading = false;
        }
        public void SetFlyer(string id)
        {
            Flyer = Roster.Get(id); if (Hero != null) Destroy(Hero.gameObject); var model = FlyerModel.Load(string.IsNullOrEmpty(Flyer.model) ? Flyer.id : Flyer.model); if (model == null) return; Hero = Actor.Create(model, transform, Layers.Flyer, true); Hero.BuildRagdoll(); Hero.OnHit(Run.OnHit); HoldInSling(0f, 0f, Tune.pitchBase);
        }

        // ------------------------------------------------------------------ flow
        public void Play(string levelId, ArenaDef challenge) { StopAllCoroutines(); loading = false; StartCoroutine(PlayRoutine(levelId, challenge)); }
        IEnumerator PlayRoutine(string levelId, ArenaDef challenge)
        {
            Menus.HideAll(); if (Arena != null) { Arena.Clear(); Arena = null; } Progress.Data.level = levelId; Progress.Save(); if (World == null || World.Id != levelId) yield return LoadLevel(levelId); else if (Flyer == null || Flyer.id != Progress.Data.flyer) SetFlyer(Progress.Data.flyer);
            Menus.HideAll(); if (challenge != null) Arena = Arena.Create(this, challenge); ToSling(true); if (Arena != null) Hud.Brief(challenge.name, challenge.brief); else if (!Progress.Data.taught) Hud.Teach();
        }
        /// <summary>Back to the slingshot with a clean level.</summary>
        public void ToSling(bool fresh)
        {
            Run.LetGo(false); Replay.Stop(); SetTime(1f); Fx.Clear(); if (fresh) { World.ResetAll(); foreach (var m in World.Movers) m.ResetMover(); if (Arena != null) Arena.Respawn(); } if (Hero.Limp) Hero.GoStiff(); Hero.Vanish(false); Hero.ResetJiggle(); if (Hero.Face != null) Hero.Face.Calm(); Launcher.Place(World.Def.sling); pulling = false; pullId = -1; power = 0f; yaw = 0f; pitch = Tune.pitchBase; fingers.Clear(); uiGrab = false; trick = 0; HoldInSling(0f, 0f, pitch); if (Arena == null || !Arena.KeepScore) Run.Prepare(); else Arena.NextThrow(Run); Rig.SnapAim(Launcher, World.Def); Phase = Phase.Aim; Hud.ShowPlay(true); Hud.SetAim(true); Progress.Run.Clear();
        }
        void HoldInSling(float load, float y, float p)
        {
            Poses.Sling(pose, load, Time.unscaledTime); Quaternion face = Quaternion.Euler(0f, y * Mathf.Rad2Deg, 0f); Vector3 hip = Launcher.Pouch(load, y, p); Hero.SetPose(hip, face, pose); hip.y += Launcher.Deck - Hero.SoleY() + 0.01f; Hero.SetPose(hip, face, pose);
        }
        void Fire()
        {
            if (power < 0.03f) { power = 0f; Launcher.Aim(0f, 0f); return; } if (!Progress.Data.taught) { Progress.Data.taught = true; Hud.EndTeach(); } Launcher.ShowArc(false); Launcher.Release(); Sound.Tension(0f); Phase = Phase.Live; Clock += 0.0001f; Replay.Begin(); Run.Launch(power, yaw, pitch); Hud.SetAim(false); if (Arena != null) Arena.Fired(); Progress.Data.runs++; Haptic();
        }
        public void EndRun()
        {
            Run.LetGo(false); World.Pieces.Release(Hero); Phase = Phase.Results; resultsAt = Time.unscaledTime; Sound.Wind(0f, false); Sound.Slide(0f); SetTime(1f); Hud.ShowPlay(false); Replay.End(); Run.Air.SetTrick(Trick.None);
            var s = Run.Score; Progress.Count("destroyed", s.Destroyed); Progress.Count("impacts", s.Impacts); Progress.Count("vehicles", s.Cars); Progress.Count("nearMisses", s.NearMisses); Progress.Count("score", s.Total); Progress.Peak("score", s.Total); Progress.Peak("distance", s.MaxDistance); Progress.Peak("bestCombo", s.BestCombo); Progress.Peak("bestImpact", s.BestImpact); Progress.Peak("airTime", s.AirTime); Progress.Peak("topSpeed", s.TopSpeed); Progress.Peak("height", s.MaxHeight); Progress.Peak("wreckRun", s.Destroyed); Progress.Peak("uniqueProps", s.UniqueHits); Progress.Peak("npcRun", s.Npcs); Progress.Peak("vehRun", s.Cars); Progress.Peak("mix", s.UniqueTypes / 3); Progress.Peak("bill", Run.Hurt.Total); Progress.Peak("spins", Run.Spins); Progress.Peak("chainKinds", s.KindSwitches); Progress.Set("flown." + World.Id, 1); Progress.Count("distanceSum", (long)s.MaxDistance);
            int pay = Arena != null ? 0 : s.Payout(); var won = Arena != null ? new List<MissionDef>() : Progress.Settle(World.Id); Progress.Data.bucks += pay; Trophies.Check(); bool best = Arena == null && Progress.Best("best." + World.Id, s.Total); Progress.Best("far", (long)(s.MaxDistance * 10f)); Progress.Best("bones", Run.Hurt.Bones); Progress.Save();
            if (Arena != null && Arena.AfterThrow(Run)) { ToSling(!Arena.KeepPins); return; } awake = false; proud = best || won.Count > 0 || Arena != null && Arena.Won > 0; Menus.Results(Run, pay, best, won, Arena); if (best) { Fx.Confetti(Hero.Centre + Vector3.up * 2f, 60); Sound.Voice("yell", Flyer, Hero.Centre, 0.8f, 0f); }
        }
        public void Pause(bool on) { if (on && (Phase == Phase.Live || Phase == Phase.Aim)) { resumeTo = Phase; Phase = Phase.Paused; Time.timeScale = 0f; Menus.Show("pause"); Hud.ShowPlay(false); } else if (!on && Phase == Phase.Paused) { Phase = resumeTo; SetTime(1f); Menus.HideAll(); Hud.ShowPlay(true); } }
        public void Retry() { if (Arena != null && Arena.OneShot && Arena.Throw > 0) { ToTitle(); Menus.Show("daily"); return; } Menus.HideAll(); if (Arena != null) Arena.Restart(); ToSling(true); }
        public void ToTitle() { SetTime(1f); Replay.Stop(); if (Arena != null) { Arena.Clear(); Arena = null; } Run.LetGo(false); if (Hero.Limp) Hero.GoStiff(); Hero.Vanish(false); World.ResetAll(); Fx.Clear(); Launcher.Place(World.Def.sling); HoldInSling(0f, 0f, Tune.pitchBase); Hud.ShowPlay(false); Phase = Phase.Menu; Menus.Show("title"); }
        public void WatchReplay() { if (!Replay.Any) return; Menus.HideAll(); Phase = Phase.Replay; Replay.Play(); }
        public void ReplayDone() { Phase = Phase.Results; Menus.Show("results"); }
        void Haptic() {
#if UNITY_IOS || UNITY_ANDROID
            if (Settings.haptics) Handheld.Vibrate();
#endif
        }

        // ------------------------------------------------------------------ per frame
        void FixedUpdate() { if (Phase == Phase.Loading || Phase == Phase.Boot || Phase == Phase.Paused) return; Clock += Time.fixedDeltaTime; if (Phase == Phase.Live) { Run.Step(Time.fixedDeltaTime); Replay.Record(); if (Arena != null) Arena.Step(Run, Time.fixedDeltaTime); if (Run.Over) EndRun(); } else if (Phase == Phase.Aim && Arena != null) Arena.Idle(Time.fixedDeltaTime); }
        void Update()
        {
            if (Phase == Phase.Boot || Phase == Phase.Loading) return; PostLook.Govern(Time.unscaledDeltaTime); ReadKeys(); if (Phase == Phase.Aim || Phase == Phase.Live) ReadTouch();
            if (Phase == Phase.Aim) UpdateAim(); else if (Phase == Phase.Live) { Run.Steer = Vector2.ClampMagnitude(StickInput() + keySteer, 1f); Run.GrabHeld = uiGrab || keyGrab; Run.TimeStep(); Hud.Tick(Run, Arena); PostLook.Stress(1f - Mathf.Clamp01((Time.timeScale - 0.2f) / 0.8f)); } else PostLook.Stress(0f); Mimic();
        }
        /// <summary>Tells the face what its owner is going through.</summary>
        void Mimic()
        {
            var f = Hero != null ? Hero.Face : null; if (f == null) return; f.HasGaze = false; f.Grip = -1f; f.Effort = 0f;
            if (Phase == Phase.Aim) { f.Mood = Mood.Aim; f.Effort = pulling ? power : 0f; }
            else if (Phase == Phase.Live)
            {
                float down = -Hero.Velocity.y, speed = Hero.Velocity.magnitude; f.Mood = Run.Wet ? Mood.Swim : Run.Airborne ? (down > 13f ? Mood.Fall : Mood.Fly) : speed > 5f ? Mood.Fly : Mood.Down;
                if (Run.Holding || Run.GrabHeld) f.Grip = 1f; else if (Run.Air.Holding == Trick.Superhero) f.Grip = 0.9f; if (Run.Air.Holding != Trick.None && Run.Airborne) f.Mood = Mood.Win;
            }
            else if (Phase == Phase.Results)
            {
                // out cold for a moment, then he comes to and finds out how it went
                if (Time.unscaledTime - resultsAt < 2.2f) f.Mood = Run.Wet ? Mood.Swim : Mood.Down;
                else { f.Mood = proud ? Mood.Win : Mood.Rest; f.Gaze = FaceCam.transform.position; f.HasGaze = true; if (!awake) { awake = true; int b = Run.Hurt.Bones; f.Show(proud ? "cheer" : b > 5 ? "nervous" : b > 1 ? "roll" : "smirk", 2.4f); } }
            }
            else if (Phase == Phase.Replay) f.Mood = Mood.Fly; else f.Mood = Mood.Rest;
        }
        bool cut;
        /// <summary>A set piece has its own camera for a moment.</summary>
        bool Scene()
        {
            Vector3 at, to; float f, r; bool on = World.Pieces.View(Hero.Centre, Hero.Velocity.magnitude, Phase == Phase.Results, out at, out to, out f, out r);
            if (on) Rig.Fixed(at, to, f, r); else if (cut) Rig.Cut(Hero.Centre); cut = on && r <= 0f; return on;
        }
        void LateUpdate()
        {
            if (World == null || Hero == null) return; if ((Phase == Phase.Live || Phase == Phase.Results) && Scene()) return; if (Phase == Phase.Live) Rig.Chase(Hero.Centre, Hero.Velocity, World.Def, !Run.Airborne, Run.Wet, Run.LiveTime, World.Pieces.Riding != null); else if (Phase == Phase.Aim) Rig.Aim(Launcher, World.Def, power, yaw, pitch); else if (Phase == Phase.Results) Rig.Chase(Hero.Centre, Vector3.zero, World.Def, true, Run.Wet, 9f, World.Pieces.Riding != null); else if (Phase == Phase.Menu && !Menus.OwnsCamera) Rig.Menu(World.Def.sling + new Vector3(0f, 0f, World.Id == "themepark" ? 30f : 16f), World.Id == "themepark" ? 34f : 17f, World.Id == "themepark" ? 9f : 5.5f, 0.045f); else if (Phase == Phase.Replay) Replay.Tick();
        }

        void UpdateAim()
        {
            aimT += Time.unscaledDeltaTime; float reach = Mathf.Clamp(Mathf.Min(Screen.width, Screen.height) * Tune.dragFraction, 110f * Dpi, 210f * Dpi); if (pulling) { float p, y, a; Tune.Aim(pullNow - pullFrom, reach, out p, out y, out a); if (Arena != null) { a = Arena.Pitch(a); y = Arena.Yaw(y); } power = M.Ease(power, p, 22f, Time.unscaledDeltaTime); yaw = M.Ease(yaw, y, 18f, Time.unscaledDeltaTime); pitch = M.Ease(pitch, a, 18f, Time.unscaledDeltaTime); } else { power = M.Ease(power, 0f, 12f, Time.unscaledDeltaTime); }
            Launcher.Aim(power, yaw); Sound.Tension(pulling ? power : 0f); HoldInSling(power, yaw, pitch); if (pulling && power > 0.03f) { float sp = Tune.LaunchSpeed(Arena != null ? Arena.Power(power) : power, World.Def.throwScale * (Arena != null ? Arena.SpeedFactor : 1f)); Launcher.ShowArcIfHidden(); Launcher.DrawArc(Hero.Centre, Tuning.Direction(yaw, pitch) * sp, World.Def.airDrag, Rig.transform, power); } else Launcher.ShowArc(false); Hud.Power(pulling ? power : 0f, pitch, yaw);
        }
        static float Dpi { get { return Screen.dpi > 1f ? Mathf.Clamp(Screen.dpi / 160f, 0.8f, 3.4f) : 1f; } }

        // ------------------------------------------------------------------ input
        void ReadKeys()
        {
            var k = Controls.Read(); if (k.back) { if (Phase == Phase.Paused) Pause(false); else if (Phase == Phase.Aim || Phase == Phase.Live) Pause(true); else if (Phase == Phase.Replay) Replay.Finish(); } if (Phase == Phase.Live) { keySteer = k.stick; keyGrab = k.grab; if (k.lunge) Run.Lunge(k.stick); if (k.pose) CyclePose(true); if (k.poseUp) CyclePose(false); } else { keySteer = Vector2.zero; keyGrab = false; } if (k.retry && (Phase == Phase.Live || Phase == Phase.Aim || Phase == Phase.Results)) Retry();
        }
        public void HoldGrab(bool on) { uiGrab = on; } public void HoldPose(bool on) { CyclePose(on); }
        void CyclePose(bool on) { if (Phase != Phase.Live) return; if (on) { trick = trick % 6 + 1; Run.Air.SetTrick((Trick)trick); if (Run.Airborne) Hud.Notice(Hud.TrickName((Trick)trick), M.Hex(0xc9a4ff)); Sound.Ui("ui_select_002", 0.5f); } else Run.Air.SetTrick(Trick.None); }

        void ReadTouch()
        {
            var list = Controls.Pointers(); foreach (var p in list)
            {
                if (p.phase == PointerPhase.Down) { bool ui = Hud.Over(p.pos) || Menus.Over(p.pos); fingers.RemoveAll(f => f.id == p.id); fingers.Add(new Finger { id = p.id, from = p.pos, now = p.pos, t = Time.unscaledTime, ui = ui }); if (ui) continue; if (Phase == Phase.Aim && pullId < 0) { pullId = p.id; pullFrom = pullNow = p.pos; pulling = true; Sound.Any("sling/sl_creak_", 3, Launcher.Origin, 0.5f); } continue; }
                var fg = fingers.Find(f => f.id == p.id); if (fg == null) continue; Vector2 was = fg.now; fg.now = p.pos; if (fg.ui) { if (p.phase == PointerPhase.Up) fingers.Remove(fg); continue; }
                if (Phase == Phase.Aim) { int free = fingers.FindAll(f => !f.ui).Count; if (p.id == pullId) { pullNow = p.pos; if (p.phase == PointerPhase.Up) { pulling = false; pullId = -1; if (!p.cancelled) Fire(); else power = 0f; } } else if (free >= 2) Rig.Orbit(p.pos - was); }
                else if (Phase == Phase.Live) { if (fingers.FindAll(f => !f.ui).Count >= 2 && !fg.steer) Rig.Orbit(p.pos - was); else fg.steer = true; if (p.phase == PointerPhase.Up && !p.cancelled) { float held = Time.unscaledTime - fg.t; Vector2 d = fg.now - fg.from; if (held < 0.45f && d.magnitude > 22f * Dpi || held < 0.22f) { if (!Run.Airborne || Run.Gap <= 1.85f) { if (!Run.Lunge(d.magnitude > 10f * Dpi ? d : Vector2.up) && Run.Ouch <= 0) Sound.Ui("ui_error_001", 0.5f); } } } }
                if (p.phase == PointerPhase.Up) fingers.Remove(fg);
            }
        }
        Vector2 StickInput() { foreach (var f in fingers) { if (f.ui || !f.steer) continue; Vector2 d = (f.now - f.from) / (90f * Dpi); if (d.magnitude < 0.08f) return Vector2.zero; return Vector2.ClampMagnitude(d, 1f); } return Vector2.zero; }
        public bool Steering(out Vector2 at, out Vector2 now) { foreach (var f in fingers) if (!f.ui && f.steer) { at = f.from; now = f.now; return true; } at = now = Vector2.zero; return false; }
        void OnApplicationPause(bool paused) { if (paused) { Progress.Save(); Pause(true); } }
        void OnApplicationFocus(bool focus) { if (!focus && Application.isMobilePlatform) Pause(true); }
        void OnDestroy() { if (I == this) { I = null; Time.timeScale = 1f; } }

        // Plays from any scene, even an empty one.
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void AutoStart() { if (I == null && Resources.Load<TextAsset>("Ouch/Data/flyers") != null && UnityEngine.SceneManagement.SceneManager.GetActiveScene().name.StartsWith("Ouch")) new GameObject("OUCH").AddComponent<OuchGame>(); }
    }
}

// Editor helpers: a check on first open so the project runs without any setting up,
// and a menu that makes the Xcode project for an iPhone or iPad.
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ouch.EditorTools
{
    [InitializeOnLoad]
    public static class OuchSetup
    {
        const string Scene = "Assets/Ouch/Ouch.unity", Phone = "Assets/Ouch/Settings/Ouch Phone.asset", Computer = "Assets/Ouch/Settings/Ouch Computer.asset", Greeted = "ouch.greeted", Icon = "Assets/Ouch/Settings/App Icon.png";
        static OuchSetup() { EditorApplication.delayCall += FirstLook; }

        static void FirstLook()
        {
            if (Application.isPlaying || BuildPipeline.isBuildingPlayer) return; Repair(false); if (SessionState.GetBool(Greeted, false)) return; SessionState.SetBool(Greeted, true);
            var now = EditorSceneManager.GetActiveScene(); if (File.Exists(Scene) && (string.IsNullOrEmpty(now.path) && !now.isDirty)) EditorSceneManager.OpenScene(Scene);
        }

        [MenuItem("Flick Ragdoll/Open the game", priority = 1)]
        public static void Open() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene(Scene); }

        [MenuItem("Flick Ragdoll/Check the project", priority = 2)]
        public static void Check() { int n = Repair(true); EditorUtility.DisplayDialog("Flick Ragdoll Simulator", n == 0 ? "Everything is set up. Open the game and press Play." : n + " setting" + (n == 1 ? " was" : "s were") + " put right. Open the game and press Play.", "OK"); }

        /// <summary>Puts back the few project settings the game depends on. Returns how many were off.</summary>
        static int Repair(bool textures)
        {
            int n = 0; if (PlayerSettings.colorSpace != ColorSpace.Linear) { PlayerSettings.colorSpace = ColorSpace.Linear; n++; }
            var phone = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>(Phone); var computer = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>(Computer); if (GraphicsSettings.defaultRenderPipeline == null && computer != null) { GraphicsSettings.defaultRenderPipeline = computer; n++; }
            if (phone == null || computer == null) Debug.LogWarning("[OUCH] The files in Assets/Ouch/Settings are missing. Unzip the project again, or make a URP asset and pick it in Project Settings > Graphics.");
            bool listed = false; foreach (var s in EditorBuildSettings.scenes) if (s.path == Scene) listed = true; if (!listed && File.Exists(Scene)) { EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Scene, true) }; n++; }
            if (textures) foreach (var id in AssetDatabase.FindAssets("t:Texture2D", new[] { "Assets/Ouch/Resources/Ouch" }))
            {
                string p = AssetDatabase.GUIDToAssetPath(id); bool data = p.EndsWith("_n.png") || p.EndsWith("Fx/detail.png") || p.EndsWith("Fx/ripple.png") || p.EndsWith("Fx/clouds.png"); var t = AssetImporter.GetAtPath(p) as TextureImporter; if (t != null && t.sRGBTexture == data) { t.sRGBTexture = !data; t.SaveAndReimport(); n++; }
            }
            if (n > 0) AssetDatabase.SaveAssets(); return n;
        }

        // ------------------------------------------------------------------ iPhone and iPad
        [MenuItem("Flick Ragdoll/Make the iPhone and iPad app (Xcode project)", priority = 20)]
        public static void BuildPhone()
        {
            if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.iOS, BuildTarget.iOS)) { EditorUtility.DisplayDialog("iOS support is missing", "In Unity Hub open Installs, press the gear next to this Unity version, choose Add modules and tick iOS Build Support. Then try again.", "OK"); return; }
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return; Repair(false); PhoneSettings(); AppIcon(); string to = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Builds", "iPhone"); Directory.CreateDirectory(to);
            if (EditorUserBuildSettings.activeBuildTarget != BuildTarget.iOS && !EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.iOS, BuildTarget.iOS)) { EditorUtility.DisplayDialog("Flick Ragdoll Simulator", "Unity could not switch to iOS. Close other Unity windows and try again.", "OK"); return; }
            var r = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { Scene }, locationPathName = to, target = BuildTarget.iOS, targetGroup = BuildTargetGroup.iOS, options = BuildOptions.None });
            if (r.summary.result == BuildResult.Succeeded) { EditorUtility.RevealInFinder(Path.Combine(to, "Unity-iPhone.xcodeproj")); EditorUtility.DisplayDialog("Xcode project ready", "It is in Builds/iPhone. On a Mac, open Unity-iPhone.xcodeproj, pick your team under Signing & Capabilities, plug in the phone and press Run.", "OK"); }
            else EditorUtility.DisplayDialog("The build stopped", "The reason is in the Console window (red lines).", "OK");
        }

        /// <summary>The picture on the home screen and in the store, unless another one was picked in the Player settings.</summary>
        static void AppIcon()
        {
            var t = AssetDatabase.LoadAssetAtPath<Texture2D>(Icon); if (t == null) return; var ios = NamedBuildTarget.iOS; foreach (var old in PlayerSettings.GetIcons(ios, IconKind.Application)) if (old != null) return;
            foreach (var kind in new[] { IconKind.Application, IconKind.Store, IconKind.Spotlight, IconKind.Settings, IconKind.Notification }) { int n = PlayerSettings.GetIconSizes(ios, kind).Length; if (n == 0) continue; var all = new Texture2D[n]; for (int i = 0; i < n; i++) all[i] = t; PlayerSettings.SetIcons(ios, all, kind); }
        }

        static void PhoneSettings()
        {
            var ios = NamedBuildTarget.iOS; string id = PlayerSettings.GetApplicationIdentifier(ios); if (string.IsNullOrEmpty(id) || id.Contains("DefaultCompany") || id.Contains("Company.")) PlayerSettings.SetApplicationIdentifier(ios, "com.almeidaproductions.ouch");
            PlayerSettings.SetScriptingBackend(ios, ScriptingImplementation.IL2CPP); PlayerSettings.iOS.targetDevice = iOSTargetDevice.iPhoneAndiPad; PlayerSettings.iOS.sdkVersion = iOSSdkVersion.DeviceSDK; PlayerSettings.iOS.hideHomeButton = false; PlayerSettings.iOS.deferSystemGesturesMode = UnityEngine.iOS.SystemGestureDeferMode.All;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation; PlayerSettings.allowedAutorotateToPortrait = true; PlayerSettings.allowedAutorotateToPortraitUpsideDown = false; PlayerSettings.allowedAutorotateToLandscapeLeft = true; PlayerSettings.allowedAutorotateToLandscapeRight = true; PlayerSettings.statusBarHidden = true;
        }
    }

    /// <summary>The name under the icon on the phone. The full name would be cut off there.</summary>
    public sealed class PhoneName : IPostprocessBuildWithReport
    {
        public int callbackOrder { get { return 100; } }
        public void OnPostprocessBuild(BuildReport report)
        {
            if (report.summary.platform != BuildTarget.iOS) return; string f = Path.Combine(report.summary.outputPath, "Info.plist"); if (!File.Exists(f)) return;
            string was = File.ReadAllText(f), now = System.Text.RegularExpressions.Regex.Replace(was, "(<key>CFBundleDisplayName</key>\\s*<string>)[^<]*(</string>)", "${1}Flick Ragdoll${2}"); if (now != was) File.WriteAllText(f, now);
        }
    }
}

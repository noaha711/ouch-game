# Flick Ragdoll Simulator - the Unity version

This branch holds the Unity version of Flick Ragdoll Simulator, which was called OUCH! before. The web game (Three.js and Rapier) is on the `main` branch. The two are separate: nothing here changes the web game.

## Open it

Download this branch as a zip, unzip it, then in Unity Hub choose Add > Add project from disk and pick the folder `Flick Ragdoll Simulator`. It needs Unity 2022.3 or newer. Everything else is in `Flick Ragdoll Simulator/START HERE.txt`.

## Where things are

All scripts are C#, in `Flick Ragdoll Simulator/Assets/Ouch/Scripts`.

| What | File |
| --- | --- |
| Face cam: the small window that shows the flyer's face live | `Interface/FaceCam.cs` |
| 24 expressions, blinking, eyes, talking, bruises | `Flyer/Face.cs` |
| Each flyer's stance, and favourite expressions | `Flyer/Stance.cs`, `Resources/Ouch/Data/stances.json` |
| Ragdoll: bodies, joints, muscles | `Flyer/Actor.cs` |
| The poses in the air, one after another with the pose button | `Flyer/AirPose.cs` |
| Title and gallery poses | `Flyer/Poses.cs` |
| One throw from start to finish | `Game/HeroRun.cs`, `Game/Launcher.cs` |
| Game flow, results | `Game/OuchGame.cs`, `Game/Score.cs` |
| Camera and replay | `Game/CameraRig.cs`, `Game/Replay.cs` |
| Challenges | `Game/Arena.cs` |
| Buttons and displays during a throw | `Interface/Hud.cs`, `Interface/Ui.cs` |
| Title, gallery, options, results page | `Interface/Menus.cs` |
| All the numbers: sling, gravity, grab, steering | `Core/Tuning.cs` |
| Levels, props, people, explosions, water | `World/` |
| Effects, picture look, sound | `Fx/` |
| The painted look of the flyers | `Resources/Ouch/Shaders/Flyer.shader` |
| Flyers, missions, challenges, hints, trophies as plain text | `Resources/Ouch/Data/` |

`Resources` is in `Flick Ragdoll Simulator/Assets/Ouch`. The `.bytes` files are 3D models and levels in the game's own format. `Flyer/FlyerData.cs`, `World/MeshPack.cs` and `Core/Blob.cs` show how they are read.

## What changed last (1 January 2027)

- The new name: neon sign on the title screen (`Resources/Ouch/Ui/logo.png`), app icon (`Settings/App Icon.png`), name of the app, sling plate, park signs, radio, money, credits.
- `Editor/OuchSetup.cs`: the menu in Unity is called Flick Ragdoll. The iPhone build gets the icon, and "Flick Ragdoll" as the name under it.
- The folder `Assets/Ouch`, the scripts and the `Ouch` namespace keep their names on purpose, so that updates still fit.

Before that: new, fuller faces for the 12 women, clearer eyes for the men, and hair that keeps its styled shape.

The downloads and the prompts for Freebuff are on the [`downloads` branch](https://github.com/noaha711/ouch-game/blob/downloads/README.md).

The music is used under Creative Commons Attribution 4.0. The credits are in `Resources/Ouch/Data/credits.txt` and on the game's Credits page.

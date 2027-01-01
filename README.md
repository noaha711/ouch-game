# OUCH! - the Unity version

This branch holds the Unity version of OUCH!. The web game (Three.js and Rapier) is on the `main` branch. The two are separate: nothing here changes the web game.

## Open it

Download this branch as a zip, unzip it, then in Unity Hub choose Add > Add project from disk and pick the folder `OUCH Unity`. It needs Unity 2022.3 or newer. Everything else is in `OUCH Unity/START HERE.txt`.

## Where things are

All scripts are C#, in `OUCH Unity/Assets/Ouch/Scripts`.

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

`Resources` is in `OUCH Unity/Assets/Ouch`. The `.bytes` files are 3D models and levels in the game's own format. `Flyer/FlyerData.cs`, `World/MeshPack.cs` and `Core/Blob.cs` show how they are read.

## What changed last (31 December 2026)

- New, fuller faces for the 12 women: models and skins in `Resources/Ouch/Flyers`, plus new small gallery pictures in `Resources/Ouch/Ui/faces`. All 24 expressions were fitted again. The men got clearer eyes.
- `Flyer/Actor.cs` (`Jiggle`): hair, ponytails and coat tails keep their styled shape while a flyer stands, and fall with gravity when they tip over.
- `Flyer/Face.cs`: fewer wrinkles on the women's faces. `Interface/FaceCam.cs` and `Interface/Menus.cs`: the close-ups look from slightly above.

The music is used under Creative Commons Attribution 4.0. The credits are in `Resources/Ouch/Data/credits.txt` and on the game's Credits page.

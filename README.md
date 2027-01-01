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
| Hair made of strands: look, wind and soft edges | `Resources/Ouch/Shaders/Hair.shader`, `Resources/Ouch/Fx/strands.png`, `Resources/Ouch/Flyers/<flyer>_hair.bytes` |
| The neon sign on the title screen | `Interface/NeonSign.cs`, `Resources/Ouch/Ui/sign*.png` |
| Flyers, missions, challenges, hints, trophies as plain text | `Resources/Ouch/Data/` |

`Resources` is in `Flick Ragdoll Simulator/Assets/Ouch`. The `.bytes` files are 3D models and levels in the game's own format. `Flyer/FlyerData.cs`, `World/MeshPack.cs` and `Core/Blob.cs` show how they are read.

## What changed last (1 January 2027, update 3)

- The title screen has the game's own neon sign (`Interface/NeonSign.cs`): it lights up letter by letter, flickers, and the dummy swings in the sling.
- Noah has a new look: gelled 1950s side part with faded sides, full beard, thin gold glasses.
- All 21 flyers with hair have new hair made of strands. Every flyer has an extra model `<flyer>_hair.bytes`. `FlyerData.cs` reads it, `Actor.cs` puts it on the same bones, `Face.cs` moves the beards with the mouth, `Hair.shader` draws it. The old hair in the flyer's own model is only the filler below it and throws the shadow.
- The hair gets its soft edges from MSAA (4x in both pipeline files in `Settings`).

Before that: the new name (update 2), and new, fuller faces for the 12 women (update 1).

The downloads and the prompts for Freebuff are on the [`downloads` branch](https://github.com/noaha711/ouch-game/blob/downloads/README.md).

The music is used under Creative Commons Attribution 4.0. The credits are in `Resources/Ouch/Data/credits.txt` and on the game's Credits page.

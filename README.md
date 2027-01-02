# Flick Ragdoll Simulator - the Unity version

This branch holds the Unity version of Flick Ragdoll Simulator, which was called OUCH! before. The web game (Three.js and Rapier) is on the `main` branch. The two are separate: nothing here changes the web game.

## Open it

Download this branch as a zip, unzip it, then in Unity Hub choose Add > Add project from disk and pick the folder `Flick Ragdoll Simulator`. It needs Unity 2022.3 or newer. Everything else is in `Flick Ragdoll Simulator/START HERE.txt`.

## Where things are

All scripts are C#, in `Flick Ragdoll Simulator/Assets/Ouch/Scripts`.

| What | File |
| --- | --- |
| Live cam: the small window that films the flyer's face from a camera on his head | `Interface/FaceCam.cs` |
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
| The painted look of the flyers | `Resources/Ouch/Shaders/Flyer.shader`, `Resources/Ouch/Flyers/<flyer>.jpg` (body) and `<flyer>_face.jpg` (face and eyes) |
| Hair made of strands: look, wind and soft edges | `Resources/Ouch/Shaders/Hair.shader`, `Resources/Ouch/Fx/strands.png`, `Resources/Ouch/Flyers/<flyer>_hair.bytes` |
| The neon sign on the title screen | `Interface/NeonSign.cs`, `Resources/Ouch/Ui/sign*.png` |
| Flyers, missions, challenges, hints, trophies as plain text | `Resources/Ouch/Data/` |

`Resources` is in `Flick Ragdoll Simulator/Assets/Ouch`. The `.bytes` files are 3D models and levels in the game's own format. `Flyer/FlyerData.cs`, `World/MeshPack.cs` and `Core/Blob.cs` show how they are read.

## What changed last (2 January 2027, update 6)

- Urban Jungle: the houses at both sides are solid. 92 boxes in the new file `Levels/downtown_fronts.json` stand exactly where the fronts and roofs are that you see, and the invisible walls moved behind them (`field` = the limits).
- At the end of every level the air slows a flyer down softly. The invisible walls give no points and no dust any more, and nobody can hold on to them (`World/LevelWorld.cs`: `IsEdge`, `Cushion`; `Game/HeroRun.cs`).
- The writing on the news helicopter can be read from both sides.

## Updates 4 and 5

- Noah was made again from head to toe: natural dark hair with a soft parting, a short full beard along a sharp jaw (real short hairs in `noah_hair.bytes` that move with the mouth), round silver glasses, diamond studs, black fleece-lined jacket, shirt with a plaid tie.
- All flyers have new faces: lively eyes that sit further forward, clear profiles, and a large picture for face and eyes of their own. A point of a flyer model with 32 added to its layer number lies on `<flyer>_face.jpg` (`FlyerData.cs` loads it, `Flyer.shader` draws it).
- The women's hair is made of real strands with a clean parting, in really different styles. The men's hair is combed and natural. Dusty Drifter has brown hair.
- The face cam is the live cam now (`Interface/FaceCam.cs`): a second camera in front of the flyer's head with a wide lens. It draws the real level behind the face, in every other frame only. Options > LIVE CAM switches it off. `_OuchFill` in `OuchCommon.hlsl` is the little light on it.

Before that: the neon sign and hair made of strands (update 3), the new name (update 2), and new, fuller faces for the 12 women (update 1).

The downloads and the prompts for Freebuff are on the [`downloads` branch](https://github.com/noaha711/ouch-game/blob/downloads/README.md).

The music is used under Creative Commons Attribution 4.0. The credits are in `Resources/Ouch/Data/credits.txt` and on the game's Credits page.

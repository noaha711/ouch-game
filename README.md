# Flick Ragdoll Simulator: downloads

Everything for Freebuff and ChatGPT in one place. Every link downloads right away.

| Download | What it is | Size |
| --- | --- | --- |
| [**Update 3: neon sign, new Noah, real hair**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-03-sign-noah-hair.zip) | For the game that is already in Freebuff. Updates 1 and 2 are in it too. Its installer joins the changes with yours. | 89 MB |
| [**Whole Unity game**](https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip) | The newest version, complete, for a fresh start. | 248 MB |
| [**Code only**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip) | Scripts, shaders and data of the newest version, without models, pictures and sound. Small enough for ChatGPT. For reading only. | 0.3 MB |

![The title screen with the neon sign and the new Noah](title.jpg)

## Super prompt for Freebuff: update 3

Copy everything in the box and paste it into Freebuff.

```text
SUPER PROMPT - UPDATE 3: NEON SIGN, NEW NOAH, REAL HAIR

You program my Unity game, Flick Ragdoll Simulator. Claude makes the visual changes, ChatGPT makes 3D models and assets, and you put everything together in one project.

1. SAVE FIRST
Commit the game to git, or copy the whole game folder, before you change anything.

2. DOWNLOAD
Download the update and unzip it into a folder of its own, outside the game folder. Updates 1 and 2 are in it too.
curl -L -o update-03.zip https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-03-sign-noah-hair.zip

3. PUT IT IN
The game folder is the one that holds Assets, Packages and ProjectSettings. In the unzipped update folder, run:
node install.mjs "path to the game folder"
It makes a backup, replaces the old files, and joins the new changes with the changes you made.
- If it lists files as "Joined": read them and check that your part still works.
- If it lists files to "join by hand": keep your changes and add mine. The folder "changes" shows exactly what is new.
- If it says the game is older than the update: download the whole game from https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip and carry your own changes over.

4. ONE NEON SIGN
The title screen now has my own neon sign (Scripts/Interface/NeonSign.cs, pictures Ui/sign.png and Ui/sign_*.png). If you put a sign there yourself, take yours out and keep this one. The pictures Ui/logo.png and Ui/logo_glow.png are gone. If something of yours still uses them, let it use Ui/sign.png.

5. THE HAIR
A flyer now has two meshes on the same bones: Actor.Skin and Actor.Hair (Actor.Hair is null for the three flyers without hair).
- If you wrote code that shows, hides, recolours or copies a flyer, do the same with Actor.Hair.
- Keep MSAA at 4x in Assets/Ouch/Settings/Ouch Phone.asset and Ouch Computer.asset. The hair gets its soft edges from it.
Change nothing else about the look of the flyers.

6. RULES
- C# only, Unity 2022.3 or newer. The game must run on iPhone and iPad.
- .bytes files are 3D models in the game's own format. Never open, convert or save them.
- Keep every .meta file. Do not rename or move files.

7. CHECK AND REPORT
- Run the installer once more. It must say "Updated: 0" and "Done".
- If you can open Unity: the Console must show no errors, and nothing may be pink.
- Tell me in simple words what went in, what was joined, and what I should look at in Unity. On the title screen there must be the neon sign with the crash dummy in the sling, and Noah with black gelled hair, a full beard and round glasses.
- Delete the zip and the unzipped update folder. Keep the backup.

8. SHARE IT WITH CLAUDE
If you can push to my GitHub repository noaha711/ouch-game, save the game folder there in a branch called "freebuff", so that Claude builds on your newest version. Leave out the folders Library, Temp, Logs, obj, Builds and UserSettings. Never push to the branches main, unity or downloads. If you cannot push, skip this and tell me.
```

## What is in update 3

<img src="icon.png" width="150" align="right" alt="The app icon">

- **The neon sign** on the title screen. The letters light up one after another, and the crash dummy swings in the sling. Tap it.
- **The new Noah:** black 1950s hair, gelled to his right, with a parting and faded sides, a full beard, thin gold glasses and a gold stud.
- **Real hair** for all 21 flyers that have hair. It is made of thousands of strands, with loose ends and a shine that moves with the head. Long hair swings and flutters in the wind.
- Beards made of strands for Noah, Dusty Drifter and Captain Catastrophe. They move with the mouth.
- A new app icon and new gallery pictures.

![The hair before and now](hair-before-after.jpg)

![All 24 flyers](flyers.jpg)

## What was in the updates before

- **Update 2:** the new name Flick Ragdoll Simulator everywhere in the game, and an app icon. OUCH stays as the name of the kick in the air.
- **Update 1:** new, fuller faces for all 12 women, clearer eyes for the men, and hair that hangs the way it was styled.

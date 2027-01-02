# Flick Ragdoll Simulator: downloads

Everything for Freebuff and ChatGPT in one place. Every link downloads right away.

| Download | What it is | Size |
| --- | --- | --- |
| [**Update 5, part 1**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-1.zip) | For the game that is already in Freebuff: the final Noah with his full beard, new faces, real hair, live cam. Updates 1 to 4 are in it too. Its installer joins the changes with yours. | 86 MB |
| [**Update 5, part 2**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-2.zip) | The rest of the flyers. Unzip it into the same folder as part 1. | 26 MB |
| [**Whole Unity game**](https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip) | The newest version, complete, for a fresh start. | 267 MB |
| [**Code only**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip) | Scripts, shaders and data of the newest version, without models, pictures and sound. Small enough for ChatGPT. For reading only. | 0.3 MB |

![The title screen with the neon sign and the final Noah](title.jpg)

## Super prompt for Freebuff: update 5

Copy everything in the box and paste it into Freebuff. All links are inside.

```text
SUPER PROMPT - UPDATE 5: THE FINAL NOAH, NEW FACES, REAL HAIR, LIVE CAM

You program my Unity game, Flick Ragdoll Simulator. Claude makes the visual changes, ChatGPT makes 3D models and assets, and you put everything together in one project. This update finishes the look of all 24 flyers. It takes the place of every update before it: if you have started on update 4, or finished it, put this one on top. Do the steps in this order.

ALL FILES
- Update, part 1 (86 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-1.zip
- Update, part 2 (26 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-2.zip
- Whole game, newest version (267 MB, only if step 3 tells you to): https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip
- Code only, for reading (0.3 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip
Pictures of how it has to look:
- Title screen: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/title.jpg
- All 24 flyers: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/flyers.jpg
- Live cam: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/live-cam.jpg
- App icon: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/icon.png

1. SAVE FIRST
Commit the game to git, or copy the whole game folder, before you change anything.

2. DOWNLOAD
Make a new folder "update-05" outside the game folder. Download both parts into it and unzip both right there, into the same folder. Updates 1 to 4 are in it too.
curl -L -O https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-1.zip
curl -L -O https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-05-part-2.zip

3. PUT IT IN
The game folder is the one that holds Assets, Packages and ProjectSettings. In the folder update-05, run:
node install.mjs "path to the game folder"
It makes a backup, replaces the old files, and joins the new changes with the changes you made. Read what it says:
- "part 2 is missing": unzip both parts into the same folder and run it again.
- "Joined": read those files and check that your part still works.
- "JOIN BY HAND": keep your changes and add mine. The folder "changes" shows exactly what is new.
- "older than this update": download the whole game and carry your own changes over.

4. WHAT YOU NEED TO KNOW ABOUT IT
- One neon sign: the title screen has my own sign (Scripts/Interface/NeonSign.cs, pictures Ui/sign.png and Ui/sign_*.png). If you made a sign too, take yours out. Ui/logo.png and Ui/logo_glow.png are gone. If something of yours still uses them, let it use Ui/sign.png.
- Hair: a flyer has two meshes on the same bones, Actor.Skin and Actor.Hair (Actor.Hair is null for the three flyers without hair). Code that shows, hides, recolours or copies a flyer has to do the same with Actor.Hair.
- Faces: Flyers/<flyer>_face.jpg is a second picture on the flyer's material (_FaceTex). If you copy a flyer's material, keep it.
- Live cam: Scripts/Interface/FaceCam.cs is the camera on the flyer's head now. Its switch is in the options: LIVE CAM. It takes the place of the face cam. Keep only this one.
- Keep MSAA at 4x in Assets/Ouch/Settings/Ouch Phone.asset and Ouch Computer.asset. The hair gets its soft edges from it.
Change nothing else about the look of the flyers.

5. RULES
- C# only, Unity 2022.3 or newer. The game must run on iPhone and iPad.
- .bytes files are 3D models in the game's own format. Never open, convert or save them.
- Keep every .meta file. Do not rename or move files.
- If I paste links from ChatGPT below this prompt, put those files in after this update. If they change something that is in this update, ask me which one to keep.

6. CHECK
- Run the installer once more. It must say "Updated: 0" and "Done".
- Open the project in Unity and wait until everything is imported. The Console must show no errors, and nothing may be pink. Then use the menu Flick Ragdoll > Check the project.
- No window? Close Unity and run it from the terminal: Unity -batchmode -quit -projectPath "path to the game folder" -logFile check.txt
  Then look for "error CS" in check.txt. There must be none.
- Compare the game with the pictures above: Noah with natural dark hair, a short full beard, round silver glasses and the black jacket; the neon sign; the live cam with the real level behind the face.
- Do one throw in each of the three levels. Switch LIVE CAM off and on in the options.

7. FINISH
- Make the app: menu Flick Ragdoll > Make the iPhone and iPad app (Xcode project). The steps after that are in START HERE.txt.
- Tell me in simple words what went in, what was joined, what you could not check, and what I should look at myself.
- Delete the folder update-05. Keep the backup.

8. SHARE IT WITH CLAUDE
If you can push to my GitHub repository noaha711/ouch-game, save the game folder there in a branch called "freebuff", so that Claude builds on your newest version. Leave out the folders Library, Temp, Logs, obj, Builds and UserSettings. Never push to the branches main, unity or downloads. If you cannot push, skip this and tell me.
```

Too long to paste? This does the same:

```text
Read this super prompt and follow it step by step: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/super-prompt-update-05.txt
```

## What is in update 5

<img src="icon.png" width="150" align="right" alt="The app icon">

- **The final Noah:** natural dark hair with a soft parting, a short full beard along a sharp jaw, round silver glasses, diamond studs, a black fleece-lined jacket, a shirt with a plaid tie.
- **New faces for everybody:** big, lively eyes, clear profiles, and a large picture for every face.
- **Real strands of hair** for the women, in really different styles, and natural combed hair for the men. Dusty Drifter has brown hair.
- **Live cam:** the small window films the flyer like an action camera on his head, with the real level racing past behind him. Options > LIVE CAM switches it off.
- A new app icon and new gallery pictures.

![The live cam in the window on the right](live-cam.jpg)

![Eight flyers before this update and now](before-after.jpg)

![All 24 flyers](flyers.jpg)

## What was in the updates before

- **Update 4:** the same as update 5, but with light stubble for Noah. Its two zips are still here for anybody who has started with it.
- **Update 3:** the neon sign on the title screen, and hair made of strands that swings and flutters in the wind.
- **Update 2:** the new name Flick Ragdoll Simulator everywhere in the game, and an app icon. OUCH stays as the name of the kick in the air.
- **Update 1:** fuller faces for all 12 women, and hair that hangs the way it was styled.

# Flick Ragdoll Simulator: downloads

Everything for Freebuff and ChatGPT in one place. Every link downloads right away.

| Download | What it is | Size |
| --- | --- | --- |
| [**Update 6, part 1**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-1.zip) | For the game that is already in Freebuff: everything new in one go, all characters and all features. Updates 1 to 5 are in it too. Its installer joins the changes with yours. | 87 MB |
| [**Update 6, part 2**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-2.zip) | The rest of the flyers. Unzip it into the same folder as part 1. | 26 MB |
| [**Whole Unity game**](https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip) | The newest version, complete, for a fresh start. | 267 MB |
| [**Code only**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip) | Scripts, shaders and data of the newest version, without models, pictures and sound. Small enough for ChatGPT. For reading only. | 0.3 MB |

![The title screen with the neon sign and the final Noah](title.jpg)

## Super prompt for Freebuff: update 6

Copy everything in the box and paste it into Freebuff. All links are inside.

```text
SUPER PROMPT - UPDATE 6: EVERYTHING NEW IN ONE GO (ALL CHARACTERS, ALL FEATURES)

You program my Unity game, Flick Ragdoll Simulator. Claude makes the visual changes, ChatGPT makes 3D models and assets, and you put everything together in one project. This update holds everything Claude has made so far: updates 1 to 5 are in it, and the newest fixes. If you have started on an older update, or finished one, put this one on top. Do the steps in this order.

ALL FILES
- Update, part 1 (87 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-1.zip
- Update, part 2 (26 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-2.zip
- Whole game, newest version (267 MB, only if step 3 tells you to): https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip
- Code only, for reading (0.3 MB): https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip
Pictures of how it has to look:
- Title screen: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/title.jpg
- All 24 flyers: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/flyers.jpg
- Live cam: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/live-cam.jpg
- App icon: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/icon.png

WHAT IS NEW: THE CHARACTERS
- New faces: every face has a large picture of its own, big lively eyes, a clear side profile and 24 expressions. The flyers use them on the title screen, in the gallery, in the air and after the crash.
- All 21 flyers with hair have hair made of thousands of real strands. It swings with the body and flutters in the wind. Beards move with the mouth.
- Noah, the free first flyer, was made again from head to toe: natural dark hair with a soft parting, a short full beard, a sharp jaw, round silver glasses, diamond studs, black fleece-lined jacket, shirt, plaid tie.
- The 12 women have fuller faces, clean make-up and really different hair: long and straight, wavy, curly, braided, short, a fringe, a ponytail.
- The men have natural combed hair. Dusty Drifter is a man in his 40s with brown hair and a brown beard.
- New gallery pictures for all 24.
The order in the picture flyers.jpg, from the top left: Noah, The 9-to-5er, Vacation Disaster, Castaway, Crash Nurse, Dusty Drifter, Jack Crash, Simone Sparks, Buffalo Belle, Zina Torque, Captain Catastrophe, Inês Maré, Viper Vale, Jungle Jinx, Emerald Ace, Midnight Mercy, Ruby Encore, Riot Rex, Throttle, Vesper Hex, Silent Mimi, Bonehead, Marisol Vega, Chrome Reaper.

WHAT IS NEW: THE GAME
- New name everywhere: Flick Ragdoll Simulator. New app icon.
- My neon sign on the title screen. The letters light up one after another, and the crash dummy swings in the sling.
- Live cam: a small window films the flyer like an action camera on his head, with the real level racing past behind his face. Options > LIVE CAM switches it off.
- Solid houses in Urban Jungle: you crash into the fronts you see and land on their roofs. At the end of every level the air slows a flyer down softly. Before, he could hit an invisible wall and hold on to it.
- The writing on the news helicopter is no longer mirrored.

1. SAVE FIRST
Commit the game to git, or copy the whole game folder, before you change anything.

2. DOWNLOAD
Make a new folder "update-06" outside the game folder. Download both parts into it and unzip both right there, into the same folder.
curl -L -O https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-1.zip
curl -L -O https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-06-part-2.zip

3. PUT IT IN
The game folder is the one that holds Assets, Packages and ProjectSettings. In the folder update-06, run:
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
- Live cam: Scripts/Interface/FaceCam.cs is the camera on the flyer's head now. It takes the place of the face cam. Keep only this one.
- Edge of a level: LevelWorld.IsEdge and LevelWorld.Cushion (Scripts/World/LevelWorld.cs) know the invisible walls. Code of yours that reacts to walls should skip a collider when IsEdge is true. The solid houses of Urban Jungle are in Levels/downtown_fronts.json. If you ever move or swap a house there, change its box too.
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
- Compare the game with the four pictures above.
- Play it and check that all of this still works after joining your changes with mine: the three levels (Urban Jungle, Splash World, Theme Park), pulling back and letting go, steering in the air, the OUCH kick, the POSE button with its six poses, the GRAB button, the live cam with its switch in the options, the gallery with the FACE button, the 15 mini-games, missions and trophies.

7. FINISH
- Make the app: menu Flick Ragdoll > Make the iPhone and iPad app (Xcode project). The steps after that are in START HERE.txt.
- Tell me in simple words what went in, what was joined, what you could not check, and what I should look at myself.
- Delete the folder update-06. Keep the backup.

8. SHARE IT WITH CLAUDE
If you can push to my GitHub repository noaha711/ouch-game, save the game folder there in a branch called "freebuff", so that Claude builds on your newest version. Leave out the folders Library, Temp, Logs, obj, Builds and UserSettings. Never push to the branches main, unity or downloads. If you cannot push, skip this and tell me.
```

Too long to paste? This does the same:

```text
Read this super prompt and follow it step by step: https://raw.githubusercontent.com/noaha711/ouch-game/downloads/super-prompt-update-06.txt
```

## What is in update 6

**New in update 6**

- **Solid houses in Urban Jungle:** you crash into the fronts you see, land on their roofs and can hang on to them.
- **A soft end for every level:** the air slows a flyer down. Before, he could hit an invisible wall in mid-air and hold on to it.
- The writing on the news helicopter can be read from both sides.

**All the new looks and features of the updates before are in it too**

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

- **Update 5:** the same characters and live cam, without the solid houses and the soft end of the levels. Its two zips are still here for anybody who has started with it.
- **Update 4:** the same as update 5, but with light stubble for Noah.
- **Update 3:** the neon sign on the title screen, and hair made of strands that swings and flutters in the wind.
- **Update 2:** the new name Flick Ragdoll Simulator everywhere in the game, and an app icon. OUCH stays as the name of the kick in the air.
- **Update 1:** fuller faces for all 12 women, and hair that hangs the way it was styled.

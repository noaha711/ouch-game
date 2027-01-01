# Flick Ragdoll Simulator: downloads

Everything for Freebuff and ChatGPT in one place. Every link downloads right away.

| Download | What it is | Size |
| --- | --- | --- |
| [**Update 2: the new name**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-02-new-name.zip) | For the game that is already in Freebuff. Update 1 (human faces) is in it too. Its installer joins the changes with yours. | 69 MB |
| [**Whole Unity game**](https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip) | The newest version, complete, for a fresh start. | 232 MB |
| [**Code only**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip) | Scripts, shaders and data of the newest version, without models, pictures and sound. Small enough for ChatGPT. For reading only. | 0.2 MB |

![The title screen with the new name](title.jpg)

## Super prompt for Freebuff: update 2

Copy everything in the box and paste it into Freebuff.

```text
SUPER PROMPT - UPDATE 2: THE NEW NAME

You program my Unity game. It is now called "Flick Ragdoll Simulator". Before, it was called OUCH!. Claude makes the visual changes, ChatGPT makes 3D models and assets, and you put everything together in one project.

1. SAVE FIRST
Commit the game to git, or copy the whole game folder, before you change anything.

2. DOWNLOAD
Download the update and unzip it into a folder of its own, outside the game folder. Update 1 (the human faces) is in it too.
curl -L -o update-02.zip https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-02-new-name.zip

3. PUT IT IN
The game folder is the one that holds Assets, Packages and ProjectSettings. In the unzipped update folder, run:
node install.mjs "path to the game folder"
It makes a backup, replaces the old files, and joins the new changes with the changes you made.
- If it lists files as "Joined": read them and check that your part still works.
- If it lists files to "join by hand": keep your changes and add mine. The folder "changes" shows exactly what is new.
- If it says the game is older than the update: download the whole game from https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip and carry your own changes over.

4. THE NAME EVERYWHERE
If you added anything of your own that shows the old name OUCH!, change it to Flick Ragdoll Simulator. Keep these as they are:
- "OUCH" as the name of the kick in the air, and its meter on the screen
- the folder Assets/Ouch, the scripts, the namespace Ouch, and the app ID com.almeidaproductions.ouch
Change nothing else in this step.

5. RULES
- C# only, Unity 2022.3 or newer. The game must run on iPhone and iPad.
- .bytes files are 3D models in the game's own format. Never open, convert or save them.
- Keep every .meta file. Do not rename or move files.

6. CHECK AND REPORT
- Run the installer once more. It must say "Updated: 0" and "Done".
- Tell me in simple words what went in, what was joined, and what I should look at in Unity. On the title screen there must be a neon sign that says FLICK RAGDOLL SIMULATOR.
- Delete the zip and the unzipped update folder. Keep the backup.

7. SHARE IT WITH CLAUDE
If you can push to my GitHub repository noaha711/ouch-game, save the game folder there in a branch called "freebuff", so that Claude builds on your newest version. Leave out the folders Library, Temp, Logs, obj, Builds and UserSettings. Never push to the branches main, unity or downloads. If you cannot push, skip this and tell me.
```

## What is in update 2

<img src="icon.png" width="150" align="right" alt="The app icon">

- The game is called **Flick Ragdoll Simulator**. It was OUCH! before.
- A new neon sign on the title screen, in the style of the old one.
- An app icon for the phone, with "Flick Ragdoll" as the short name under it.
- The name on the sling, at the theme park, on the radio, in the money and in the credits.
- OUCH stays as the name of the kick in the air.

## What was in update 1

New, fuller faces for all 12 women, clearer eyes for the men, and hair that hangs the way it was styled.

![All 24 flyers](flyers.jpg)

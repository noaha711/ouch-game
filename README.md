# OUCH! downloads

Everything for Freebuff and ChatGPT in one place. Every link downloads right away.

| Download | What it is | Size |
| --- | --- | --- |
| [**Whole Unity game**](https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip) | The newest version, complete. Update 1 is already in it. | 231 MB |
| [**Update 1: human faces**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-01-human-faces.zip) | Only the 80 files that changed, with an installer that leaves your own code changes alone. | 67 MB |
| [**Code only**](https://raw.githubusercontent.com/noaha711/ouch-game/downloads/code-only.zip) | Scripts, shaders and data of the newest version, without models, pictures and sound. Small enough for ChatGPT. For reading only. | 0.2 MB |

![All 24 flyers in the newest version](flyers.jpg)

## Super prompt for Freebuff: update 1

Copy everything in the box and paste it into Freebuff. It works with and without the game already in Freebuff.

```text
SUPER PROMPT - UPDATE 1: HUMAN FACES

You program my Unity game. Claude makes the visual changes, ChatGPT makes 3D models and assets, and you put everything together in one project. I give you files as download links.

1. SAVE FIRST
Commit the game to git, or copy the whole game folder, before you change anything.

2. DOWNLOAD
The game folder is the one that holds Assets, Packages and ProjectSettings.

If this workspace does not have that folder yet, download the whole game and unzip it. The folder "OUCH Unity" is then the game folder. Update 1 is already in it, so go on with point 4.
curl -L -o ouch-unity.zip https://github.com/noaha711/ouch-game/archive/refs/heads/unity.zip

If the game is already here, download only the update. Unzip it into a folder of its own, outside the game folder.
curl -L -o update-01.zip https://raw.githubusercontent.com/noaha711/ouch-game/downloads/update-01-human-faces.zip

3. PUT IT IN
In the unzipped update folder, run:
node install.mjs "path to the game folder"
It makes a backup, replaces the old files, and never overwrites code that you changed.
- If it lists files to join by hand: keep your changes and add mine. code-changes.patch shows exactly what is new.
- If it says the game is older than the update: download the whole game instead, and carry your own changes over.

4. RULES
- Read "START HERE.txt" in the game folder first.
- Stay with C# and Unity 2022.3 or newer. The game must run on iPhone and iPad.
- .bytes files are 3D models in the game's own format. Never open, convert or save them.
- Keep every .meta file. Do not rename or move files.
- Change nothing else in this step: no clean-up, no rewriting.

5. CHECK AND REPORT
- Run the installer once more. Apart from files you joined by hand, it must say "Already up to date".
- Tell me in simple words what went in, what you joined by hand, and what I should look at in Unity. The new faces are in the gallery: tap FACE.
- Delete the zip and the unzipped update folder. Keep the backup.
```

## What is in update 1

- New, fuller faces for all 12 women, with clean skin, bigger and clearer eyes, and curved lashes. All 24 expressions were fitted to them.
- Clearer eyes for the men, and 24 new small gallery pictures.
- Hair, ponytails and coat tails hang the way they were styled, and fall with gravity when a flyer tips over.
- The close-ups look from slightly above, and the caption in the gallery no longer covers the chin.

![Before and after](update-01-before-after.jpg)

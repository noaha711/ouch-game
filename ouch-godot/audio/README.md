# audio/

Sound effects and music, plus the `AudioStreamPlayer` scenes that trigger them.

The web build synthesises every sound with WebAudio (~1,900 lines), so this folder
is empty for now. The port's audio phase will either bake those synths to `.ogg`
files here or rebuild them with `AudioStreamGenerator`.

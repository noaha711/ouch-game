# OUCH! Ragdoll Mayhem — Godot port

A separate project. The original web game sits where it was and is never written
to; `ouch-tools/freeze-manifest.sha256` proves it (111 files, checksummed).

Engine **Godot 4.4.1**, target **iPhone**, renderer **Mobile** — the one Godot
defaults to on iOS, drawing through Metal on Apple Silicon.

## Layout

```
project.godot           Mobile renderer, 6 named collision layers, input map, 120 Hz physics
scenes/
  main.tscn             the game scene (own the level, player, camera, HUD)
  player/               player_character.tscn   reusable, 11-body ragdoll
  npc/                  npc_character.tscn      reusable crowd character
  props/                environment_prop.tscn   crate / cone / barrel, one scene
levels/                 street_level.tscn      a level is a scene
ui/                     hud.tscn + hud.gd      pull meter, speed, prompts
scripts/
  core/                 config, aim maths, physics layers, game state machine
  player/               ragdoll builder, player character
  npc/                  npc character
  world/                slingshot rig, street level, props
  camera/               aim / chase / aftermath camera
  fx/                   aim arc and landing ring
models/ materials/ textures/ animations/ audio/   real assets land here
tests/                  parity, physics, full-loop checks
```

## Physics architecture

Six collision layers, and only six: `world` (1), `player` (2), `npc` (3),
`prop` (4), `debris` (5), `trigger` (6). `scripts/core/physics.gd` owns the layer
constants, the only correct masks, and the body helpers — build bodies through it
and an object cannot end up on the wrong layer.

## Input

Touch and mouse drag are handled directly (the drag *is* the pouch). Every other
control goes through the input map, each action bound to keyboard and gamepad:
`pull`, `retry`, `pause`, `steer_left/right/up/down`.

## Run it

```sh
godot --path ouch-godot                                  # play
godot --headless --path ouch-godot res://tests/TestRunner.tscn
godot --headless --path ouch-godot --fixed-fps 120 res://tests/FlowTest.tscn
```

## Verified

- 649 checks: folder layout, renderer setting, layer masks, input bindings, every
  scene loading and instantiating, aiming maths against fixtures taken from the
  running web game, the arc solver, a thrown ragdoll surviving real physics, and
  the slingshot's pull/release geometry.
- 12 checks end-to-end: real scene, synthetic drag, flight, landing, reset.
- Original untouched: 111 checksums verified.

## Not done yet

Crowd placement and AI, the two levels' art, props and breakables beyond crates,
scoring/injuries/combos, currency and unlocks, missions, audio, menus, costumes,
the real character models. Nothing here has been rendered on a device.

# models/

Character and prop meshes go here (`.glb` / `.gltf`), one folder per subject.

Everything is currently built from primitives in code, so this folder starts
empty. When real models arrive, the character keeps its 11-part ragdoll: each
imported mesh is parented to the matching body in `scripts/player/ragdoll.gd`
(`pelvis`, `torso`, `head`, `armUL`…), and the physics does not change.

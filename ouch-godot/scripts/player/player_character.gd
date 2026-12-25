## Reusable player character.
##
## The scene is a Node3D plus this script; the ragdoll is assembled underneath it
## at runtime so every instance is a real 11-body physics character. Drop
## `scenes/player/player_character.tscn` into any level and it works: it builds
## himself frozen on the player layer, and the level calls spawn_at() then launch().
##
## The node itself stays at the world origin — the ragdoll parts carry the world
## positions, which keeps the character identical in every level.
class_name PlayerCharacter
extends Node3D

signal launched(velocity: Vector3)
signal touched_down(impact_speed: float)

@export var start_frozen: bool = true
## Turn the spawn yaw to face the shot: 90 degrees turns the model's +Z to +X.
@export var spawn_yaw: float = PI / 2.0
## Optional colour overrides ({skin, shirt, pants, shoe}) for costumes later on.
var palette: Dictionary = {}

var ragdoll: Ragdoll


func _ready() -> void:
	if ragdoll == null:
		ragdoll = Ragdoll.new()
		ragdoll.name = "Ragdoll"
		add_child(ragdoll)
		ragdoll.build(
			Vector3.ZERO, start_frozen,
			OuchPhysics.PLAYER, OuchPhysics.MASK_PLAYER, palette
		)
	add_to_group(OuchPhysics.GROUP_PLAYER)


## Put him back on the slingshot, standing still in the loaded pose.
func spawn_at(pelvis: Vector3) -> void:
	ragdoll.reset_to(pelvis, spawn_yaw)


func launch(velocity: Vector3) -> void:
	ragdoll.launch(velocity)
	launched.emit(velocity)


## Air control: lean the flight path.
func steer(acceleration: Vector3, delta: float) -> void:
	ragdoll.steer(acceleration, delta)


func speed() -> float:
	return ragdoll.speed()


func velocity() -> Vector3:
	return ragdoll.velocity()


func centre() -> Vector3:
	return ragdoll.centre()


func pelvis_position() -> Vector3:
	return ragdoll.pelvis_position()


func lowest_point() -> float:
	return ragdoll.lowest_point()


func hand(part: String = "armLL") -> Vector3:
	var rb: RigidBody3D = ragdoll.parts[part]
	return rb.global_position

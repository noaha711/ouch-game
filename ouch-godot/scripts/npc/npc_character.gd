## Reusable crowd character.
##
## Same 11-body ragdoll as the player, on the NPC layer, in a colour of its own.
## An NPC starts frozen (standing about), can be knocked flying by anything that
## hits it, and reports when it has come to rest.
class_name NpcCharacter
extends Node3D

signal knocked(velocity: Vector3)

@export var spawn_yaw: float = -PI / 2.0
@export var shirt: Color = Color(0.85, 0.4, 0.32)
@export var pants: Color = Color(0.25, 0.3, 0.4)
@export var skin: Color = Color(0.9, 0.72, 0.58)

var ragdoll: Ragdoll
var _rest_time: float = 0.0


func _ready() -> void:
	if ragdoll == null:
		ragdoll = Ragdoll.new()
		ragdoll.name = "Ragdoll"
		add_child(ragdoll)
		ragdoll.build(
			Vector3.ZERO, true, OuchPhysics.NPC, OuchPhysics.MASK_NPC,
			{"shirt": shirt, "pants": pants, "skin": skin}
		)
	add_to_group(OuchPhysics.GROUP_NPC)


## Stand the NPC up at a world position.
func place_at(pelvis: Vector3) -> void:
	ragdoll.reset_to(pelvis, spawn_yaw)
	_rest_time = 0.0


## Everything goes flying eventually.
func knock(velocity: Vector3) -> void:
	ragdoll.launch(velocity)
	knocked.emit(velocity)


func speed() -> float:
	return ragdoll.speed()


func pelvis_position() -> Vector3:
	return ragdoll.pelvis_position()


func is_resting() -> bool:
	return ragdoll.speed() < 0.8


func _physics_process(delta: float) -> void:
	if ragdoll == null or is_resting():
		_rest_time += delta
	else:
		_rest_time = 0.0

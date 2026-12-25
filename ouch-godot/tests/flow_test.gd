## End-to-end loop check, headless: load the real game scene, fire a synthetic
## drag, and follow the state machine all the way to a landing and a reset.
##
##   godot --headless --path ouch-godot --fixed-fps 120 res://tests/FlowTest.tscn
extends Node

var _fails: int = 0
var _checks: int = 0


func _ok(condition: bool, label: String) -> void:
	_checks += 1
	if not condition:
		_fails += 1
		print("  FAIL  ", label)


func _ready() -> void:
	var packed: PackedScene = load("res://scenes/main.tscn")
	var game: Node3D = packed.instantiate()
	add_child(game)
	await get_tree().process_frame
	await get_tree().process_frame

	_ok(game.get("state") == 0, "starts in the aim state")
	_ok(game.get("launcher") != null and game.get("player") != null, "level, launcher and player are built")

	var hero: PlayerCharacter = game.get("player")
	_ok(hero.ragdoll.parts.size() == 11, "player is an 11-part ragdoll")
	_ok(hero.ragdoll.parts["pelvis"].collision_layer == OuchPhysics.PLAYER, "player bodies are on the player layer")

	var start_x: float = hero.pelvis_position().x

	# a 150 px pull, down and to the right: a hard, slightly angled shot
	game.call("_fire", Vector2(150.0, 150.0))
	_ok(game.get("state") == 1, "firing puts the game into flight")
	_ok(hero.speed() > 10.0, "the flyer leaves the sling (%.1f m/s)" % hero.speed())

	var flew := false
	for i in range(240):
		await get_tree().physics_frame
		if hero.pelvis_position().x - start_x > 8.0:
			flew = true
			break
	_ok(flew, "the flyer travels downrange")

	var landed := false
	for i in range(1500):
		await get_tree().physics_frame
		if game.get("state") == 2:
			landed = true
			break
	_ok(landed, "the flight ends in a landing (state %s)" % game.get("state"))

	var spread: float = 0.0
	var pelvis: Vector3 = hero.pelvis_position()
	for part in hero.ragdoll.parts.values():
		spread = maxf(spread, (part as RigidBody3D).global_position.distance_to(pelvis))
	_ok(spread < 1.8, "the ragdoll is intact after landing (spread %.2f m)" % spread)
	_ok(pelvis.y > -1.0, "the body is above the floor after landing (y %.2f)" % pelvis.y)

	game.call("_reset")
	await get_tree().physics_frame
	_ok(game.get("state") == 0, "reset goes back to aiming")
	_ok(hero.speed() == 0.0, "reset leaves the body standing still")

	print("")
	if _fails == 0:
		print("PASS  flow loop: %d checks" % _checks)
	else:
		print("FAIL  flow loop: %d of %d checks failed" % [_fails, _checks])
	get_tree().quit(1 if _fails > 0 else 0)

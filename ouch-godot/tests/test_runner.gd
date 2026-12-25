## Headless verification for the Godot port.
##
##   godot --headless --path ouch-godot res://tests/TestRunner.tscn
##
## Two halves:
##   1. maths parity — the ported aiming maths against numbers generated from the
##      running web game (tests/fixtures/aim.json), plus the speed curve
##   2. live physics — build the ragdoll and the launcher in a real scene tree,
##      throw the body, and check the joint chain survives a full flight
extends Node

var _fails: int = 0
var _checks: int = 0
var _fixtures: Dictionary = {}


func _ready() -> void:
	_test_project_structure()
	_test_input_map()
	_test_scenes()
	_load_fixtures()
	_test_axis()
	_test_parity()
	_test_arcs()
	_test_speed_curve()
	await _test_ragdoll_flight()
	_test_launcher()

	print("")
	if _fails == 0:
		print("PASS  %d checks" % _checks)
	else:
		print("FAIL  %d of %d checks failed" % [_fails, _checks])
	get_tree().quit(1 if _fails > 0 else 0)


func _ok(condition: bool, label: String) -> void:
	_checks += 1
	if not condition:
		_fails += 1
		print("  FAIL  ", label)


func _close(a: float, b: float, eps: float = 0.000001) -> bool:
	return absf(a - b) <= eps * maxf(1.0, absf(b))


func _load_fixtures() -> void:
	var text: String = FileAccess.get_file_as_string("res://tests/fixtures/aim.json")
	var parsed: Variant = JSON.parse_string(text)
	if parsed == null:
		_fails += 1
		print("  FAIL  could not parse tests/fixtures/aim.json")
		return
	_fixtures = parsed


func _test_axis() -> void:
	for row in _fixtures.get("axis", []):
		var got: float = AimMath.pull_axis(float(row.unit), float(row.dead))
		_ok(_close(got, float(row.value)), "pull_axis(%s, %s) = %s (want %s)" % [row.unit, row.dead, got, row.value])


func _test_parity() -> void:
	var cases: Array = _fixtures.get("cases", [])
	_ok(cases.size() > 40, "fixture count (%d)" % cases.size())
	for row in cases:
		var aim: Dictionary = AimMath.aim_from_drag(float(row.dx), float(row.dy), float(row.reach))
		_ok(_close(aim.power, float(row.power)), "power %s,%s" % [row.dx, row.dy])
		_ok(_close(aim.yaw, float(row.yaw)), "yaw %s,%s" % [row.dx, row.dy])
		_ok(_close(aim.pitch, float(row.pitch)), "pitch %s,%s" % [row.dx, row.dy])
		_ok(bool(row.aimed) == bool(aim.aimed), "aimed flag %s,%s" % [row.dx, row.dy])
		_ok(_close(AimMath.aim_speed(aim.power), float(row.speed)), "speed %s,%s" % [row.dx, row.dy])
		var dir: Vector3 = AimMath.aim_direction(aim.yaw, aim.pitch)
		_ok(_close(dir.x, float(row.dir[0])), "dir.x %s,%s" % [row.dx, row.dy])
		_ok(_close(dir.y, float(row.dir[1])), "dir.y %s,%s" % [row.dx, row.dy])
		_ok(_close(dir.z, float(row.dir[2])), "dir.z %s,%s" % [row.dx, row.dy])


func _test_arcs() -> void:
	for row in _fixtures.get("arcs", []):
		var path: Dictionary = AimMath.flight_path(
			Vector3(-10.5, 2.6, 0.0), float(row.power), float(row.yaw), float(row.pitch)
		)
		_ok(_close(path.t, float(row.t), 0.001), "arc time p=%s (%.3f vs %s)" % [row.power, path.t, row.t])
		_ok(_close(path.x, float(row.x), 0.001), "arc x p=%s (%.3f vs %s)" % [row.power, path.x, row.x])
		_ok(_close(path.z, float(row.z), 0.001), "arc z p=%s (%.3f vs %s)" % [row.power, path.z, row.z])


func _test_speed_curve() -> void:
	var previous: float = -1.0
	for i in range(21):
		var speed: float = AimMath.aim_speed(float(i) / 20.0)
		_ok(speed > previous, "speed curve rises at %d%%" % (i * 5))
		previous = speed
	_ok(_close(AimMath.aim_speed(0.0), float(OuchConfig.LAUNCH.min_speed)), "tap speed is the minimum")
	_ok(_close(AimMath.aim_speed(1.0), float(OuchConfig.LAUNCH.max_speed)), "full pull is the maximum")


## Build the body, throw it hard, and step real physics: the joint chain has to
## survive the flight without folding through itself or exploding apart.
func _test_ragdoll_flight() -> void:
	var ground := StaticBody3D.new()
	var gshape := CollisionShape3D.new()
	var gbox := BoxShape3D.new()
	gbox.size = Vector3(400, 1, 400)
	gshape.shape = gbox
	ground.add_child(gshape)
	ground.position = Vector3(0, -0.5, 0)
	add_child(ground)

	var ragdoll := Ragdoll.new()
	add_child(ragdoll)
	ragdoll.build(Vector3(0, 2.0, 0), true)

	_ok(ragdoll.parts.size() == 11, "ragdoll has 11 parts (got %d)" % ragdoll.parts.size())
	_ok(ragdoll.joint_count() == 10, "ragdoll has 10 joints (got %d)" % ragdoll.joint_count())
	_ok(ragdoll.speed() == 0.0, "loaded body is still")

	var start: Vector3 = ragdoll.pelvis_position()
	ragdoll.launch(Vector3(24.0, 9.0, 0.0))
	_ok(ragdoll.speed() > 15.0, "launched body is moving (%.1f m/s)" % ragdoll.speed())

	for i in range(150):
		await get_tree().physics_frame

	var travelled: float = ragdoll.pelvis_position().x - start.x
	_ok(travelled > 10.0, "body flies downrange (%.1f m)" % travelled)

	# the chain must still be one body: no part flung away from the pelvis
	var spread: float = 0.0
	var pelvis: Vector3 = ragdoll.pelvis_position()
	for part in ragdoll.parts.values():
		spread = maxf(spread, (part as RigidBody3D).global_position.distance_to(pelvis))
	_ok(spread < 1.6, "joints hold the body together (max spread %.2f m)" % spread)

	_ok(ragdoll.lowest_point() > -3.0, "nothing fell through the floor (%.2f)" % ragdoll.lowest_point())

	ragdoll.steer(Vector3(0, 0, 6), 0.5)
	_ok(ragdoll.velocity().z > 0.5, "steering shows up in the velocity")

	ragdoll.reset_to(Vector3(0, 2.0, 0), PI / 2.0)
	_ok(ragdoll.speed() == 0.0, "reset freezes the body again")
	ragdoll.queue_free()
	ground.queue_free()


func _test_launcher() -> void:
	var launcher := Launcher.new()
	add_child(launcher)
	_ok(launcher.deck != null, "launcher has a deck")
	_ok(launcher.arms.size() == 2, "launcher has two arms")
	launcher.set_load(1.0)
	var pulled: float = launcher.deck.position.x
	launcher.set_load(0.0)
	var rest: float = launcher.deck.position.x
	_ok(pulled < rest, "a full pull drags the deck back (%.2f < %.2f)" % [pulled, rest])
	_ok(absf(rest - float(OuchConfig.LAUNCHER.sled_x)) < 0.001, "deck rests at its authored position")
	_ok(launcher.deck_top().y > 0.5, "deck top is above the ground (%.2f m)" % launcher.deck_top().y)
	launcher.set_load(-0.2)
	_ok(launcher.get_load() < 0.0, "the release stroke is negative load")
	launcher.queue_free()


## The foundation itself: folders, renderer, layer masks and reusable scenes.
func _test_project_structure() -> void:
	var folders := [
		"scenes", "scenes/player", "scenes/npc", "scenes/props",
		"scripts", "scripts/core", "scripts/player", "scripts/npc", "scripts/world",
		"scripts/camera", "scripts/fx", "models", "materials", "textures",
		"animations", "audio", "ui", "levels", "tests",
	]
	for folder in folders:
		_ok(DirAccess.dir_exists_absolute("res://" + String(folder)), "folder res://%s exists" % folder)

	var method: String = str(ProjectSettings.get_setting("rendering/renderer/rendering_method"))
	_ok(method == "mobile", "rendering method is mobile for iOS (got %s)" % method)
	_ok(int(ProjectSettings.get_setting("physics/common/physics_ticks_per_second")) == 120, "physics runs at 120 Hz")

	# layer masks: the player must not collide with itself, props must hit the world
	_ok((OuchPhysics.MASK_PLAYER & OuchPhysics.PLAYER) == 0, "player mask excludes the player layer")
	_ok((OuchPhysics.MASK_NPC & OuchPhysics.NPC) == 0, "npc mask excludes the npc layer")
	_ok((OuchPhysics.MASK_PROP & OuchPhysics.WORLD) != 0, "props collide with the world")
	_ok((OuchPhysics.MASK_PLAYER & OuchPhysics.PROP) != 0, "the player collides with props")
	_ok((OuchPhysics.MASK_PLAYER & OuchPhysics.NPC) != 0, "the player collides with npcs")
	_ok(OuchPhysics.MASK_DEBRIS == (OuchPhysics.WORLD | OuchPhysics.PROP), "debris only hits world and props")
	var powers := [OuchPhysics.WORLD, OuchPhysics.PLAYER, OuchPhysics.NPC, OuchPhysics.PROP, OuchPhysics.DEBRIS, OuchPhysics.TRIGGER]
	for flag in powers:
		_ok(flag > 0 and (flag & (flag - 1)) == 0, "layer flag %d is a single bit" % flag)


func _test_input_map() -> void:
	for action in ["pull", "retry", "pause", "steer_left", "steer_right", "steer_up", "steer_down"]:
		_ok(InputMap.has_action(action), "input action '%s' exists" % action)
		_ok(InputMap.action_get_events(action).size() > 0, "input action '%s' has bindings" % action)
	_ok(InputMap.action_get_events("pull").size() >= 3, "pull is bound to mouse, keyboard and gamepad")


func _test_scenes() -> void:
	var paths := [
		"res://scenes/main.tscn",
		"res://scenes/player/player_character.tscn",
		"res://scenes/npc/npc_character.tscn",
		"res://scenes/props/environment_prop.tscn",
		"res://levels/street_level.tscn",
		"res://ui/hud.tscn",
	]
	for path in paths:
		var packed: PackedScene = load(path)
		_ok(packed != null, "scene loads: %s" % path)
		if packed == null:
			continue
		var node: Node = packed.instantiate()
		add_child(node)
		_ok(node.is_inside_tree(), "scene instantiates: %s" % path)
		if node is PlayerCharacter:
			_ok((node as PlayerCharacter).ragdoll.parts.size() == 11, "player scene builds an 11-part body")
		if node is NpcCharacter:
			_ok((node as NpcCharacter).ragdoll.parts.size() == 11, "npc scene builds an 11-part body")
		if node is EnvironmentProp:
			_ok((node as EnvironmentProp).collision_layer == OuchPhysics.PROP, "prop scene sits on the prop layer")
		node.queue_free()

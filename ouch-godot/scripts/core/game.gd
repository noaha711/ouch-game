## The main game scene: it owns the level, the player, the camera, the aim preview
## and the HUD, and runs the loop between them.
##
## Everything it uses is a reusable scene or a class from scripts/, so a second
## level is a new scene in levels/ and nothing here has to change.
extends Node3D

const LEVEL_SCENE := preload("res://levels/street_level.tscn")
const PLAYER_SCENE := preload("res://scenes/player/player_character.tscn")
const HUD_SCENE := preload("res://ui/hud.tscn")

enum State { AIM, FLIGHT, RESTED }

var state: State = State.AIM

var level: StreetLevel
var launcher: Launcher
var player: PlayerCharacter
var cam: CameraRig
var hud: HudLayer
var arc: ArcPreview

var _dragging := false
var _drag_start := Vector2.ZERO
var _drag_now := Vector2.ZERO
var _steer_start := Vector2.ZERO
var _steering := false

var _aim: Dictionary = {}
var _rest_time := 0.0
var _snap := 0.0
var _launch_x := 0.0
var _landed_reported := false


func _ready() -> void:
	level = LEVEL_SCENE.instantiate()
	level.name = "Level"
	add_child(level)
	launcher = level.launcher

	player = PLAYER_SCENE.instantiate()
	player.name = "Player"
	add_child(player)
	player.spawn_at(level.spawn_pelvis())

	cam = CameraRig.new()
	cam.name = "CameraRig"
	add_child(cam)

	arc = ArcPreview.new()
	arc.name = "ArcPreview"
	add_child(arc)

	hud = HUD_SCENE.instantiate()
	hud.name = "HUD"
	add_child(hud)

	_aim = AimMath.aim_from_drag(0.0, 0.0, _reach())
	_update_loaded_view(0.0)


func _reach() -> float:
	var vp: Vector2 = get_viewport().get_visible_rect().size
	var cfg: Dictionary = OuchConfig.LAUNCH
	return clampf(
		minf(vp.x, vp.y) * float(cfg.drag_fraction),
		float(cfg.drag_min_px),
		float(cfg.drag_max_px)
	)


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed:
			_begin_press(event.position)
		else:
			_end_press(event.position)
	elif event is InputEventScreenDrag:
		_drag_now = event.position
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_begin_press(event.position)
		else:
			_end_press(event.position)
	elif event is InputEventMouseMotion:
		if _dragging or _steering:
			_drag_now = event.position
	elif event.is_action_pressed("retry"):
		_reset()
	elif event.is_action_pressed("pause"):
		get_tree().quit()


func _begin_press(pos: Vector2) -> void:
	if state == State.RESTED:
		_reset()
		return
	_drag_start = pos
	_drag_now = pos
	_steer_start = pos
	_dragging = state == State.AIM
	_steering = state == State.FLIGHT


func _end_press(pos: Vector2) -> void:
	_drag_now = pos
	_steering = false
	var was_dragging: bool = _dragging
	_dragging = false
	if not was_dragging or state != State.AIM:
		return

	var offset: Vector2 = _drag_now - _drag_start
	if offset.length() >= float(OuchConfig.LAUNCH.min_drag_px):
		_fire(offset)
	else:
		_aim = AimMath.aim_from_drag(0.0, 0.0, _reach())
		_update_loaded_view(0.0)


func _fire(offset: Vector2) -> void:
	var aim: Dictionary = AimMath.aim_from_drag(offset.x, offset.y, _reach())
	if not aim.aimed:
		return
	var speed: float = AimMath.aim_speed(aim.power)
	var dir: Vector3 = AimMath.aim_direction(aim.yaw, aim.pitch)
	player.launch(dir * speed)
	_launch_x = player.pelvis_position().x
	state = State.FLIGHT
	_rest_time = 0.0
	_landed_reported = false
	_snap = float(OuchConfig.CAMERA.sling_snap_time)
	arc.hide_path()
	cam.kick(clampf(aim.power, 0.25, 1.0))


func _reset() -> void:
	player.spawn_at(level.spawn_pelvis())
	launcher.set_load(0.0)
	state = State.AIM
	_rest_time = 0.0
	_snap = 0.0
	_landed_reported = false
	_aim = AimMath.aim_from_drag(0.0, 0.0, _reach())
	_update_loaded_view(0.0)


## Keep the flyer pinned to the deck, the cords on his hands and the ladder bright
## while he is still loaded.
func _update_loaded_view(power: float) -> void:
	var yaw: float = _aim.get("yaw", 0.0)
	launcher.set_load(power, -yaw)
	player.spawn_at(level.spawn_pelvis())
	launcher.set_cords(player.hand("armLL"), player.hand("armLR"))


func _process(delta: float) -> void:
	match state:
		State.AIM:
			var offset: Vector2 = (_drag_now - _drag_start) if _dragging else Vector2.ZERO
			_aim = AimMath.aim_from_drag(offset.x, offset.y, _reach())
			_update_loaded_view(_aim.power)
			var path: Dictionary = AimMath.flight_path(
				launcher.deck_top() + Vector3(0.0, 0.7, 0.0),
				_aim.power, _aim.yaw, _aim.pitch
			)
			arc.show_path(path, _aim.power)
			hud.set_aim(_aim.power, AimMath.aim_speed(_aim.power), _aim.aimed)
			cam.aim_view(launcher.deck_top(), _aim.yaw, _aim.pitch, _aim.power, delta)
		State.FLIGHT:
			if _snap > 0.0:
				_snap = maxf(0.0, _snap - delta)
				launcher.set_load(-0.21 * (_snap / maxf(0.001, float(OuchConfig.CAMERA.sling_snap_time))))
			launcher.set_cords(player.hand("armLL"), player.hand("armLR"))
			cam.chase_view(player.centre(), player.velocity(), delta)
			hud.set_flight(player.speed(), player.centre().y)
			arc.hide_path()
		State.RESTED:
			launcher.set_cords(player.hand("armLL"), player.hand("armLR"))
			cam.rest_view(player.centre(), delta)
			if not _landed_reported:
				_landed_reported = true
				hud.set_landed(player.pelvis_position().x - _launch_x)


func _physics_process(delta: float) -> void:
	if state != State.FLIGHT:
		return

	if _steering:
		var offset: Vector2 = _drag_now - _steer_start
		var full: float = float(OuchConfig.AIR.full_deflect_px)
		var steer := Vector2(
			clampf(offset.x / full, -1.0, 1.0),
			clampf(offset.y / full, -1.0, 1.0)
		)
		var flat: Vector3 = player.velocity()
		flat.y = 0.0
		var forward: Vector3 = flat.normalized() if flat.length() > 0.5 else Vector3.RIGHT
		var side := Vector3(-forward.z, 0.0, forward.x)
		var accel: Vector3 = side * steer.x * float(OuchConfig.AIR.steer_accel)
		accel += Vector3.UP * (-steer.y) * float(OuchConfig.AIR.lift_accel)
		player.steer(accel, delta)
	else:
		# keyboard / gamepad air control, same numbers as the touch drag
		var tidy := Input.get_vector("steer_left", "steer_right", "steer_up", "steer_down")
		if tidy.length() > 0.05:
			var flat_v: Vector3 = player.velocity()
			flat_v.y = 0.0
			var fwd: Vector3 = flat_v.normalized() if flat_v.length() > 0.5 else Vector3.RIGHT
			var side_v := Vector3(-fwd.z, 0.0, fwd.x)
			var accel_v: Vector3 = side_v * tidy.x * float(OuchConfig.AIR.steer_accel)
			accel_v += Vector3.UP * (-tidy.y) * float(OuchConfig.AIR.lift_accel)
			player.steer(accel_v, delta)

	# touched down and slowed up: let the tumble finish before calling it
	if player.lowest_point() < 1.55 and player.speed() < 9.0:
		_rest_time += delta
	else:
		_rest_time = 0.0
	if _rest_time > 0.7:
		state = State.RESTED
		_rest_time = 0.0

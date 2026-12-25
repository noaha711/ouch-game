## The camera: an over-the-shoulder aim view at the sling, a chase view with the
## body, and a pulled-back aftermath view once it stops. All the distances come
## from OuchConfig.CAMERA, so the framing matches the web build.
class_name CameraRig
extends Node3D

enum Mode { AIM, CHASE, REST }

var mode: Mode = Mode.AIM
var camera: Camera3D

var _focus := Vector3.ZERO
var _rest_speed := 0.0
var _kick := 0.0
var _kick_time := 0.0


func _ready() -> void:
	camera = Camera3D.new()
	camera.fov = float(OuchConfig.CAMERA.fov_landscape)
	camera.near = 0.08
	camera.far = 600.0
	camera.current = true
	add_child(camera)


## Aim framing: sits well back so the rig frames the shot instead of filling it.
func aim_view(sling: Vector3, yaw: float, pitch: float, power: float, delta: float) -> void:
	mode = Mode.AIM
	var cfg: Dictionary = OuchConfig.CAMERA
	var base_yaw: float = yaw * float(cfg.aim_yaw_bias)
	var forward := Vector3(cos(base_yaw), 0.0, sin(base_yaw))
	var side := Vector3(-forward.z, 0.0, forward.x)

	var dist: float = float(cfg.aim_distance) + power * float(cfg.aim_pull_back)
	var height: float = float(cfg.aim_height) + (pitch - float(OuchConfig.LAUNCH.pitch_base)) * float(cfg.pitch_lift)
	var focus: Vector3 = sling + Vector3(0, 0.9 + (pitch - float(OuchConfig.LAUNCH.pitch_base)) * float(cfg.pitch_aim), 0)
	var want_pos: Vector3 = focus - forward * dist + side * float(cfg.aim_side) + Vector3(0, height, 0)
	var want_focus: Vector3 = focus + forward * float(cfg.aim_look_ahead) + Vector3(0, 1.1, 0)

	_focus = want_focus
	_ease_to(want_pos, want_focus, float(cfg.snap_lerp), delta)
	_apply_fov(float(cfg.fov_landscape), delta)


## Chase framing: opens up with speed so a hard launch stays in frame.
func chase_view(centre: Vector3, velocity: Vector3, delta: float) -> void:
	mode = Mode.CHASE
	var cfg: Dictionary = OuchConfig.CAMERA
	var speed: float = velocity.length()
	var dir: Vector3 = velocity.normalized() if speed > 0.5 else Vector3.RIGHT
	var flat := Vector3(dir.x, 0.0, dir.z)
	if flat.length() < 0.01:
		flat = Vector3.RIGHT
	flat = flat.normalized()

	var fast: float = maxf(0.0, speed - float(cfg.fast_speed)) * 0.1
	var dist: float = float(cfg.chase_distance) + speed * float(cfg.fast_dist) * 0.1 + fast * 4.0
	var height: float = float(cfg.chase_height) + speed * float(cfg.fast_height) * 0.1 + fast * 3.0
	var want_pos: Vector3 = centre - flat * dist + Vector3(0, height, 0)
	var want_focus: Vector3 = centre + flat * (float(cfg.chase_look_ahead) + speed * 0.02)

	var lerp_rate: float = float(cfg.launch_lerp) if _kick_time > 0.0 else float(cfg.follow_lerp)
	if speed > float(cfg.fast_speed):
		lerp_rate += float(cfg.fast_lerp) * clampf((speed - float(cfg.fast_speed)) / 20.0, 0.0, 1.0)
	_kick_time = maxf(0.0, _kick_time - delta)

	_focus = want_focus
	_ease_to(want_pos, want_focus, lerp_rate, delta)
	var target_fov: float = float(cfg.fov_landscape) + clampf((speed - float(cfg.fast_speed)) / 25.0, 0.0, 1.0) * float(cfg.fast_fov) + _kick
	_apply_fov(target_fov, delta)


## Aftermath: pull back and let the aftermath read.
func rest_view(centre: Vector3, delta: float) -> void:
	mode = Mode.REST
	var cfg: Dictionary = OuchConfig.CAMERA
	var angle: float = fmod(Time.get_ticks_msec() / 1000.0 * 0.08, TAU)
	var offset := Vector3(cos(angle), 0.0, sin(angle)) * float(cfg.rest_distance) + Vector3(0, float(cfg.rest_height), 0)
	_ease_to(centre + offset, centre + Vector3(0, 0.6, 0), 1.4, delta)
	_apply_fov(float(cfg.fov_landscape) - 2.0, delta)


## The little field-of-view punch as the sling lets go.
func kick(strength: float = 1.0) -> void:
	_kick = float(OuchConfig.CAMERA.launch_kick_fov) * strength
	_kick_time = float(OuchConfig.CAMERA.launch_kick_time)
	get_tree().create_timer(float(OuchConfig.CAMERA.launch_kick_time)).timeout.connect(func(): _kick = 0.0)


func _ease_to(want_pos: Vector3, want_focus: Vector3, rate: float, delta: float) -> void:
	var t: float = clampf(rate * delta, 0.0, 1.0)
	camera.global_position = camera.global_position.lerp(want_pos, t)
	if camera.global_position.distance_to(want_focus) < 0.05:
		return
	var current := Transform3D(Basis.IDENTITY, camera.global_position).looking_at(_focus, Vector3.UP)
	var wanted := Transform3D(Basis.IDENTITY, camera.global_position).looking_at(want_focus, Vector3.UP)
	var blend: Basis = current.basis.slerp(wanted.basis, t)
	# translate() x shears, because basis and origin are independent
	camera.global_transform = Transform3D(blend, camera.global_position)


func _apply_fov(target: float, delta: float) -> void:
	camera.fov = lerpf(camera.fov, target, clampf(4.0 * delta, 0.0, 1.0))

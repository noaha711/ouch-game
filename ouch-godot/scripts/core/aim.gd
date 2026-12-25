## Slingshot aiming maths, kept free of the scene tree so it can be tested on its
## own under --headless (tests/run_tests.gd runs the same cases the web build
## produces, so the feel is provably identical).
##
## Drag in, power + yaw + pitch out, or a predicted flight path. The finger is
## the pouch, so the body flies opposite the drag: pull down and left to fire up
## and right. Length of the drag is power, its direction is aim.
class_name AimMath
extends RefCounted


## One axis of the pull, as -1..1. The dead band is what makes a straight shot
## easy to hold on a phone: a thumb that wanders a few pixels sideways still
## fires down the middle, and past the band the deflection ramps from zero.
static func pull_axis(unit: float, dead: float) -> float:
	var a: float = absf(clampf(unit, -1.0, 1.0))
	var d: float = clampf(dead, 0.0, 0.9)
	if a <= d:
		return 0.0
	return signf(unit) * ((a - d) / (1.0 - d))


## Turn a thumb drag (screen pixels, down-positive) into a shot.
static func aim_from_drag(dx: float, dy: float, reach: float) -> Dictionary:
	var cfg: Dictionary = OuchConfig.LAUNCH
	var length: float = sqrt(dx * dx + dy * dy)
	# 1.0 is the 100% mark; pulling further still pays up to the over-pull ceiling
	var raw: float = clampf(length / maxf(1.0, reach), 0.0, float(cfg.over_reach))
	var power: float = raw if is_equal_approx(float(cfg.power_ease), 1.0) else pow(raw, cfg.power_ease)
	if length < 0.001:
		return {"power": power, "yaw": 0.0, "pitch": float(cfg.pitch_base), "length": length, "aimed": false}

	var ux: float = dx / length
	var uy: float = dy / length
	var yaw: float = -pull_axis(ux, cfg.yaw_deadzone) * float(cfg.yaw_range)
	var pitch: float = clampf(
		float(cfg.pitch_base) + pull_axis(uy, cfg.pitch_deadzone) * float(cfg.pitch_spread),
		float(cfg.pitch_min),
		float(cfg.pitch_max)
	)
	return {"power": power, "yaw": yaw, "pitch": pitch, "length": length, "aimed": true}


## Release speed for a given power. The tap is a hop, the 100% mark puts you at
## the far end of the block, and the over-pull band past it keeps paying out more.
static func aim_speed(power: float) -> float:
	var cfg: Dictionary = OuchConfig.LAUNCH
	var p: float = clampf(power, 0.0, float(cfg.over_reach))
	if p <= 1.0:
		return float(cfg.min_speed) + (float(cfg.max_speed) - float(cfg.min_speed)) * p
	var span: float = maxf(0.000001, float(cfg.over_reach) - 1.0)
	var extra: float = pow(clampf((p - 1.0) / span, 0.0, 1.0), 0.8)
	return float(cfg.max_speed) + (float(cfg.over_speed) - float(cfg.max_speed)) * extra


static func aim_direction(yaw: float, pitch: float) -> Vector3:
	var cp: float = cos(pitch)
	return Vector3(cp * cos(yaw), sin(pitch), cp * sin(yaw))


## Where the loaded pouch sits: it swings back with the pull and rises with the aim.
static func pouch_origin(power: float, yaw: float, pitch: float) -> Vector3:
	var cfg: Dictionary = OuchConfig.LAUNCH
	var origin: Vector3 = cfg.origin
	var pull: float = power * float(cfg.pouch_pull)
	var lean: float = pitch - float(cfg.pitch_base)
	return Vector3(
		origin.x - cos(yaw) * pull,
		origin.y + lean * 1.5,
		origin.z - sin(yaw) * pull
	)


## The flight path the body will take, following the same gravity and linear
## damping the physics step uses, sampled until it reaches deck height.
##
## Returns the landing point and time plus a polyline for the chevron ladder.
static func flight_path(origin: Vector3, power: float, yaw: float, pitch: float, samples: int = 48) -> Dictionary:
	var cfg: Dictionary = OuchConfig.LAUNCH
	var g: float = float(OuchConfig.PHYSICS.gravity)
	var k: float = float(OuchConfig.RAGDOLL.linear_damping)
	var speed: float = aim_speed(power)
	var dir: Vector3 = aim_direction(yaw, pitch)
	var vx: float = dir.x * speed
	var vy: float = dir.y * speed
	var vz: float = dir.z * speed
	var damped: bool = k > 0.0001
	var term: float = g / k if damped else 0.0

	var at := func(t: float) -> Vector3:
		if not damped:
			return Vector3(origin.x + vx * t, origin.y + vy * t + 0.5 * g * t * t, origin.z + vz * t)
		var drift: float = (1.0 - exp(-k * t)) / k
		return Vector3(
			origin.x + vx * drift,
			origin.y + term * t + (vy - term) * drift,
			origin.z + vz * drift
		)

	var step: float = 1.0 / 120.0
	var floor_y: float = float(cfg.arc_ground_y)
	var max_t: float = float(cfg.arc_max_time)
	var t: float = 0.0
	var y: float = origin.y
	while t < max_t:
		var next_t: float = minf(t + step, max_t)
		var ny: float = at.call(next_t).y
		if ny <= floor_y:
			var span_y: float = y - ny
			t += (next_t - t) * (clampf((y - floor_y) / span_y, 0.0, 1.0) if span_y > 0.000001 else 1.0)
			break
		t = next_t
		y = ny

	var points := PackedVector3Array()
	var count: int = maxi(2, samples)
	for i in range(count):
		points.append(at.call(t * float(i) / float(count - 1)))
	var end: Vector3 = at.call(t)
	return {"t": t, "x": end.x, "z": end.z, "end": end, "points": points}

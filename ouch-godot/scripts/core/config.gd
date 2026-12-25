## Every tuning number for the Godot port lives here.
##
## Ported one-for-one from the original game's config.js so the feel carries over:
## same gravity, same launch speeds, same drag dead bands, same camera distances.
## Nothing gameplay-related is hard-coded in the scripts that use this.
class_name OuchConfig
extends RefCounted

const PHYSICS := {
	"gravity": -8.0,          # a touch under real gravity: longer hang, heavier read
	"timestep": 1.0 / 120.0,  # 120 Hz keeps joints + stacking calm
	"solver_iterations": 12,
}

const RAGDOLL := {
	"density": 460.0,         # ~47 kg: shoves props aside instead of pinging off them
	"linear_damping": 0.1,
	"angular_damping": 0.42,
	"friction": 0.3,
	"restitution": 0.16,
	"max_linear_speed": 55.0,
	"max_angular_speed": 19.0,
	"limit_scale": 1.0,
	"launch_jitter": 1.6,
	"fold_spin": 5.2,
	"flail_base": 0.5,
	"flail_speed": 0.055,
	"flail_max": 1.45,
}

const LAUNCH := {
	"origin": Vector3(-10.5, 2.6, 0.0),
	"min_speed": 4.4,
	"max_speed": 30.0,
	"over_reach": 1.0,
	"over_speed": 30.0,
	"drag_fraction": 0.4,     # full power is this share of the screen's short edge
	"drag_min_px": 110.0,
	"drag_max_px": 200.0,
	"min_drag_px": 30.0,
	"yaw_deadzone": 0.15,
	"pitch_deadzone": 0.12,
	"power_ease": 1.0,
	"pouch_pull": 1.05,
	"yaw_range": 0.8,         # +/- 46 degrees sideways
	"pitch_base": 0.5,        # level pull: ~29 degrees
	"pitch_spread": 0.55,
	"pitch_min": -0.3,
	"pitch_max": 1.0,
	"chevrons": 30,
	"chevron_gap": 0.8,
	"chevron_gap_far": 1.9,
	"arc_max_time": 9.0,
	"arc_ground_y": 0.88,
}

const AIR := {
	"steer_accel": 6.5,
	"lift_accel": 4.4,
	"full_deflect_px": 90.0,
	"min_y": 0.6,
	"max_speed": 46.0,
}

const CAMERA := {
	"fov_landscape": 55.0,
	"fov_portrait": 70.0,
	"aim_distance": 8.6,
	"aim_height": 2.7,
	"aim_look_ahead": 4.8,
	"chase_distance": 5.4,
	"chase_height": 2.4,
	"rest_distance": 8.0,
	"rest_height": 3.5,
	"chase_look_ahead": 1.6,
	"follow_lerp": 2.0,
	"snap_lerp": 6.5,
	"launch_lerp": 4.6,
	"launch_lerp_time": 0.32,
	"fast_speed": 22.0,
	"fast_dist": 0.6,
	"fast_height": 0.4,
	"fast_ahead": 0.65,
	"fast_lerp": 5.5,
	"fast_fov": 5.0,
	"pitch_lift": 2.6,
	"pitch_aim": 1.1,
	"launch_kick_fov": 5.0,
	"launch_kick_time": 0.4,
	"aim_pull_back": 1.5,
	"launch_catchup": 7.0,
	"sling_snap_time": 0.19,
	"min_height": 1.7,
	"aim_yaw_bias": 0.55,
	"aim_side": 1.25,
}

## The slingshot rig, in its own local space (the model is human scale and then
## trimmed by RIG_SCALE, exactly like the original).
const RIG_SCALE := 0.55

const LAUNCHER := {
	"x": -10.1,
	"deck_y": 1.77,
	"sled_x": -0.4,
	"travel": 1.05,
	"plank": {"x": -0.72, "lean": 0.14, "height": 1.0, "width": 1.28, "thick": 0.24},
	"arm_pivot": Vector3(-0.72, 2.18, 0.86),
	"arm_tip": Vector3(0.42, 1.92, 1.06),
	"harness": Vector3(-0.2, 0.82, 0.66),
}

## The 11-body ragdoll, local standing pose relative to the pelvis centre.
const PART_DEFS := [
	{"name": "pelvis", "at": Vector3(0.0, 0.0, 0.0), "half": Vector3(0.17, 0.12, 0.11)},
	{"name": "torso", "at": Vector3(0.0, 0.3, 0.0), "half": Vector3(0.19, 0.18, 0.12)},
	{"name": "head", "at": Vector3(0.0, 0.61, 0.0), "half": Vector3(0.115, 0.115, 0.115)},
	{"name": "armUL", "at": Vector3(0.25, 0.28, 0.0), "half": Vector3(0.055, 0.15, 0.055)},
	{"name": "armLL", "at": Vector3(0.25, -0.01, 0.0), "half": Vector3(0.05, 0.14, 0.05)},
	{"name": "armUR", "at": Vector3(-0.25, 0.28, 0.0), "half": Vector3(0.055, 0.15, 0.055)},
	{"name": "armLR", "at": Vector3(-0.25, -0.01, 0.0), "half": Vector3(0.05, 0.14, 0.05)},
	{"name": "thighL", "at": Vector3(0.11, -0.29, 0.0), "half": Vector3(0.075, 0.19, 0.075)},
	{"name": "shinL", "at": Vector3(0.11, -0.67, 0.0), "half": Vector3(0.065, 0.19, 0.065)},
	{"name": "thighR", "at": Vector3(-0.11, -0.29, 0.0), "half": Vector3(0.075, 0.19, 0.075)},
	{"name": "shinR", "at": Vector3(-0.11, -0.67, 0.0), "half": Vector3(0.065, 0.19, 0.065)},
]

## Cone-limited joints, as authored. Radians, per local axis.
const JOINT_DEFS := [
	{"a": "pelvis", "b": "torso", "anchor_a": Vector3(0, 0.12, 0), "anchor_b": Vector3(0, -0.18, 0),
		"limits": {"x": Vector2(-0.55, 0.55), "y": Vector2(-0.7, 0.7), "z": Vector2(-0.78, 0.78)}},
	{"a": "torso", "b": "head", "anchor_a": Vector3(0, 0.18, 0), "anchor_b": Vector3(0, -0.13, 0),
		"limits": {"x": Vector2(-0.75, 0.75), "y": Vector2(-1.05, 1.05), "z": Vector2(-1.15, 1.15)}},
	{"a": "torso", "b": "armUL", "anchor_a": Vector3(0.19, 0.13, 0), "anchor_b": Vector3(-0.06, 0.15, 0),
		"limits": {"x": Vector2(-1.15, 1.15), "y": Vector2(-1.3, 1.3), "z": Vector2(-2.3, 2.3)}},
	{"a": "armUL", "b": "armLL", "anchor_a": Vector3(0, -0.15, 0), "anchor_b": Vector3(0, 0.14, 0),
		"limits": {"x": Vector2(-0.22, 0.22), "y": Vector2(-0.22, 0.22), "z": Vector2(-2.45, 2.45)}},
	{"a": "torso", "b": "armUR", "anchor_a": Vector3(-0.19, 0.13, 0), "anchor_b": Vector3(0.06, 0.15, 0),
		"limits": {"x": Vector2(-1.15, 1.15), "y": Vector2(-1.3, 1.3), "z": Vector2(-2.3, 2.3)}},
	{"a": "armUR", "b": "armLR", "anchor_a": Vector3(0, -0.15, 0), "anchor_b": Vector3(0, 0.14, 0),
		"limits": {"x": Vector2(-0.22, 0.22), "y": Vector2(-0.22, 0.22), "z": Vector2(-2.45, 2.45)}},
	{"a": "pelvis", "b": "thighL", "anchor_a": Vector3(0.11, -0.1, 0), "anchor_b": Vector3(0, 0.19, 0),
		"limits": {"x": Vector2(-0.85, 0.85), "y": Vector2(-0.7, 0.7), "z": Vector2(-1.85, 1.85)}},
	{"a": "thighL", "b": "shinL", "anchor_a": Vector3(0, -0.19, 0), "anchor_b": Vector3(0, 0.19, 0),
		"limits": {"x": Vector2(-0.16, 0.16), "y": Vector2(-0.16, 0.16), "z": Vector2(-2.35, 2.35)}},
	{"a": "pelvis", "b": "thighR", "anchor_a": Vector3(-0.11, -0.1, 0), "anchor_b": Vector3(0, 0.19, 0),
		"limits": {"x": Vector2(-0.85, 0.85), "y": Vector2(-0.7, 0.7), "z": Vector2(-1.85, 1.85)}},
	{"a": "thighR", "b": "shinR", "anchor_a": Vector3(0, -0.19, 0), "anchor_b": Vector3(0, 0.19, 0),
		"limits": {"x": Vector2(-0.16, 0.16), "y": Vector2(-0.16, 0.16), "z": Vector2(-2.35, 2.35)}},
]

## Body colours for the procedural character (no textures, like the original).
const SKIN := Color(0.94, 0.74, 0.58)
const SHIRT := Color(0.24, 0.53, 0.86)
const PANTS := Color(0.19, 0.24, 0.36)
const SHOE := Color(0.11, 0.11, 0.13)

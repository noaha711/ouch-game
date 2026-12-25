## The 11-body ragdoll: boxes in a joint chain, built at runtime.
##
## Godot-native where it is better: the bodies are RigidBody3D nodes and the
## joints are Generic6DOFJoint3D, so the engine's solver does the work and the
## nodes can be inspected and tweaked in the editor later. The part sizes, joint
## anchors and cone limits come straight from the original so the body folds and
## tumbles in the same way.
class_name Ragdoll
extends Node3D

var parts: Dictionary = {}
var _joints: Array[Generic6DOFJoint3D] = []
var _materials: Dictionary = {}
var _spawn_pelvis := Vector3.ZERO


func _ready() -> void:
	pass


## Build the body so its pelvis sits at `pelvis_at`. Parts start frozen: the
## slingshot holds him until release, exactly as the web build does.
##
## `layer`, `mask` and `palette` are what make this reusable: the player builds it
## on the player layer, an NPC on the NPC layer with different colours.
func build(
	pelvis_at: Vector3,
	start_frozen: bool = true,
	layer: int = OuchPhysics.PLAYER,
	mask: int = OuchPhysics.MASK_PLAYER,
	palette: Dictionary = {}
) -> void:
	_spawn_pelvis = pelvis_at
	_make_materials(palette)

	for def in OuchConfig.PART_DEFS:
		var half: Vector3 = def.half
		var body := RigidBody3D.new()
		body.name = String(def.name) + "Body"
		body.position = pelvis_at + def.at
		body.mass = maxf(0.6, float(OuchConfig.RAGDOLL.density) * 8.0 * half.x * half.y * half.z)
		body.linear_damp = float(OuchConfig.RAGDOLL.linear_damping)
		body.angular_damp = float(OuchConfig.RAGDOLL.angular_damping)
		body.continuous_cd = false   # CCD fights the joints at 120 Hz
		body.collision_layer = layer
		body.collision_mask = mask
		body.freeze_mode = RigidBody3D.FREEZE_MODE_STATIC
		body.freeze = start_frozen
		body.can_sleep = false

		var mat := PhysicsMaterial.new()
		mat.friction = float(OuchConfig.RAGDOLL.friction)
		mat.bounce = float(OuchConfig.RAGDOLL.restitution)
		body.physics_material_override = mat

		var shape := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = half * 2.0
		shape.shape = box
		body.add_child(shape)
		body.add_child(_make_visual(String(def.name), half))

		add_child(body)
		parts[def.name] = body

	for def in OuchConfig.JOINT_DEFS:
		_add_joint(def)

	set_physics_process(false)


func _make_materials(palette: Dictionary = {}) -> void:
	if not _materials.is_empty():
		return
	_materials = {
		"skin": _mat(palette.get("skin", OuchConfig.SKIN), 0.55),
		"shirt": _mat(palette.get("shirt", OuchConfig.SHIRT), 0.7),
		"pants": _mat(palette.get("pants", OuchConfig.PANTS), 0.8),
		"shoe": _mat(palette.get("shoe", OuchConfig.SHOE), 0.5),
	}


func _mat(colour: Color, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = colour
	m.roughness = roughness
	return m


func _make_visual(part_name: String, half: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = half * 2.0
	mi.mesh = mesh
	var key := "shirt"
	if part_name == "head" or part_name.begins_with("arm"):
		key = "skin"
	elif part_name.begins_with("thigh") or part_name.begins_with("shin") or part_name == "pelvis":
		key = "pants"
	elif part_name == "torso":
		key = "shirt"
	mi.material_override = _materials[key]
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	return mi


func _add_joint(def: Dictionary) -> void:
	var a: RigidBody3D = parts[def.a]
	var b: RigidBody3D = parts[def.b]

	var joint := Generic6DOFJoint3D.new()
	joint.name = "J_" + String(def.b)
	add_child(joint)
	joint.global_position = a.global_position + def.anchor_a
	joint.node_a = joint.get_path_to(a)
	joint.node_b = joint.get_path_to(b)

	# every linear axis locked: this is a cone/hinge rig, not a slider
	joint.set_flag_x(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_flag_y(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_flag_z(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_param_x(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_x(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)
	joint.set_param_y(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_y(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)
	joint.set_param_z(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_z(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)

	var scale: float = float(OuchConfig.RAGDOLL.limit_scale)
	var lx: Vector2 = def.limits.x
	var ly: Vector2 = def.limits.y
	var lz: Vector2 = def.limits.z
	_set_angular_axis(joint, "x", lx * scale)
	_set_angular_axis(joint, "y", ly * scale)
	_set_angular_axis(joint, "z", lz * scale)
	_joints.append(joint)


func _set_angular_axis(joint: Generic6DOFJoint3D, axis: String, limits: Vector2) -> void:
	if axis == "x":
		joint.set_flag_x(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
		joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, rad_to_deg(limits.x))
		joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, rad_to_deg(limits.y))
		joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_LIMIT_SOFTNESS, 0.9)
		joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_DAMPING, 0.4)
		joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_RESTITUTION, 0.0)
	elif axis == "y":
		joint.set_flag_y(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
		joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, rad_to_deg(limits.x))
		joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, rad_to_deg(limits.y))
		joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_LIMIT_SOFTNESS, 0.9)
		joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_DAMPING, 0.4)
		joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_RESTITUTION, 0.0)
	else:
		joint.set_flag_z(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
		joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, rad_to_deg(limits.x))
		joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, rad_to_deg(limits.y))
		joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_LIMIT_SOFTNESS, 0.9)
		joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_DAMPING, 0.4)
		joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_RESTITUTION, 0.0)


func freeze_all(on: bool) -> void:
	for body in parts.values():
		var rb: RigidBody3D = body
		rb.freeze = on
		if on:
			rb.linear_velocity = Vector3.ZERO
			rb.angular_velocity = Vector3.ZERO


## Throw the whole body: same velocity on every part so the joints are not
## fighting each other on frame one. A little jitter keeps the flight alive.
func launch(velocity: Vector3) -> void:
	var jitter: float = float(OuchConfig.RAGDOLL.launch_jitter)
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	for body in parts.values():
		var rb: RigidBody3D = body
		rb.freeze = false
		rb.linear_velocity = velocity + Vector3(
			rng.randf_range(-jitter, jitter),
			rng.randf_range(-jitter, jitter) * 0.4,
			rng.randf_range(-jitter, jitter)
		)
		rb.angular_velocity = Vector3(
			rng.randf_range(-2.0, 2.0),
			rng.randf_range(-2.0, 2.0),
			rng.randf_range(-2.0, 2.0)
		)


func speed() -> float:
	var fastest := 0.0
	for body in parts.values():
		var v: Vector3 = (body as RigidBody3D).linear_velocity
		fastest = maxf(fastest, v.length())
	return fastest


## Mean velocity: what the chase camera should follow, not the fastest limb.
func velocity() -> Vector3:
	if parts.is_empty():
		return Vector3.ZERO
	var sum := Vector3.ZERO
	for body in parts.values():
		sum += (body as RigidBody3D).linear_velocity
	return sum / float(parts.size())


## Air control: lean the flight path by nudging every part the same way, so the
## body steers as one piece instead of folding around the joints.
func steer(acceleration: Vector3, delta: float) -> void:
	for body in parts.values():
		var rb: RigidBody3D = body
		if rb.freeze:
			continue
		var v: Vector3 = rb.linear_velocity + acceleration * delta
		if v.length() > float(OuchConfig.RAGDOLL.max_linear_speed):
			v = v.normalized() * float(OuchConfig.RAGDOLL.max_linear_speed)
		rb.linear_velocity = v


func centre() -> Vector3:
	if parts.is_empty():
		return global_position
	var sum := Vector3.ZERO
	for body in parts.values():
		sum += (body as RigidBody3D).global_position
	return sum / float(parts.size())


func lowest_point() -> float:
	var lowest := INF
	for body in parts.values():
		lowest = minf(lowest, (body as RigidBody3D).global_position.y)
	return lowest


func pelvis_position() -> Vector3:
	return (parts["pelvis"] as RigidBody3D).global_position


## Slide the frozen body back onto the slingshot deck between shots.
func reset_to(pelvis_at: Vector3, yaw: float = 0.0) -> void:
	freeze_all(true)
	var basis := Basis(Vector3.UP, yaw)
	for def in OuchConfig.PART_DEFS:
		var rb: RigidBody3D = parts[def.name]
		rb.global_transform = Transform3D(basis, pelvis_at + basis * def.at)


func joint_count() -> int:
	return _joints.size()

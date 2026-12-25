## The slingshot rig, built from primitives at runtime.
##
## The original builds it out of ~300 merged boxes; this keeps the same silhouette
## and the same mechanism with a fraction of the parts:
##
##   base    I-beam skids, cross members, painted chassis, winch, hazard bumper
##   rails   two rail beds carrying the sliding deck
##   plank   the timber board he leans on, on a hinge, with the waist bar and straps
##   masts   two A-frames holding the arm axle
##   arms    two beams that are dragged back against the cords and whip on release
##
## One number drives the whole thing: set_load(1) is a full pull, set_load(<0) is
## the release stroke where the deck runs forward and the arms throw over.
class_name Launcher
extends Node3D

const RIG := OuchConfig.LAUNCHER

var deck: Node3D
var plank: Node3D
var arms: Array[Node3D] = []
var beacon: MeshInstance3D

var _cords: Array[MeshInstance3D] = []
var _beacon_mat: StandardMaterial3D
var _mats: Dictionary = {}
var _tip_local := Vector3(1.05, -0.3, 0.0)
var _load := 0.0


func _ready() -> void:
	build()


func build() -> void:
	if not _mats.is_empty():
		return
	_make_materials()

	position = Vector3(float(RIG.x), 0.0, 0.0)
	scale = Vector3.ONE * OuchConfig.RIG_SCALE

	var frame := Node3D.new()
	frame.name = "Frame"
	add_child(frame)

	# --- skids -----------------------------------------------------------------
	for s in [-1.0, 1.0]:
		var z: float = s * 1.3
		_box(frame, Vector3(3.5, 0.07, 0.46), Vector3(-0.12, 0.035, z), "dark")
		_box(frame, Vector3(3.5, 0.22, 0.12), Vector3(-0.12, 0.18, z), "dark")
		_box(frame, Vector3(3.5, 0.07, 0.46), Vector3(-0.12, 0.325, z), "dark")
		_box(frame, Vector3(0.44, 0.26, 0.44), Vector3(1.66, 0.15, z), "steel", Vector3(0, 0, -0.42))
		_box(frame, Vector3(0.5, 0.05, 0.56), Vector3(0.25, 0.012, z), "rubber")

	for x in [-1.65, -0.35, 0.95]:
		_box(frame, Vector3(0.24, 0.22, 2.82), Vector3(x, 0.42, 0.0), "steel")

	# --- chassis and rails -----------------------------------------------------
	_box(frame, Vector3(2.8, 0.64, 2.06), Vector3(-0.28, 0.9, 0.0), "body")
	_box(frame, Vector3(2.84, 0.1, 2.1), Vector3(-0.28, 1.2, 0.0), "steel")
	_box(frame, Vector3(2.84, 0.1, 2.1), Vector3(-0.28, 0.6, 0.0), "dark")
	_box(frame, Vector3(1.0, 0.34, 0.05), Vector3(-0.6, 0.9, 1.05), "paint")
	for i in range(9):
		_box(frame, Vector3(0.26, 0.14, 0.03), Vector3(-1.5 + i * 0.3, 0.74, 1.04),
			"dark" if i % 2 else "hazard", Vector3(0, 0, 0.62))

	for s in [-1.0, 1.0]:
		var z: float = s * 0.8
		_box(frame, Vector3(3.42, 0.14, 0.34), Vector3(-0.3, 1.34, z), "steel")
		_box(frame, Vector3(3.42, 0.08, 0.16), Vector3(-0.3, 1.44, z), "chrome")
		_box(frame, Vector3(0.16, 0.26, 0.42), Vector3(1.62, 1.46, z), "dark")
		_box(frame, Vector3(0.16, 0.26, 0.42), Vector3(-1.92, 1.46, z), "dark")

	# --- winch and hazard bumper ----------------------------------------------
	_box(frame, Vector3(0.5, 0.34, 0.9), Vector3(-1.9, 1.3, 0.0), "dark")
	_cyl(frame, 0.26, 0.7, Vector3(-1.9, 1.42, 0.0), "steel", Vector3(PI / 2.0, 0, 0))
	_cyl(frame, 0.1, 0.8, Vector3(-1.9, 1.42, 0.0), "chrome", Vector3(PI / 2.0, 0, 0))
	_box(frame, Vector3(0.2, 0.5, 2.9), Vector3(1.42, 0.72, 0.0), "hazard")

	# --- masts and axle --------------------------------------------------------
	var pivot: Vector3 = RIG.arm_pivot
	for s in [-1.0, 1.0]:
		_beam(frame, Vector3(-0.52, 1.22, s * 1.02), Vector3(pivot.x, pivot.y, s * pivot.z), 0.2, 0.2, "steel")
		_beam(frame, Vector3(0.42, 1.22, s * 1.02), Vector3(pivot.x, pivot.y, s * pivot.z), 0.18, 0.18, "steel")
		_box(frame, Vector3(0.4, 0.36, 0.3), Vector3(pivot.x, pivot.y, s * pivot.z), "dark")
	_cyl(frame, 0.075, 2.3, Vector3(pivot.x, pivot.y, 0.0), "chrome", Vector3(PI / 2.0, 0, 0))

	# --- the sliding deck ------------------------------------------------------
	deck = Node3D.new()
	deck.name = "Deck"
	deck.position = Vector3(float(RIG.sled_x), float(RIG.deck_y), 0.0)
	add_child(deck)

	_box(deck, Vector3(1.8, 0.14, 1.62), Vector3(0, -0.07, 0), "steel")
	_box(deck, Vector3(1.84, 0.06, 0.1), Vector3(0, 0.01, 0.8), "dark")
	_box(deck, Vector3(1.84, 0.06, 0.1), Vector3(0, 0.01, -0.8), "dark")
	_box(deck, Vector3(0.16, 0.2, 1.1), Vector3(0.72, 0.09, 0), "dark")
	for i in range(4):
		_box(deck, Vector3(1.5, 0.02, 0.1), Vector3(0.1, 0.005, -0.5 + i * 0.28), "light")
	for sx in [-1.0, 1.0]:
		_box(deck, Vector3(1.9, 0.16, 0.12), Vector3(0, -0.18, sx * 0.84 * 0 + sx * 0.84), "chrome")

	# --- the plank -------------------------------------------------------------
	plank = Node3D.new()
	plank.name = "Plank"
	var p: Dictionary = RIG.plank
	plank.position = Vector3(float(p.x) - float(RIG.sled_x), 0.0, 0.0)
	plank.rotation.z = float(p.lean)
	deck.add_child(plank)

	var staves: int = 4
	var width: float = float(p.width)
	var sw: float = (width - 3.0 * 0.022) / float(staves)
	for i in range(staves):
		var z: float = -width * 0.5 + sw * 0.5 + float(i) * (sw + 0.022)
		var h: float = float(p.height) - (0.05 if i % 2 else 0.0)
		_box(plank, Vector3(float(p.thick), h, sw), Vector3(0.0, 0.06 + h * 0.5, z),
			"wood_dark" if i % 3 == 1 else "wood")
	_box(plank, Vector3(float(p.thick) + 0.06, 0.09, width + 0.1), Vector3(0, float(p.height) + 0.02, 0), "steel")
	_box(plank, Vector3(float(p.thick) + 0.06, 0.08, width + 0.1), Vector3(0, 0.1, 0), "steel")
	_cyl(plank, 0.095, width + 0.18, Vector3(0, 0.12, 0), "dark", Vector3(PI / 2.0, 0, 0))
	# the pad he is pinned against
	_box(plank, Vector3(0.05, 0.7, 1.04), Vector3(float(p.thick) * 0.5 + 0.02, 0.56, 0), "canvas")

	# waist bar and eyebolts
	var hx: float = float(RIG.harness.x) - (float(p.x) - float(RIG.sled_x))
	var hy: float = float(RIG.harness.y)
	var hz: float = float(RIG.harness.z)
	_box(plank, Vector3(0.2, 0.16, 1.34), Vector3(hx, hy, 0), "leather")
	_box(plank, Vector3(0.24, 0.05, 1.36), Vector3(hx, hy + 0.09, 0), "steel")
	for s in [-1.0, 1.0]:
		_cyl(plank, 0.045, 0.18, Vector3(hx, hy, s * (hz + 0.06)), "chrome", Vector3(0, 0, PI / 2.0))
		_box(plank, Vector3(0.06, 0.72, 0.09), Vector3(hx + 0.03, hy + 0.36, s * 0.34), "leather",
			Vector3(0, 0, s * 0.1))
		_box(plank, Vector3(0.05, 0.34, 0.1), Vector3(hx + 0.04, hy - 0.24, s * 0.42), "leather",
			Vector3(0, 0, s * 0.1))

	# sign above the board
	for s in [-1.0, 1.0]:
		_beam(plank, Vector3(0, float(p.height) + 0.04, s * 0.52), Vector3(0, 2.44, s * 0.52), 0.11, 0.11, "steel")
	_box(plank, Vector3(0.15, 0.13, 1.2), Vector3(0, 2.44, 0), "dark")
	_box(plank, Vector3(0.06, 0.5, 1.02), Vector3(-0.05, 2.16, 0), "steel")
	_box(plank, Vector3(0.03, 0.42, 0.94), Vector3(-0.085, 2.16, 0), "paint")

	# beacon: heats up with the pull
	_beacon_mat = StandardMaterial3D.new()
	_beacon_mat.albedo_color = Color(0.55, 0.13, 0.09)
	_beacon_mat.emission_enabled = true
	_beacon_mat.emission = Color(0.16, 0.02, 0.02)
	beacon = MeshInstance3D.new()
	var bmesh := CylinderMesh.new()
	bmesh.top_radius = 0.11
	bmesh.bottom_radius = 0.13
	bmesh.height = 0.22
	beacon.mesh = bmesh
	beacon.position = Vector3(0, 2.7, 0)
	beacon.material_override = _beacon_mat
	plank.add_child(beacon)
	_box(plank, Vector3(0.28, 0.05, 0.28), Vector3(0, 2.81, 0), "dark")

	# --- arms ------------------------------------------------------------------
	_tip_local = Vector3(float(RIG.arm_tip.x) - pivot.x, 2.35, 0.0)
	for s in [-1.0, 1.0]:
		var arm := Node3D.new()
		arm.name = "Arm" + ("L" if s > 0 else "R")
		arm.position = Vector3(pivot.x, pivot.y, s * pivot.z)
		add_child(arm)
		arms.append(arm)
		var tip := Vector3(_tip_local.x, _tip_local.y, s * 1.0)
		# tapered laminated beam: three segments so it reads as timber, not a pole
		var mid_a := tip * 0.35 + Vector3(0, 0.28, 0)
		var mid_b := tip * 0.72 + Vector3(0, 0.22, 0)
		_beam(arm, Vector3.ZERO, mid_a, 0.3, 0.28, "wood")
		_beam(arm, mid_a, mid_b, 0.26, 0.24, "wood_dark")
		_beam(arm, mid_b, tip, 0.22, 0.2, "wood")
		_beam(arm, mid_a, mid_b, 0.29, 0.27, "steel")
		_cyl(arm, 0.19, 0.4, Vector3.ZERO, "steel", Vector3(PI / 2.0, 0, 0))
		_box(arm, Vector3(0.3, 0.26, 0.24), tip, "steel")
		_cyl(arm, 0.14, 0.1, tip + Vector3(0.03, 0.06, 0), "steel", Vector3(PI / 2.0, 0, 0))

	# --- the cords -------------------------------------------------------------
	for i in range(2):
		var cord := MeshInstance3D.new()
		var cmesh := CylinderMesh.new()
		cmesh.top_radius = 0.028
		cmesh.bottom_radius = 0.028
		cmesh.height = 1.0
		cord.mesh = cmesh
		cord.material_override = _mats["rubber"]
		add_child(cord)
		_cords.append(cord)

	set_load(0.0)


func _make_materials() -> void:
	_mats = {
		"steel": _mat(Color(0.36, 0.39, 0.42), 0.45, 0.6),
		"dark": _mat(Color(0.2, 0.22, 0.24), 0.6, 0.4),
		"light": _mat(Color(0.57, 0.6, 0.63), 0.5, 0.5),
		"chrome": _mat(Color(0.73, 0.76, 0.78), 0.25, 0.95),
		"body": _mat(Color(0.69, 0.4, 0.11), 0.6, 0.2),
		"paint": _mat(Color(0.73, 0.21, 0.16), 0.55, 0.1),
		"hazard": _mat(Color(0.85, 0.65, 0.12), 0.55, 0.1),
		"rubber": _mat(Color(0.14, 0.11, 0.09), 0.9, 0.0),
		"leather": _mat(Color(0.27, 0.15, 0.1), 0.75, 0.0),
		"wood": _mat(Color(0.48, 0.29, 0.16), 0.85, 0.0),
		"wood_dark": _mat(Color(0.29, 0.17, 0.09), 0.9, 0.0),
		"canvas": _mat(Color(0.73, 0.64, 0.48), 0.95, 0.0),
	}


func _mat(colour: Color, roughness: float, metallic: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = colour
	m.roughness = roughness
	m.metallic = metallic
	return m


func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: String, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = _mats[mat]
	mi.position = pos
	mi.rotation = rot
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)
	return mi


func _cyl(parent: Node3D, radius: float, height: float, pos: Vector3, mat: String, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 12
	mi.mesh = mesh
	mi.material_override = _mats[mat]
	mi.position = pos
	mi.rotation = rot
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)
	return mi


## A square-section beam from a to b: how every piece of timber here is built.
func _beam(parent: Node3D, a: Vector3, b: Vector3, w: float, d: float, mat: String) -> void:
	var dir: Vector3 = b - a
	var length: float = dir.length()
	if length < 0.0001:
		return
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(w, length, d)
	mi.mesh = mesh
	mi.material_override = _mats[mat]
	mi.transform = Transform3D(_basis_to(dir.normalized()), (a + b) * 0.5)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)


func _basis_to(dir: Vector3) -> Basis:
	var up := Vector3.UP
	if absf(dir.dot(up)) > 0.9999:
		return Basis(Vector3.RIGHT, 0.0 if dir.y > 0.0 else PI)
	return Basis(Quaternion(up, dir))


## Drive the whole rig from one number: 1 is a full pull, < 0 is the snap.
func set_load(value: float, swing: float = 0.0) -> void:
	_load = clampf(value, -0.21, 1.06)
	var v: float = _load
	if deck:
		deck.position = Vector3(
			float(RIG.sled_x) - v * float(RIG.travel),
			float(RIG.deck_y),
			-sin(swing) * maxf(0.0, v) * float(RIG.travel)
		)
	for arm in arms:
		arm.rotation.z = v * 0.17 - maxf(0.0, -v) * 1.75
	if plank:
		plank.rotation.z = float(RIG.plank.lean) + v * 0.05
	if _beacon_mat:
		var heat: float = maxf(0.0, v)
		_beacon_mat.emission = Color(0.16 + heat * 0.9, 0.02 + heat * 0.22, 0.02)


func get_load() -> float:
	return _load


## Where the flyer's feet stand, in world space.
func deck_top() -> Vector3:
	if deck:
		return deck.to_global(Vector3(0, 0.02, 0))
	return global_position


## World-space cord ends, one per arm tip.
func tip_point(i: int) -> Vector3:
	var arm: Node3D = arms[i]
	return arm.to_global(Vector3(_tip_local.x, _tip_local.y, -1.0 if i == 0 else 1.0))


## Stretch the elastic between an arm tip and the flyer's hands.
func set_cords(left_hand: Vector3, right_hand: Vector3) -> void:
	if _cords.size() < 2:
		return
	_span_cord(_cords[0], tip_point(0), left_hand)
	_span_cord(_cords[1], tip_point(1), right_hand)


func _span_cord(cord: MeshInstance3D, a_world: Vector3, b_world: Vector3) -> void:
	var a: Vector3 = to_local(a_world)
	var b: Vector3 = to_local(b_world)
	var dir: Vector3 = b - a
	var length: float = maxf(0.02, dir.length())
	cord.transform = Transform3D(_basis_to(dir.normalized()), (a + b) * 0.5)
	cord.scale = Vector3(1, length, 1)

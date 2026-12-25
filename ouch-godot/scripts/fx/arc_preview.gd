## The aim ladder: chevrons along the predicted flight path, plus a ring where
## the body is going to land. It reads the same analytic arc the release uses, so
## what you see is exactly the shot you get.
class_name ArcPreview
extends Node3D

const MAX_MARKS := 30

var _multi: MultiMeshInstance3D
var _ring: MeshInstance3D
var _mat: StandardMaterial3D
var _ring_mat: StandardMaterial3D


func _ready() -> void:
	_mat = StandardMaterial3D.new()
	_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_mat.albedo_color = Color(1.0, 0.85, 0.3, 0.9)
	_mat.emission_enabled = true
	_mat.emission = Color(1.0, 0.7, 0.2)
	_mat.emission_energy_multiplier = 1.2

	var mark := BoxMesh.new()
	mark.size = Vector3(0.34, 0.05, 0.16)

	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mark
	mm.instance_count = MAX_MARKS
	mm.visible_instance_count = 0

	_multi = MultiMeshInstance3D.new()
	_multi.multimesh = mm
	_multi.material_override = _mat
	_multi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_multi)

	_ring_mat = StandardMaterial3D.new()
	_ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_ring_mat.albedo_color = Color(1.0, 0.8, 0.25, 0.75)
	_ring_mat.emission_enabled = true
	_ring_mat.emission = Color(1.0, 0.65, 0.15)

	_ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.75
	torus.outer_radius = 0.95
	torus.rings = 24
	torus.ring_segments = 8
	_ring.mesh = torus
	_ring.material_override = _ring_mat
	_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_ring)


func show_path(path: Dictionary, power: float) -> void:
	var points: PackedVector3Array = path.points
	var count: int = mini(MAX_MARKS, points.size())
	var mm: MultiMesh = _multi.multimesh
	mm.visible_instance_count = count
	for i in range(count):
		var t: float = float(i) / float(maxi(1, count - 1))
		var p: Vector3 = points[mini(i, points.size() - 1)]
		var ahead: Vector3 = points[mini(i + 1, points.size() - 1)]
		var dir: Vector3 = (ahead - p)
		var basis := Basis.IDENTITY
		if dir.length() > 0.001:
			var nd: Vector3 = dir.normalized()
			basis = Basis(Quaternion(Vector3.FORWARD, nd)) if absf(nd.dot(Vector3.FORWARD)) < 0.9999 else Basis(Vector3.UP, PI)
		# the ladder opens out downrange so a long shot still reads
		var scale: float = 0.7 + t * 1.4
		mm.set_instance_transform(i, Transform3D(basis.scaled(Vector3(scale, 1, scale)), p))
	_mat.albedo_color = Color(0.55 + power * 0.45, 0.95 - power * 0.45, 0.25, 0.9)

	var end: Vector3 = path.end
	_ring.visible = true
	_ring.position = Vector3(end.x, 0.06, end.z)
	_ring.scale = Vector3.ONE * (0.8 + power * 0.6)


func hide_path() -> void:
	if _multi and _multi.multimesh:
		_multi.multimesh.visible_instance_count = 0
	if _ring:
		_ring.visible = false

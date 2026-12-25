## The street level: ground, kerbs, buildings, loose props and the slingshot.
##
## A level is a scene. This script builds its contents at runtime (all procedural,
## no imported models), and exposes the two things the game needs from a level:
## the slingshot to stand at, and the place a character spawns.
class_name StreetLevel
extends Node3D

const STREET_HALF_WIDTH := 9.0
const WORLD_LENGTH := 220.0
const PROP_SCENE := preload("res://scenes/props/environment_prop.tscn")

var launcher: Launcher


func _ready() -> void:
	if launcher == null:
		build()


func build() -> void:
	_environment()
	_lights()
	_ground()
	_buildings()
	_props()
	_sling()


## Where the flyer's pelvis sits when he is loaded on the sling.
func spawn_pelvis() -> Vector3:
	if launcher == null:
		return Vector3(0, 2, 0)
	return launcher.deck_top() + Vector3(0.0, 0.9, 0.0)


func _environment() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.25, 0.48, 0.78)
	sky_mat.sky_horizon_color = Color(0.72, 0.82, 0.9)
	sky_mat.ground_bottom_color = Color(0.22, 0.24, 0.2)
	sky_mat.ground_horizon_color = Color(0.6, 0.66, 0.66)
	sky_mat.sun_angle_max = 18.0

	var sky := Sky.new()
	sky.sky_material = sky_mat

	# Mobile renderer: sky, glow and fog are supported; SSAO/SSIL/SDFGI are not,
	# so the look leans on the sky, the key light and the glow instead.
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 1.0
	env.ambient_light_energy = 1.15
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.05
	env.glow_enabled = true
	env.glow_intensity = 0.4
	env.glow_bloom = 0.1
	env.fog_enabled = true
	env.fog_light_color = Color(0.7, 0.78, 0.86)
	env.fog_density = 0.0045
	env.fog_aerial_perspective = 0.5

	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)


func _lights() -> void:
	var sun := DirectionalLight3D.new()
	sun.light_color = Color(1.0, 0.95, 0.85)
	sun.light_energy = 1.55
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 120.0
	sun.rotation_degrees = Vector3(-42.0, 38.0, 0.0)
	add_child(sun)


func _ground() -> void:
	var asphalt := _mat(Color(0.26, 0.26, 0.28), 0.95, 0.0)
	var kerb := _mat(Color(0.62, 0.62, 0.6), 0.85, 0.0)
	var paint := _mat(Color(0.9, 0.9, 0.86), 0.7, 0.0)

	var floor_body := StaticBody3D.new()
	floor_body.name = "Ground"
	floor_body.collision_layer = OuchPhysics.WORLD
	floor_body.collision_mask = OuchPhysics.MASK_WORLD
	var shape := CollisionShape3D.new()
	shape.shape = OuchPhysics.box_shape(Vector3(WORLD_LENGTH, 1.0, 120.0))
	floor_body.position = Vector3(WORLD_LENGTH * 0.5 - 30.0, -0.5, 0.0)
	floor_body.add_child(shape)
	add_child(floor_body)

	_mesh_box(Vector3(WORLD_LENGTH, 0.2, 120.0), Vector3(WORLD_LENGTH * 0.5 - 30.0, -0.1, 0.0), asphalt)

	for s in [-1.0, 1.0]:
		_mesh_box(Vector3(WORLD_LENGTH, 0.34, 1.2), Vector3(WORLD_LENGTH * 0.5 - 30.0, 0.17, s * (STREET_HALF_WIDTH + 0.6)), kerb)
		_mesh_box(Vector3(WORLD_LENGTH, 0.16, 8.0), Vector3(WORLD_LENGTH * 0.5 - 30.0, 0.08, s * (STREET_HALF_WIDTH + 5.2)), kerb)

	var x: float = -12.0
	while x < 150.0:
		_mesh_box(Vector3(3.0, 0.02, 0.22), Vector3(x, 0.02, 0.0), paint)
		x += 6.0


func _buildings() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261203
	var palette := [
		Color(0.72, 0.55, 0.42), Color(0.62, 0.64, 0.66), Color(0.5, 0.52, 0.56),
		Color(0.76, 0.66, 0.52), Color(0.44, 0.5, 0.56), Color(0.68, 0.48, 0.4),
	]
	var window := StandardMaterial3D.new()
	window.albedo_color = Color(0.14, 0.2, 0.26)
	window.emission_enabled = true
	window.emission = Color(0.28, 0.38, 0.46)
	window.emission_energy_multiplier = 0.55
	window.roughness = 0.15
	window.metallic = 0.4

	var buildings := Node3D.new()
	buildings.name = "Buildings"
	add_child(buildings)

	var x: float = 8.0
	while x < 170.0:
		for s in [-1.0, 1.0]:
			var depth: float = rng.randf_range(9.0, 16.0)
			var width: float = rng.randf_range(10.0, 20.0)
			var height: float = rng.randf_range(9.0, 34.0)
			var z: float = s * (STREET_HALF_WIDTH + 6.0 + depth * 0.5 + rng.randf_range(0.0, 4.0))
			var centre := Vector3(x + width * 0.5, height * 0.5, z)
			var mat := _mat(palette[rng.randi_range(0, palette.size() - 1)], 0.85, 0.0)
			_mesh_box(Vector3(width, height, depth), centre, mat, buildings)

			var rows: int = int(height / 3.4)
			for row in range(rows):
				var y: float = 1.9 + float(row) * 3.4
				if y > height - 1.0:
					break
				var face_z: float = z - s * (depth * 0.5 + 0.06)
				_mesh_box(Vector3(width * 0.82, 1.3, 0.06), Vector3(centre.x, y, face_z), window, buildings)
		x += rng.randf_range(19.0, 26.0)


## Loose street furniture, spawned from the reusable prop scene.
func _props() -> void:
	var props := Node3D.new()
	props.name = "Props"
	add_child(props)

	var crates := [
		Vector3(1.5, 0.45, 1.2), Vector3(4.0, 0.45, -2.4), Vector3(6.5, 0.45, 3.0),
		Vector3(9.0, 0.45, -5.0), Vector3(12.0, 0.45, 2.0), Vector3(15.0, 0.45, -1.0),
		Vector3(18.0, 0.45, 5.2), Vector3(22.0, 0.45, -3.8),
	]
	for pos in crates:
		var crate: EnvironmentProp = PROP_SCENE.instantiate()
		crate.kind = "crate"
		crate.size = Vector3(0.8, 0.8, 0.8)
		crate.prop_mass = 14.0
		crate.tint = Color(0.55, 0.36, 0.2)
		crate.position = pos
		props.add_child(crate)

	var cones := [
		Vector3(3.0, 0.35, 6.0), Vector3(7.5, 0.35, -6.6), Vector3(13.5, 0.35, 6.4),
		Vector3(20.0, 0.35, -6.2),
	]
	for pos in cones:
		var cone: EnvironmentProp = PROP_SCENE.instantiate()
		cone.kind = "cone"
		cone.size = Vector3(0.6, 0.7, 0.6)
		cone.prop_mass = 4.0
		cone.tint = Color(0.86, 0.32, 0.1)
		cone.position = pos
		props.add_child(cone)

	var barrels := [
		Vector3(-1.0, 0.5, -5.5), Vector3(10.5, 0.5, 6.8),
	]
	for pos in barrels:
		var barrel: EnvironmentProp = PROP_SCENE.instantiate()
		barrel.kind = "barrel"
		barrel.size = Vector3(0.7, 1.0, 0.7)
		barrel.prop_mass = 22.0
		barrel.tint = Color(0.3, 0.42, 0.36)
		barrel.position = pos
		props.add_child(barrel)


func _sling() -> void:
	launcher = Launcher.new()
	launcher.name = "Launcher"
	add_child(launcher)


func _mat(colour: Color, roughness: float, metallic: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = colour
	m.roughness = roughness
	m.metallic = metallic
	return m


func _mesh_box(size: Vector3, pos: Vector3, mat: StandardMaterial3D, parent: Node3D = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)
	return mi

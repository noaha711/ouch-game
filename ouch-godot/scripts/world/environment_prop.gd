## A reusable piece of street furniture: crate, cone or barrel.
##
## One scene covers all of them. Set `kind`, `size`, `mass` and `tint` in the
## inspector (or in code) and the shape, collider and look are built to match, on
## the prop layer with the prop mask, so props never fall through the world and
## never fight each other's joints.
class_name EnvironmentProp
extends RigidBody3D

@export_enum("crate", "cone", "barrel") var kind: String = "crate"
@export var size: Vector3 = Vector3(0.8, 0.8, 0.8)
@export var prop_mass: float = 14.0
@export var tint: Color = Color(0.55, 0.36, 0.2)
@export var roughness: float = 0.9

var _mesh: MeshInstance3D


func _ready() -> void:
	build()


func build() -> void:
	collision_layer = OuchPhysics.PROP
	collision_mask = OuchPhysics.MASK_PROP
	physics_material_override = OuchPhysics.material(0.8, 0.1)
	add_to_group(OuchPhysics.GROUP_PROP)
	if prop_mass > 0.0:
		mass = prop_mass
	can_sleep = true

	var shape := CollisionShape3D.new()
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	material.roughness = roughness

	_mesh = MeshInstance3D.new()
	_mesh.material_override = material
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON

	match kind:
		"cone":
			var cyl := OuchPhysics.cylinder_shape(size.x * 0.5, size.y)
			shape.shape = cyl
			var cone_mesh := CylinderMesh.new()
			cone_mesh.top_radius = size.x * 0.08
			cone_mesh.bottom_radius = size.x * 0.5
			cone_mesh.height = size.y
			_mesh.mesh = cone_mesh
		"barrel":
			shape.shape = OuchPhysics.cylinder_shape(size.x * 0.5, size.y)
			var barrel_mesh := CylinderMesh.new()
			barrel_mesh.top_radius = size.x * 0.5
			barrel_mesh.bottom_radius = size.x * 0.5
			barrel_mesh.height = size.y
			barrel_mesh.radial_segments = 16
			_mesh.mesh = barrel_mesh
		_:
			shape.shape = OuchPhysics.box_shape(size)
			var box_mesh := BoxMesh.new()
			box_mesh.size = size
			_mesh.mesh = box_mesh

	add_child(shape)
	add_child(_mesh)


## Knock the prop sideways without letting the solver hand it a silly velocity.
func shove(impulse: Vector3) -> void:
	apply_central_impulse(impulse)
	linear_velocity = OuchPhysics.safe_velocity(linear_velocity, 40.0)

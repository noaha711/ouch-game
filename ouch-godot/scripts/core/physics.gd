## Shared physics architecture: who collides with whom, and the helpers that make
## every body in the game the same way.
##
## Godot allows 32 collision layers. Six are used, and only six should ever be:
##
##   layer 1  world     ground, kerbs, buildings, the slingshot itself
##   layer 2  player    the flyer's ragdoll parts
##   layer 3  npc       crowd ragdoll parts
##   layer 4  prop      crates, cones, barrels, benches, cars
##   layer 5  debris    small bits thrown off by impacts (never hits other debris)
##   layer 6  trigger   checkpoints, goal zones, camera hints (no solid response)
##
## The masks below are the only correct pairings. Anything that needs a body should
## build it through this class, so a new object cannot silently get the wrong mask.
class_name OuchPhysics
extends RefCounted

const WORLD := 1 << 0
const PLAYER := 1 << 1
const NPC := 1 << 2
const PROP := 1 << 3
const DEBRIS := 1 << 4
const TRIGGER := 1 << 5

const MASK_WORLD := PLAYER | NPC | PROP | DEBRIS
const MASK_PLAYER := WORLD | NPC | PROP | DEBRIS
const MASK_NPC := WORLD | PLAYER | PROP | DEBRIS
const MASK_PROP := WORLD | PLAYER | NPC | PROP | DEBRIS
const MASK_DEBRIS := WORLD | PROP
const MASK_TRIGGER := PLAYER | NPC

## Groups, so anything can find "every prop" without a tree walk.
const GROUP_PLAYER := &"player"
const GROUP_NPC := &"npc"
const GROUP_PROP := &"prop"
const GROUP_DEBRIS := &"debris"


## Bodies get a low friction and a little bounce so hits read as impacts rather
## than thuds.
##
## Note for anyone porting numbers: Rapier let the original force "lowest friction
## wins" on contact. Godot 4 has no combine mode on PhysicsMaterial — it averages
## the two bodies' friction, and `rough` switches that to the higher value — so the
## ground and props are authored near the body's own friction to keep the glide.
static func material(friction: float = 0.3, bounce: float = 0.16) -> PhysicsMaterial:
	var mat := PhysicsMaterial.new()
	mat.friction = friction
	mat.rough = false
	mat.bounce = bounce
	return mat


static func box_shape(size: Vector3) -> BoxShape3D:
	var shape := BoxShape3D.new()
	shape.size = size
	return shape


static func cylinder_shape(radius: float, height: float) -> CylinderShape3D:
	var shape := CylinderShape3D.new()
	shape.radius = radius
	shape.height = height
	return shape


## Clamp a velocity so a bad contact can never fling a body across the map.
static func safe_velocity(v: Vector3, limit: float) -> Vector3:
	if v.length() > limit:
		return v.normalized() * limit
	return v

extends RigidBody3D
## Rolls where the person steers, seen from behind, and is back at the start after a fall.

const PUSH := 14.0
const JUMP := 5.5
## Where the camera is from the marble.
const SEEN_FROM := Vector3(0, 6.5, 7.5)

var start := Vector3.ZERO


func _ready() -> void:
	start = position
	$Camera.position = start + SEEN_FROM
	$Camera.look_at(start)


func _physics_process(_delta: float) -> void:
	var way := Input.get_vector("left", "right", "up", "down")
	apply_central_force(Vector3(way.x, 0, way.y) * PUSH)
	if Input.is_action_just_pressed("jump") and is_on_ground():
		apply_central_impulse(Vector3.UP * JUMP)
		$Jump.play()
	if position.y < -12:
		position = start
		linear_velocity = Vector3.ZERO
		angular_velocity = Vector3.ZERO


func _process(delta: float) -> void:
	# The camera comes after the marble, and doesn't follow it down.
	var to := Vector3(position.x, maxf(position.y, -1), position.z) + SEEN_FROM
	$Camera.position = $Camera.position.lerp(to, 1 - exp(-6 * delta))


func is_on_ground() -> bool:
	var ray := PhysicsRayQueryParameters3D.create(position, position + Vector3.DOWN * 0.65)
	ray.exclude = [get_rid()]
	return not get_world_3d().direct_space_state.intersect_ray(ray).is_empty()

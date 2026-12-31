extends CharacterBody2D
## Runs and jumps, and is back at the start after a fall.

const SPEED := 330.0
const HURRY := 2600.0
const JUMP := 640.0
const GRAVITY := 1500.0
## A jump counts this many seconds after the edge of a roof, and as long before the ground.
const LATE := 0.12

var start := Vector2.ZERO
var since_ground := 1.0
var since_jump := 1.0
var looks := 1.0
var walked := 0.0


func _ready() -> void:
	start = position


func _physics_process(delta: float) -> void:
	since_ground = 0.0 if is_on_floor() else since_ground + delta
	since_jump = 0.0 if Input.is_action_just_pressed("jump") else since_jump + delta
	velocity.x = move_toward(velocity.x, Input.get_axis("left", "right") * SPEED, HURRY * delta)
	velocity.y += GRAVITY * delta
	if since_jump < LATE and since_ground < LATE:
		velocity.y = -JUMP
		since_jump = LATE
		since_ground = LATE
		$Jump.play()
	if Input.is_action_just_released("jump") and velocity.y < 0:
		velocity.y *= 0.5
	move_and_slide()
	if position.y > 800:
		position = start
		velocity = Vector2.ZERO
	if absf(velocity.x) > 10:
		looks = signf(velocity.x)
		walked += absf(velocity.x) * delta
	queue_redraw()


func _draw() -> void:
	var step := sin(walked / 14) * 8 if is_on_floor() else 8.0
	draw_set_transform(Vector2.ZERO, 0, Vector2(looks, 1))
	draw_line(Vector2(-3, -16), Vector2(-3 - step, 0), Color("#0e1430"), 6)
	draw_line(Vector2(3, -16), Vector2(3 + step, 0), Color("#0e1430"), 6)
	draw_colored_polygon([Vector2(-7, -44), Vector2(7, -44), Vector2(14, -12), Vector2(-14, -12)], Color("#c9584c"))
	draw_circle(Vector2(0, -52), 10, Color("#f4d3b0"))
	draw_rect(Rect2(-12, -62, 24, 5), Color("#2c3d57"))
	draw_rect(Rect2(-8, -72, 16, 11), Color("#2c3d57"))
	# The pole with a small flame.
	draw_line(Vector2(6, -30), Vector2(26, -66), Color("#8a5a3c"), 4)
	draw_circle(Vector2(27, -70), 9, Color("#f6c85f", 0.35))
	draw_circle(Vector2(27, -70), 5, Color("#f6c85f"))

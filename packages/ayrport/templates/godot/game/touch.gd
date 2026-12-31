extends Control
## For fingers: a stick wherever one touches the left half, and a jump with a tap on the right half.

const REACH := 70.0

var stick := -1
var start := Vector2.ZERO
var place := Vector2.ZERO


func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE


func _input(event: InputEvent) -> void:
	if get_tree().paused:
		if stick >= 0 or Input.is_action_pressed("jump"):
			release()
	elif event is InputEventScreenTouch:
		if event.pressed and event.position.x > size.x / 2:
			Input.action_press("jump")
		elif event.pressed and stick < 0:
			stick = event.index
			start = event.position
			move(start)
		elif event.index == stick:
			release()
		elif not event.pressed:
			Input.action_release("jump")
	elif event is InputEventScreenDrag and event.index == stick:
		move(event.position)


func move(to: Vector2) -> void:
	place = start + (to - start).limit_length(REACH)
	var way := (place - start) / REACH
	press("left", -way.x)
	press("right", way.x)
	press("up", -way.y)
	press("down", way.y)
	queue_redraw()


func press(action: String, strength: float) -> void:
	if strength > 0.15:
		Input.action_press(action, strength)
	else:
		Input.action_release(action)


func release() -> void:
	stick = -1
	for action in ["left", "right", "up", "down", "jump"]:
		Input.action_release(action)
	queue_redraw()


func _draw() -> void:
	if stick < 0:
		return
	draw_circle(start, REACH, Color(1, 1, 1, 0.12))
	draw_circle(place, REACH * 0.45, Color(1, 1, 1, 0.35))

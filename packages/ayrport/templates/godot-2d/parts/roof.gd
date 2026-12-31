@tool
extends StaticBody2D
## A house with a flat roof to walk on. Give it a size in the editor.

@export var size := Vector2(200, 200):
	set(value):
		size = value
		fit()
@export var color := Color("#3e4668"):
	set(value):
		color = value
		queue_redraw()


func _ready() -> void:
	fit()


func fit() -> void:
	if not is_node_ready():
		return
	var shape := RectangleShape2D.new()
	shape.size = size
	$Shape.shape = shape
	$Shape.position = size / 2
	queue_redraw()


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), color)
	draw_rect(Rect2(-6, 0, size.x + 12, 12), color.darkened(0.45))
	# Dark windows, as many as fit.
	var columns := maxi(1, int(size.x / 70))
	for row in int((size.y - 40) / 70):
		for column in columns:
			var middle := Vector2((column + 0.5) * size.x / columns, 65 + row * 70)
			draw_rect(Rect2(middle - Vector2(12, 18), Vector2(24, 36)), color.darkened(0.5))

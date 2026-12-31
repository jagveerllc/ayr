extends Node2D
## A level. What there is to reach is in the group "goals".

## How many seconds the person has. 0 is as long as they like.
@export var seconds := 0.0
## The start page of the game says this before the first level.
@export_multiline var how := ""


## The sky, also beside the level on a screen of another shape.
func _draw() -> void:
	draw_circle(Vector2(930, 130), 46, Color("#f6e7b5"))
	draw_circle(Vector2(912, 118), 40, Color("#1c244a"))
	var numbers := RandomNumberGenerator.new()
	numbers.seed = 7
	for star in 60:
		draw_circle(Vector2(numbers.randf_range(-300, 1450), numbers.randf_range(-300, 420)), numbers.randf_range(1, 2.4), Color("#f6e7b5", 0.8))

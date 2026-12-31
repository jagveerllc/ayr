@tool
extends Area2D
## A street lamp. It is a goal of the level: light it by touching it.

signal reached

const LIGHT := Color("#f6c85f")

var lit := false
## From 0 to 1 when the light comes on.
var glow := 0.0


func _ready() -> void:
	if not Engine.is_editor_hint():
		body_entered.connect(light, CONNECT_ONE_SHOT)


func light(_hero: Node2D) -> void:
	lit = true
	reached.emit()
	if Ayrport.reduced_motion:
		shine(1)
	else:
		create_tween().tween_method(shine, 0.0, 1.0, 0.4).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func shine(value: float) -> void:
	glow = value
	queue_redraw()


func _draw() -> void:
	for ring in 4:
		draw_circle(Vector2(0, -92), (30 + 24 * ring) * glow, Color(LIGHT, 0.14))
	draw_rect(Rect2(-3, -76, 6, 76), Color("#0e1430"))
	draw_rect(Rect2(-10, -6, 20, 6), Color("#0e1430"))
	draw_colored_polygon([Vector2(-10, -76), Vector2(10, -76), Vector2(15, -104), Vector2(-15, -104)],
			LIGHT if lit else Color("#6d7596"))
	draw_colored_polygon([Vector2(-20, -104), Vector2(20, -104), Vector2(0, -118)], Color("#0e1430"))

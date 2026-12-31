@tool
extends Area3D
## A sleeping flower. It is a goal of the level: wake it by touching it.

signal reached

@export var color := Color("#e4572e"):
	set(value):
		color = value
		paint()

const PETALS := 6


func _ready() -> void:
	var petal := SphereMesh.new()
	petal.radius = 0.22
	petal.height = 0.2
	for i in PETALS:
		var one := MeshInstance3D.new()
		one.mesh = petal
		$Head.add_child(one)
	paint()
	open(0)
	if not Engine.is_editor_hint():
		body_entered.connect(wake, CONNECT_ONE_SHOT)


func paint() -> void:
	if not is_node_ready():
		return
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	for petal: MeshInstance3D in $Head.get_children():
		petal.material_override = material


func wake(_marble: Node3D) -> void:
	reached.emit()
	if Ayrport.reduced_motion:
		open(1)
	else:
		create_tween().tween_method(open, 0.0, 1.0, 0.7).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


## From 0, a bud, to 1.
func open(part: float) -> void:
	for i in PETALS:
		var way := Vector3.FORWARD.rotated(Vector3.UP, TAU * i / PETALS)
		var petal: MeshInstance3D = $Head.get_child(i)
		petal.position = way * lerpf(0.08, 0.34, part)
		petal.scale = Vector3.ONE * lerpf(0.75, 1.35, part)
	$Head.position.y = lerpf(0.55, 0.95, part)
	$Heart.position.y = $Head.position.y + 0.06
	$Heart.visible = part > 0.1
	$Stem.scale.y = $Head.position.y
	$Stem.position.y = $Head.position.y / 2

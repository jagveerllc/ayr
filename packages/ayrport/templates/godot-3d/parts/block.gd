@tool
extends StaticBody3D
## A piece of ground. Its top is at the height of the node. Give it a size in the editor.

@export var size := Vector3(6, 1, 6):
	set(value):
		size = value
		fit()
@export var color := Color("#7fb069"):
	set(value):
		color = value
		fit()


func _ready() -> void:
	fit()


func fit() -> void:
	if not is_node_ready():
		return
	var grass := StandardMaterial3D.new()
	grass.albedo_texture = tiles()
	# As large everywhere, whatever the size of the block.
	grass.uv1_triplanar = true
	grass.uv1_world_triplanar = true
	grass.uv1_scale = Vector3.ONE * 0.25
	grass.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	var earth := StandardMaterial3D.new()
	earth.albedo_color = Color("#8a5a3c")
	for part: Array in [[$Grass, 0.3, 0.0, grass], [$Earth, size.y - 0.3, 0.3, earth]]:
		var box := BoxMesh.new()
		box.size = Vector3(size.x, part[1], size.z)
		box.material = part[3]
		part[0].mesh = box
		part[0].position.y = -part[2] - part[1] / 2
	var shape := BoxShape3D.new()
	shape.size = size
	$Shape.shape = shape
	$Shape.position.y = -size.y / 2


## Two shades of the color in squares, so that one sees how fast the marble is.
func tiles() -> Texture2D:
	var image := Image.create_empty(2, 2, false, Image.FORMAT_RGB8)
	image.fill(color)
	image.set_pixel(0, 0, color.darkened(0.08))
	image.set_pixel(1, 1, color.darkened(0.08))
	return ImageTexture.create_from_image(image)

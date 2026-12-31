extends SceneTree
## Says of some packs whether they have the settings of this project, for export.test.mjs: `godot --script whole.gd -- <packs>`.

const Pack := preload("res://addons/ayrport/export/pack.gd")


func _init() -> void:
	for path in OS.get_cmdline_user_args():
		print("whole: ", Pack.is_whole(path))
	quit()

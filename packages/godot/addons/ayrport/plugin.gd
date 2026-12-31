@tool
extends EditorPlugin
## Adds "Ayrport (.ayr)" to Project > Export, and the autoload that a game talks to its player with.

const Platform := preload("export/platform.gd")
const LeaveOut := preload("export/leave_out.gd")

const AUTOLOAD := "Ayrport"
const SCRIPT := "res://addons/ayrport/ayrport.gd"

var _platform := Platform.new()
var _leave_out := LeaveOut.new()


func _enable_plugin() -> void:
	add_autoload_singleton(AUTOLOAD, SCRIPT)


func _disable_plugin() -> void:
	remove_autoload_singleton(AUTOLOAD)


func _enter_tree() -> void:
	_platform.leave_out = _leave_out
	add_export_platform(_platform)
	add_export_plugin(_leave_out)


func _exit_tree() -> void:
	remove_export_plugin(_leave_out)
	remove_export_platform(_platform)
	# Godot's preset knows both, so that they would keep each other for ever.
	_platform.leave_out = null

@tool
extends EditorExportPlugin
## Looks at each file on its way into an exported game. It keeps the parts of this add-on that only the editor needs out of
## every export, and tells the export of an .ayr file what it found.

const Secrets := preload("secrets.gd")

const ADDON := "res://addons/ayrport/"
const AUTOLOAD := ADDON + "ayrport.gd"
## The import setting of a picture that a graphics card unpacks itself, and its value for that.
const COMPRESSION := "compress/mode"
const FOR_CARDS := 2

## What is worth a look, each a sentence.
var warnings: PackedStringArray = []

var _secrets: Secrets
var _broken: PackedStringArray = []


## Begins with an export of an .ayr file. [param allowed] are the keys that may be in it.
func begin(allowed: PackedStringArray) -> void:
	warnings.clear()
	_broken.clear()
	_secrets = Secrets.new()
	_secrets.allowed = allowed
	_secrets.search("res://project.godot")


## Ends with it, and gives what keeps the game from being exported.
func end() -> PackedStringArray:
	var errors := _broken + _secrets.found
	_secrets = null
	return errors


func _get_name() -> String:
	return "Ayrport"


func _export_file(path: String, type: String, _features: PackedStringArray) -> void:
	if path.begins_with(ADDON) and path != AUTOLOAD:
		skip()
		return
	if FileAccess.file_exists(path + ".import"):
		_look_at_picture(path)
	elif _secrets and path != AUTOLOAD:
		_secrets.search(path)
		if type == "GDScript":
			_look_at_script(path)


## Godot packs a script with a mistake like any other, and then the game does nothing.
func _look_at_script(path: String) -> void:
	var script: Script = load(path)
	if not script or not script.get_instance_base_type():
		_broken.append(("%s has a mistake, so it can't run. The editor shows where. If the game doesn't need this script, " +
				"leave it out under Resources in the export window.") % path)


## A picture for computers' graphics cards alone is missing on phones, and nothing else says so.
func _look_at_picture(path: String) -> void:
	if warnings or ProjectSettings.get_setting("rendering/textures/vram_compression/import_etc2_astc"):
		return
	var import := ConfigFile.new()
	if import.load(path + ".import") != OK or not str(import.get_value("remap", "importer", "")).ends_with("texture"):
		return
	if import.get_value("params", COMPRESSION, 0) == FOR_CARDS:
		warnings.append(("Phones can't show some pictures of the game, such as %s. Turn on Project Settings > Rendering > " +
				"Textures > VRAM Compression > Import ETC2 ASTC, and let Godot import them again.") % path)

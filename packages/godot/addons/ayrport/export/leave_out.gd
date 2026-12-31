@tool
extends EditorExportPlugin
## Looks at each file on its way into an exported game. It keeps the parts of this add-on that only the editor needs out of
## every export, and tells the export of an .ayr file what it found.

const Secrets := preload("secrets.gd")
const Hidden := preload("hidden.gd")

const ADDON := "res://addons/ayrport/"
const AUTOLOAD := ADDON + "ayrport.gd"
## The contents list as its maker wrote it. The file has it already, with everything that the export adds.
const LIST := "res://ayr.json"
## The import setting of a picture that a graphics card unpacks itself, and its value for that.
const COMPRESSION := "compress/mode"
const FOR_CARDS := 2
## What Godot turns into pictures and models. No text in it goes into the game.
const DRAWN := ["svg", "gltf", "obj", "dae", "fbx"]
## The importers that take what the makers of a file wrote into it. Pictures are made anew, so nothing hidden is left in them.
const AS_IT_IS := ["", "keep", "mp3", "oggvorbisstr", "wav"]

## What is worth a look, each a sentence.
var warnings: PackedStringArray = []

var _secrets: Secrets
var _hidden: Hidden
var _broken: PackedStringArray = []
## A script inside of a scene or another resource.
var _built_in := RegEx.create_from_string('(?m)^\\[sub_resource type="GDScript" id="([^"]+)"')


## Begins with an export of an .ayr file. [param allowed] are the keys that may be in it, and [param hidden] gets what
## pictures and sounds say without showing it.
func begin(allowed: PackedStringArray, hidden: Hidden) -> void:
	warnings.clear()
	_broken.clear()
	_secrets = Secrets.new()
	_secrets.allowed = allowed
	_secrets.search("res://project.godot")
	_hidden = hidden


## Ends with it, and gives what keeps the game from being exported.
func end() -> PackedStringArray:
	var errors := _broken + _secrets.found
	_secrets = null
	_hidden = null
	return errors


func _get_name() -> String:
	return "Ayrport"


func _export_file(path: String, type: String, _features: PackedStringArray) -> void:
	if path.begins_with(ADDON) and path != AUTOLOAD:
		skip()
		return
	var is_imported := FileAccess.file_exists(path + ".import")
	var import := ConfigFile.new()
	if is_imported and import.load(path + ".import") == OK:
		_look_at_picture(path, import)
	if not _secrets or path == AUTOLOAD:
		return
	if not is_imported or path.get_extension().to_lower() not in DRAWN:
		_secrets.search(path)
	if path == LIST:
		skip()
		return
	if import.get_value("remap", "importer", "") in AS_IT_IS:
		_hidden.search(path)
	if type == "GDScript":
		_look_at_script(load(path), path)
	if path.get_extension() in ["tscn", "scn", "tres", "res"]:
		_look_at_needs(path)
	var text := FileAccess.get_file_as_string(path) if path.get_extension() in ["tscn", "tres"] else ""
	var whole := load(path) if 'type="GDScript"' in text else null
	if whole:
		for part in _built_in.search_all(text):
			_look_at_script(load("%s::%s" % [path, part.get_string(1)]), "A script in " + path)
	if type == "PackedScene" and (is_imported or text):
		_add_scene(path, text)


## Godot packs a script with a mistake like any other, and then the game does nothing.
func _look_at_script(script: Script, name: String) -> void:
	if not script or not script.get_instance_base_type():
		_broken.append(("%s has a mistake, so it can't run. The editor shows where. If the game doesn't need it, " +
				"leave it out under Resources in the export window.") % name)


## Without a file that it needs, a scene or another resource can't be loaded in the game. The editor shows the rest of it.
func _look_at_needs(path: String) -> void:
	for need in ResourceLoader.get_dependencies(path):
		# A path, or an ID, a type and the path at which it was
		var parts := need.split("::")
		if not ResourceLoader.exists(parts[0]) and not ResourceLoader.exists(parts[-1]):
			_broken.append(("%s needs %s, which isn't there, so it can't be loaded. If the game doesn't need it, " +
					"leave it out under Resources in the export window.") % [path, parts[-1]])


## A picture for computers' graphics cards alone is missing on phones, and nothing else says so.
func _look_at_picture(path: String, import: ConfigFile) -> void:
	if warnings or ProjectSettings.get_setting("rendering/textures/vram_compression/import_etc2_astc"):
		return
	if not str(import.get_value("remap", "importer", "")).ends_with("texture"):
		return
	if import.get_value("params", COMPRESSION, 0) == FOR_CARDS:
		warnings.append(("Phones can't show some pictures of the game, such as %s. Turn on Project Settings > Rendering > " +
				"Textures > VRAM Compression > Import ETC2 ASTC, and let Godot import them again.") % path)


## Godot gives each node without an ID a random one when it imports the scene, so the same game would be another file on every
## computer. Only the IDs that [param text], the file of the scene, has go into the game. No other scene can know the rest.
func _add_scene(path: String, text: String) -> void:
	var scene: PackedScene = ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_IGNORE)
	if not scene:
		return
	var bundled: Dictionary = scene._bundled
	var ids: PackedInt32Array = bundled.get("node_ids", PackedInt32Array())
	for i in ids.size():
		if "unique_id=%d" % ids[i] not in text:
			ids[i] = 0
	bundled.node_ids = ids
	scene._bundled = bundled
	var folder := DirAccess.create_temp("ayrport")
	var file := folder.get_current_dir().path_join("scene.scn")
	if ResourceSaver.save(scene, file) != OK:
		return
	ResourceSaver.set_uid(file, ResourceLoader.get_resource_uid(path))
	add_file(path + ".scn", FileAccess.get_file_as_bytes(file), true)

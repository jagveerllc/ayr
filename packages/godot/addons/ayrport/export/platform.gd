@tool
extends EditorExportPlatformExtension
## The entry "Ayrport (.ayr)" in Project > Export. It puts the game, Godot's engine for browsers, the page that starts them
## and the contents list into one file.

const Work := preload("work.gd")
const Zip := preload("zip.gd")
const LeaveOut := preload("leave_out.gd")
const Pack := preload("pack.gd")
const Hidden := preload("hidden.gd")

const NAME := "Ayrport (.ayr)"
const ADDON := "res://addons/ayrport/"
## The game without threads: an .ayr file can't count on them.
const TEMPLATE := "web_nothreads_%s.zip"
## What a template has and a page of our own doesn't need.
const NOT_NEEDED := ["godot.html", "godot.offline.html", "godot.service.worker.js"]
const ENGINE := "index."
const GODOT_LICENSE := "licenses/godot.txt"
const OUR_LICENSE := "licenses/ayrport.txt"
## The most that every player opens.
const MOST_BYTES := 256 * 1024 * 1024
## How often it packs a game that another export disturbs.
const TRIES := 3

const KEYBOARD := "page/keyboard_on_phones"
const SHARP := "page/full_sharpness_on_phones"
const ALLOW := "passwords_and_keys/allow"

## Sees each file on its way into the game.
var leave_out: LeaveOut


func _get_name() -> String:
	return NAME


func _get_os_name() -> String:
	return "Web"


func _get_logo() -> Texture2D:
	var icon := Image.new()
	icon.load_svg_from_string(FileAccess.get_file_as_string(ADDON + "icon.svg"), EditorInterface.get_editor_scale())
	return ImageTexture.create_from_image(icon)


func _get_binary_extensions(_preset: EditorExportPreset) -> PackedStringArray:
	return ["ayr"]


func _get_platform_features() -> PackedStringArray:
	return ["web", "ayr"]


## The formats of textures are those that the project imports. A computer reads the first two, and a phone the others.
func _get_preset_features(_preset: EditorExportPreset) -> PackedStringArray:
	var features: PackedStringArray = ["wasm32", "nothreads", "web_noextensions"]
	if ProjectSettings.get_setting("rendering/textures/vram_compression/import_s3tc_bptc"):
		features.append_array(["s3tc", "bptc"])
	if ProjectSettings.get_setting("rendering/textures/vram_compression/import_etc2_astc"):
		features.append_array(["etc2", "astc"])
	return features


func _get_export_options() -> Array[Dictionary]:
	return [
		{ "name": KEYBOARD, "type": TYPE_BOOL, "default_value": false },
		{ "name": SHARP, "type": TYPE_BOOL, "default_value": false },
		{ "name": ALLOW, "type": TYPE_PACKED_STRING_ARRAY, "default_value": PackedStringArray() },
	]


func _get_export_option_visibility(_preset: EditorExportPreset, _option: String) -> bool:
	return true


func _has_valid_export_configuration(preset: EditorExportPreset, debug: bool) -> bool:
	if ClassDB.class_exists("CSharpScript"):
		set_config_error("Godot can't export to browsers with C#. Without C# in the game, use the edition of Godot without .NET.")
		return false
	if preset.get_encrypt_pck():
		set_config_error("Godot's engine for browsers can't read an encrypted game. Turn off Encrypt Exported PCK.")
		return false
	var found: Dictionary = find_export_template(_template(debug))
	if found.result != OK:
		set_config_missing_templates(true)
		set_config_error("The export template for Web isn't there. Install it with Editor > Manage Export Templates.")
		return false
	return true


func _has_valid_project_configuration(preset: EditorExportPreset) -> bool:
	var work := Work.new()
	if work.contents:
		work.complete()
	_look_at_first_scene(preset, work)
	set_config_error("\n".join(work.errors))
	return work.errors.is_empty()


func _export_project(preset: EditorExportPreset, debug: bool, path: String, _flags: int) -> Error:
	var work := Work.new()
	if not work.contents and not work.errors:
		work.begin()
	work.complete()
	_look_at_first_scene(preset, work)
	if _failed(work):
		return ERR_INVALID_DATA

	var files: Dictionary[String, PackedByteArray] = {}
	var hidden := Hidden.new()
	hidden.people = work.people()
	var error := _add_game(preset, debug, files, hidden)
	work.errors.append_array(leave_out.end())
	if error == OK:
		error = _add_engine(debug, files)
	if error != OK:
		return error
	_add_page(preset, work.contents, files)
	_add_named_files(work, files, hidden)
	var godot := { "creators": [{ "name": "Godot Engine contributors" }], "license": { "spdx": "MIT", "file": GODOT_LICENSE } }
	var ours := { "creators": [{ "name": "Jagveer Technologies LLC" }], "license": { "spdx": "Apache-2.0", "file": OUR_LICENSE } }
	var known := { "ayrport.js": ours, "play.js": ours }
	for name: String in files:
		if name.begins_with(ENGINE) and name not in [Work.PAGE, "index.pck"]:
			known[name] = godot
	work.list_files(files, known)
	work.warnings.append_array(leave_out.warnings + hidden.sentences())
	if _failed(work):
		return ERR_INVALID_DATA

	if not path.is_absolute_path():
		path = ProjectSettings.globalize_path("res://").path_join(path)
	path = path.simplify_path()
	error = Zip.new().write(path, work.to_bytes(), files)
	if error != OK:
		add_message(EXPORT_MESSAGE_ERROR, NAME, "%s can't be written: %s." % [path, error_string(error)])
		return error
	var size := FileAccess.get_size(path)
	if size > MOST_BYTES:
		add_message(EXPORT_MESSAGE_WARNING, NAME, "The file has %d MiB. Not every player opens one with more than 256 MiB." % (size / 1048576))
	print("%s: %s %s, %.1f MB" % [path, work.contents.title, work.contents.version, size / 1e6])
	return OK


func _template(debug: bool) -> String:
	return TEMPLATE % ("debug" if debug else "release")


## Shows what the work has to say, and whether something in it stops the export.
func _failed(work: Work) -> bool:
	for text in work.warnings:
		add_message(EXPORT_MESSAGE_WARNING, NAME, text)
	for text in work.errors:
		add_message(EXPORT_MESSAGE_ERROR, NAME, text)
	work.warnings.clear()
	return not work.errors.is_empty()


## Without a scene to begin with, the game would end at once.
func _look_at_first_scene(preset: EditorExportPreset, work: Work) -> void:
	var features := _get_platform_features() + preset.get_custom_features().split(",", false)
	var scene: String = ProjectSettings.get_setting_with_override_and_custom_features("application/run/main_scene", features)
	if not scene or not ResourceLoader.exists(scene):
		work.errors.append("The game has no scene to begin with. Choose one in Project Settings > Application > Run > Main Scene.")


func _add_game(preset: EditorExportPreset, debug: bool, files: Dictionary[String, PackedByteArray], hidden: Hidden) -> Error:
	var folder := DirAccess.create_temp("ayrport")
	var path := folder.get_current_dir().path_join("index.pck")
	for i in TRIES:
		leave_out.begin(preset.get(ALLOW), hidden)
		var saved := save_pack(preset, debug, path)
		if saved.result != OK:
			add_message(EXPORT_MESSAGE_ERROR, NAME, "Godot can't pack the game: %s." % error_string(saved.result))
			return saved.result
		if saved.so_files:
			add_message(EXPORT_MESSAGE_ERROR, NAME, "The game uses a GDExtension, and an .ayr file can't have one yet: %s" % saved.so_files[0].path)
			return ERR_UNAVAILABLE
		if Pack.is_whole(path):
			files["index.pck"] = FileAccess.get_file_as_bytes(path)
			return OK
	add_message(EXPORT_MESSAGE_ERROR, NAME, "Another export of Godot disturbs this one. Export one game after the other.")
	return ERR_BUSY


## The engine as Godot publishes it. A platform with many games of one version can keep it once, because it is the same in all.
func _add_engine(debug: bool, files: Dictionary[String, PackedByteArray]) -> Error:
	var zip := ZIPReader.new()
	var error := zip.open(find_export_template(_template(debug)).path)
	if error != OK:
		add_message(EXPORT_MESSAGE_ERROR, NAME, "Godot's export template for Web can't be read. Install it again.")
		return error
	for name in zip.get_files():
		if name.begins_with("godot.") and name not in NOT_NEEDED:
			files[ENGINE + name.trim_prefix("godot.")] = zip.read_file(name)
	files[GODOT_LICENSE] = _godot_license().to_utf8_buffer()
	return OK


func _add_page(preset: EditorExportPreset, contents: Dictionary, files: Dictionary[String, PackedByteArray]) -> void:
	var background: Color = ProjectSettings.get_setting("application/boot_splash/bg_color")
	var settings := {
		"game": files["index.pck"].size(),
		"engine": files["index.wasm"].size(),
		"folder": _user_folder(),
		"keyboard": preset.get(KEYBOARD),
		"sharp": preset.get(SHARP),
	}
	var page := FileAccess.get_file_as_string(ADDON + "page/index.html").format({
		"language": contents.language,
		"title": str(contents.title).xml_escape(true),
		"background": "#" + background.to_html(false),
		"settings": JSON.stringify(settings).replace("<", "\\u003c"),
	}, "$_$")
	files[Work.PAGE] = page.to_utf8_buffer()
	for script: String in ["ayrport.js", "play.js"]:
		files[script] = FileAccess.get_file_as_bytes(ADDON + "page/" + script)
	files[OUR_LICENSE] = (FileAccess.get_file_as_string(ADDON + "NOTICE") + "\n" + FileAccess.get_file_as_string(ADDON + "LICENSE")).to_utf8_buffer()


## The cover and what else ayr.json names.
func _add_named_files(work: Work, files: Dictionary[String, PackedByteArray], hidden: Hidden) -> void:
	var plain := RegEx.create_from_string("^[A-Za-z0-9_-][A-Za-z0-9_. -]*(/[A-Za-z0-9_-][A-Za-z0-9_. -]*)*$")
	for name in work.named_files():
		if files.has(name):
			continue
		if not plain.search(name) or name.get_slice("/", 0).to_lower() in ["source", "meta-inf", "__ayr", "mimetype", "ayr.json"]:
			work.errors.append("ayr.json names the file \"%s\". Give it a name of letters from a to z, digits, - and _." % name)
		elif not FileAccess.file_exists("res://" + name):
			work.errors.append("ayr.json names the file \"%s\", and the project doesn't have it." % name)
		else:
			files[name] = FileAccess.get_file_as_bytes("res://" + name)
			hidden.search("res://" + name)
			if name == work.contents.cover.file:
				work.check_cover(files[name])


## Where user:// is in a browser.
func _user_folder() -> String:
	var name := OS.get_user_data_dir().get_file()
	if ProjectSettings.get_setting("application/config/use_custom_user_dir"):
		return "/userfs/" + OS.get_user_data_dir().trim_prefix(OS.get_data_dir()).trim_prefix("/")
	return "/userfs/godot/app_userdata/" + name


## The licenses of Godot and of everything in it. They have to go with every copy of the engine.
func _godot_license() -> String:
	var parts: PackedStringArray = ["This game runs on Godot Engine, https://godotengine.org.", Engine.get_license_text(), "Godot has parts that others made:"]
	for component in Engine.get_copyright_info():
		for part: Dictionary in component.parts:
			parts.append("%s\n%s\nLicense: %s" % [component.name, "\n".join(Array(part.copyright).map(func(who: String) -> String: return "(c) " + who)), part.license])
	var licenses := Engine.get_license_info()
	for name: String in licenses:
		parts.append("License: %s\n\n%s" % [name, licenses[name]])
	return "\n\n".join(Array(parts).map(func(text: String) -> String: return text.strip_edges())) + "\n"

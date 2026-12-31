extends SceneTree
## Makes a project ready for the export without opening the editor:
##
##   godot --headless --path my-game --script res://addons/ayrport/setup.gd
##
## It turns the add-on on and adds the preset "Ayrport", when they aren't there yet.

const PLUGIN := "res://addons/ayrport/plugin.cfg"
const AUTOLOAD := "autoload/Ayrport"
const PRESETS := "res://export_presets.cfg"
const PLATFORM := "Ayrport (.ayr)"


func _init() -> void:
	var plugins: PackedStringArray = ProjectSettings.get_setting("editor_plugins/enabled", PackedStringArray())
	if PLUGIN not in plugins:
		plugins.append(PLUGIN)
	ProjectSettings.set_setting("editor_plugins/enabled", plugins)
	ProjectSettings.set_setting(AUTOLOAD, "*res://addons/ayrport/ayrport.gd")
	var error := ProjectSettings.save()
	if error == OK:
		error = _add_preset()
	if error != OK:
		printerr("The project can't be changed: %s" % error_string(error))
	quit(1 if error != OK else 0)


func _add_preset() -> Error:
	var presets := ConfigFile.new()
	if FileAccess.file_exists(PRESETS):
		var error := presets.load(PRESETS)
		if error != OK:
			return error
	var count := 0
	while presets.has_section("preset.%d" % count):
		if presets.get_value("preset.%d" % count, "platform") == PLATFORM:
			return OK
		count += 1
	var section := "preset.%d" % count
	for pair: Array in [
		["name", "Ayrport"],
		["platform", PLATFORM],
		["export_filter", "all_resources"],
		["include_filter", ""],
		["exclude_filter", ""],
		["export_path", ""],
	]:
		presets.set_value(section, pair[0], pair[1])
	presets.set_value(section + ".options", "page/keyboard_on_phones", false)
	return presets.save(PRESETS)

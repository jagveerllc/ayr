@tool
extends RefCounted
## Looks into a finished pack of a game. Godot writes the settings of every project to one file on its way there, and two
## exports at the same time can take each other's.

const SETTINGS := "project.binary"
## The settings that say whose they are.
const OWN := ["application/config/name", "application/run/main_scene"]


## Whether the pack has the settings of this project.
static func is_whole(path: String) -> bool:
	var settings := _read(path, SETTINGS).hex_encode()
	for name: String in OWN:
		var setting: String = ProjectSettings.get_setting(name)
		if not setting:
			# Godot doesn't write it.
			continue
		var value := var_to_bytes(setting)
		var size := PackedByteArray([0, 0, 0, 0])
		size.encode_u32(0, value.size())
		if not settings.contains((name.to_utf8_buffer() + size + value).hex_encode()):
			return false
	return true


## A file of a pack, or nothing. The list of the files is at its end.
static func _read(path: String, name: String) -> PackedByteArray:
	var pack := FileAccess.open(path, FileAccess.READ)
	pack.seek(24)
	var first := pack.get_64()
	pack.seek(pack.get_64())
	for i in pack.get_32():
		var is_it := pack.get_buffer(pack.get_32()).get_string_from_utf8() == name
		var start := pack.get_64()
		var size := pack.get_64()
		if is_it:
			pack.seek(first + start)
			return pack.get_buffer(size)
		# Its sum and its flags
		pack.seek(pack.get_position() + 20)
	return []

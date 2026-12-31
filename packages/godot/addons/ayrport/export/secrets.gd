@tool
extends RefCounted
## Searches the files of a game for passwords and keys, before Godot packs them: in a packed script nobody finds them again,
## except who looks for them on purpose. What it knows is in format.json and comes from `ayrport check`.

## With more in one file, somebody has to look at it as a whole.
const MOST := 20
## A file this large is a recording or a table. `ayrport check` still looks at it.
const LARGE := 32 * 1024 * 1024

## A name, or a form of a value: the kind, the expression, a sentence and for which files it is.
class Known:
	extends RefCounted
	var kind: String
	var form: RegEx
	var says: String
	var files: RegEx
	var by_name: bool

	func _init(from: Dictionary) -> void:
		kind = from.kind
		form = RegEx.create_from_string(from.form)
		says = from.says
		by_name = from.get("byName", false)
		if from.has("files"):
			files = RegEx.create_from_string(from.files)

## What was looked at and may be in the game, such as [code]google-key:1a2b3c4d[/code].
var allowed: PackedStringArray = []
## A sentence for each finding.
var found: PackedStringArray = []

var _names: Array[Known] = []
var _forms: Array[Known] = []


func _init() -> void:
	var known: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://addons/ayrport/export/format.json")).secrets
	for name: Dictionary in known.names:
		_names.append(Known.new(name))
	for form: Dictionary in known.forms:
		_forms.append(Known.new(form))


func search(path: String) -> void:
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.is_empty() or bytes.size() > LARGE:
		return
	var inside := path.trim_prefix("res://")
	for name in _names:
		if name.form.search(path.get_file()):
			_add(path, name.kind, inside.to_utf8_buffer() if name.by_name else bytes, name.says)
	var text := _text(bytes)
	# Not a text. Godot packs such a file as it is, and `ayrport check` looks into it.
	if not text:
		return
	var values := {}
	for form in _forms:
		if form.files and not form.files.search(inside):
			continue
		for part in form.form.search_all(text):
			var groups := part.names
			var value := part.get_string("value" if "value" in groups else "words" if "words" in groups else 0)
			if values.has(value):
				continue
			values[value] = true
			if values.size() > MOST:
				_add(path, "more", bytes, "It has more of these than are named here.")
				return
			var line := text.left(part.get_start("name" if "name" in groups else 0)).count("\n") + 1
			var says := "There is %s in line %d." % [form.says.replace("{name}", part.get_string("name") if "name" in groups else ""), line]
			_add(path, form.kind, (inside if form.by_name else value).to_utf8_buffer(), says)


func _add(path: String, kind: String, about: PackedByteArray, says: String) -> void:
	var hashing := HashingContext.new()
	hashing.start(HashingContext.HASH_SHA256)
	hashing.update(about)
	var permission := "%s:%s" % [kind, hashing.finish().hex_encode().left(8)]
	if permission not in allowed:
		found.append("%s: %s Everybody who has the game can read it. If that is all right, add %s to the export option Allow." % [path, says, permission])


## Everything that it looks for is ASCII, so another letter can be anything.
func _text(bytes: PackedByteArray) -> String:
	if bytes.size() > 1 and bytes[0] + bytes[1] == 0xff + 0xfe and absi(bytes[0] - bytes[1]) == 1:
		return bytes.get_string_from_utf16()
	return "" if bytes.has(0) else bytes.get_string_from_ascii()

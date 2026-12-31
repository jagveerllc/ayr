@tool
extends RefCounted
## Checks a value against a JSON schema, and says in plain words what is wrong with it. It knows the part of JSON Schema
## that ayr.schema.json uses. `packages/file/src/schema.ts` does the same, with the same words.

const TYPES := {
	"object": "an object",
	"array": "a list",
	"string": "a text",
	"integer": "a whole number",
	"boolean": "true or false",
}

## What a pattern asks for, by the name of its definition or of the member that has it.
const FORMS := {
	"$line": "one line with something to read and without hidden characters",
	"$text": "a text with something to read and without hidden characters",
	"$id": '1 to 64 letters, digits, "_" or "-", and begin with a letter or a digit',
	"$name": 'a name such as "saves"',
	"$language": 'a language such as "en" or "pt-BR"',
	"$address": 'an address that begins with "https://" or "http://"',
	"$path": 'the name of a file, without \\ : * ? " < > | # %',
	"$entry": "the name of a page",
	"format": 'a version that begins with 1, such as "1.0"',
	"id": "a UUID in small letters",
	"version": 'a version of three numbers, such as "1.0.0"',
	"date": 'a day such as "2026-12-31"',
	"color": 'a color such as "#1f2937"',
	"type": 'a media type in small letters, such as "image/png"',
	"spdx": 'an expression of names from the SPDX License List, such as "CC-BY-4.0"',
	"digitalSourceType": 'a word of the IPTC, such as "digitalCreation"',
}

## What is wrong, each a sentence.
var wrong: PackedStringArray = []
## Members that the format doesn't have: where each is, and those that it has there.
var unknown: Dictionary[String, Array] = {}

var _root: Dictionary
var _patterns: Dictionary[String, RegEx] = {}


func _init(root: Dictionary) -> void:
	_root = root


## `path` is how a person finds the value, and `form` says which of `FORMS` it has.
func check(schema: Dictionary, value: Variant, path := "", form := "") -> void:
	if schema.has("$ref"):
		var parts: PackedStringArray = schema["$ref"].split("/").slice(1)
		var found: Dictionary = _root
		for part in parts:
			found = found[part]
		check(found, value, path, ("$" if parts[0] == "$defs" else "") + parts[-1])
	if schema.has("type") and not _is(schema.type, value):
		return _say(path, "has to be %s" % TYPES[schema.type])
	if schema.has("const") and (typeof(value) != typeof(schema["const"]) or value != schema["const"]):
		_say(path, "has to be %s" % _quote(schema["const"]))
	if schema.has("enum") and value not in schema["enum"]:
		_say(path, "is %s. It can be %s" % [_quote(value), _either(schema["enum"])])
	if value is String:
		_check_text(schema, value, path, form)
	elif value is float or value is int:
		if value < schema.get("minimum", -INF) or value > schema.get("maximum", INF):
			_say(path, "is %s. It can be from %d to %d" % [_quote(value), schema.minimum, schema.maximum])
	elif value is Array:
		_check_list(schema, value, path, form)
	elif value is Dictionary:
		_check_members(schema, value, path)
	if schema.has("if") and _fits(schema["if"], value):
		wrong.append_array(_wrong(schema["then"], value, path))
	if schema.has("anyOf") and not schema["anyOf"].any(func(one: Dictionary) -> bool: return _fits(one, value)):
		var ways: Array = schema["anyOf"].map(func(one: Dictionary) -> String: return " and ".join(one.required))
		_say(path, "needs %s" % _either(ways))


func _check_text(schema: Dictionary, value: String, path: String, form: String) -> void:
	if value.length() > schema.get("maxLength", INF):
		_say(path, "has %d characters. %d is the most" % [value.length(), schema.maxLength])
	elif value.length() < schema.get("minLength", 0):
		_say(path, "is empty")
	elif schema.has("pattern") and not _matches(schema.pattern, value):
		_say(path, "is %s. It has to be %s" % [_quote(value), FORMS.get(form, "in another form")])


func _check_list(schema: Dictionary, value: Array, path: String, form: String) -> void:
	if value.size() < schema.get("minItems", 0):
		_say(path, "can't be empty" if schema.minItems == 1 else "needs %d members or more" % schema.minItems)
	if value.size() > schema.get("maxItems", INF):
		_say(path, "has %d members. %d is the most" % [value.size(), schema.maxItems])
	if schema.get("uniqueItems", false):
		for i in value.size():
			if value.find(value[i]) < i:
				_say(path, "has %s twice" % _quote(value[i]))
	if schema.has("items"):
		for i in value.size():
			check(schema.items, value[i], "%s[%d]" % [path, i], form)


func _check_members(schema: Dictionary, value: Dictionary, path: String) -> void:
	var start := path + "." if path else ""
	for name: String in schema.get("required", []):
		if not value.has(name):
			wrong.append('"%s%s" is missing.' % [start, name])
	if value.size() > schema.get("maxProperties", INF):
		_say(path, "has %d members. %d is the most" % [value.size(), schema.maxProperties])
	var known: Dictionary = schema.get("properties", {})
	for name: String in value:
		if schema.has("propertyNames"):
			check(schema.propertyNames, name, start + name)
		if known.has(name) or schema.has("additionalProperties"):
			check(known.get(name, schema.get("additionalProperties")), value[name], start + name, name)
		elif not known.is_empty() and not ":" in name:
			unknown[start + name] = known.keys()


func _fits(schema: Dictionary, value: Variant) -> bool:
	return _wrong(schema, value).is_empty()


func _wrong(schema: Dictionary, value: Variant, path := "") -> PackedStringArray:
	var other: RefCounted = get_script().new(_root)
	other.check(schema, value, path)
	return other.wrong


func _is(type: String, value: Variant) -> bool:
	match type:
		"object": return value is Dictionary
		"array": return value is Array
		"string": return value is String
		"boolean": return value is bool
		_: return value is int or (value is float and value == roundf(value))


func _matches(pattern: String, text: String) -> bool:
	if not _patterns.has(pattern):
		# The engine writes a character by its number in another way than JavaScript.
		var number := RegEx.create_from_string("\\\\u([0-9a-f]{4})")
		_patterns[pattern] = RegEx.create_from_string(number.sub(pattern, "\\x{$1}", true).trim_suffix("$") + "\\z")
	return _patterns[pattern].search(text) != null


func _say(path: String, what: String) -> void:
	wrong.append("%s %s." % ['"%s"' % path if path else "The list", what])


static func _quote(value: Variant) -> String:
	return JSON.stringify(value).left(80)


static func _either(all: Array) -> String:
	var quoted: Array = all.map(_quote)
	return quoted[0] if quoted.size() == 1 else "%s or %s" % [", ".join(quoted.slice(0, -1)), quoted[-1]]

@tool
extends RefCounted
## What the game is as a work: res://ayr.json as its maker wrote it, with everything that a program can add.

const Form := preload("form.gd")

const LIST := "res://ayr.json"
## The schema of the list and the words that it can have. `build.mjs` writes this file.
const KNOWN := "res://addons/ayrport/export/format.json"
const PAGE := "index.html"
const COVER := "about/cover.png"
## The longer side of a cover: more than the first, and at most the second.
const COVER_SIZES := [1200, 4096]
const UNKNOWN := ["unknown"]

## The list. It is empty when the project has none.
var contents := {}
## What keeps the game from being exported, each a sentence.
var errors: PackedStringArray = []
## What is worth a look.
var warnings: PackedStringArray = []


func _init() -> void:
	if not FileAccess.file_exists(LIST):
		return
	var json := JSON.new()
	if json.parse(FileAccess.get_file_as_string(LIST)) != OK:
		errors.append("Line %d of ayr.json: %s." % [json.get_error_line() + 1, json.get_error_message().trim_suffix(".")])
	elif json.data is Dictionary:
		contents = json.data
	else:
		errors.append("ayr.json has to begin with { and end with }.")


## Writes the list of a new work, with an ID that no other work has. All its versions keep it.
func begin() -> void:
	var name := _setting("application/config/name")
	var icon := _icon()
	var alt := "The icon of %s" % name if icon else "An empty area"
	if FileAccess.file_exists("res://" + COVER):
		alt = "The cover of %s" % name
	contents = {
		"id": _new_id(),
		"creators": [{ "name": "Unknown" }],
		"cover": { "file": COVER, "alt": alt },
	}
	if not _setting("application/config/version"):
		contents.version = "1.0.0"
	if not _setting("application/config/description"):
		contents.description = "A game made with Godot."
	var folder := "res://".path_join(COVER.get_base_dir())
	DirAccess.make_dir_recursive_absolute(folder)
	# Nothing in this folder is a part of the game.
	FileAccess.open(folder.path_join(".gdignore"), FileAccess.WRITE)
	if not FileAccess.file_exists("res://" + COVER):
		_draw_cover(icon).save_png("res://" + COVER)
		if not icon:
			warnings.append("The project has no icon, so the cover is an empty area. Put a picture of the game at %s, and say in ayr.json what it shows." % COVER)
	var file := FileAccess.open(LIST, FileAccess.WRITE)
	if not file:
		errors.append("ayr.json can't be written: %s." % error_string(FileAccess.get_open_error()))
		return
	file.store_string(JSON.stringify(contents, "  ", false) + "\n")
	warnings.append("This game had no ayr.json, so there is one now, with an ID and a cover. " +
			"Say in it who made the game, what it is about and what people should know before they play.")


## Adds what a program knows, and says what is wrong with the rest.
func complete() -> void:
	var wrote := contents
	var format: String = _known().format
	contents = { "format": format }
	contents.merge(_whole(wrote), true)
	if str(contents.format) != format:
		errors.append('In ayr.json: "format" is "%s", and this add-on writes version %s. It fills that in when it is missing.' % [contents.format, format])
		contents.format = format
	for pair in [
		["title", _setting("application/config/name")],
		["description", _setting("application/config/description")],
		["version", _setting("application/config/version")],
		["language", _setting("internationalization/locale/fallback").replace("_", "-")],
	]:
		if not contents.has(pair[0]) and pair[1]:
			contents[pair[0]] = pair[1]
	contents.entry = PAGE
	for way: Array in [["chapters", "chapter"], ["previews", "preview"]]:
		for one in _objects(contents.get(way[0])):
			if not one.has("entry"):
				one.entry = "%s?%s=%s" % [PAGE, way[1], one.get("id", "")]
	if not contents.has("content"):
		contents.content = { "audience": "unknown", "notes": [] }
	if not contents.has("accessibility"):
		warnings.append("ayr.json says nothing about accessibility, so the file says \"unknown\".")
	var access: Variant = contents.get_or_add("accessibility", {})
	if access is Dictionary:
		access.merge({ "features": UNKNOWN, "hazards": UNKNOWN, "controls": UNKNOWN })
	_add_needs()
	if not contents.has("id"):
		# Short, because the window for the export shows one line.
		errors.append('ayr.json has no ID. Add this one, and never change it: "id": "%s"' % _new_id())
	# What the project says about some of its files is checked with all of them, in list_files().
	var files: Variant = contents.get("files", [])
	if files is not Array or not files.all(func(file: Variant) -> bool: return file is Dictionary and file.get("path") is String):
		errors.append('In ayr.json: "files" has to be a list of objects, each with a "path".')
	contents.erase("files")
	check_form()
	contents.files = files


## Everybody that the list names, for the work, its files and what it is based on.
func people() -> PackedStringArray:
	var names: PackedStringArray = []
	for of: Dictionary in [contents] + _objects(contents.get("files")) + _objects(contents.get("basedOn")):
		for name: Variant in [of.get("copyright")] + _objects(of.get("creators")).map(func(who: Dictionary) -> Variant: return who.get("name")):
			if name is String:
				names.append(name)
	return names


## The files of the project that the list names, such as the cover and the text of a license.
func named_files() -> PackedStringArray:
	var names := {}
	var add := func(of: Variant, member: String) -> void:
		if of is Dictionary and of.get(member) is String:
			names[of[member]] = true
	add.call(contents.get("cover"), "file")
	add.call(contents.get("license"), "file")
	for other in _objects(contents.get("basedOn")):
		add.call(other.get("license"), "file")
	for file in _objects(contents.get("files")):
		add.call(file, "path")
		add.call(file, "transcript")
		add.call(file.get("license"), "file")
	return PackedStringArray(names.keys())


## Puts the files into the list, with their sizes and sums. `known` has what else is to say about some of them.
func list_files(files: Dictionary[String, PackedByteArray], known: Dictionary) -> void:
	var said := {}
	for file in _objects(contents.get("files")):
		said[file.get("path")] = file
	contents.files = []
	for name: String in files:
		var file: Dictionary = { "path": name, "type": _type_of(name) }
		file.merge(known.get(name, {}))
		file.merge(said.get(name, {}), true)
		file.size = files[name].size()
		file.sha256 = _sum(files[name])
		contents.files.append(file)
	check_form()


## The list as it is in the file.
func to_bytes() -> PackedByteArray:
	return (JSON.stringify(contents, "  ", false) + "\n").to_utf8_buffer()


func check_cover(bytes: PackedByteArray) -> void:
	var name: String = contents.cover.file
	var picture := Image.new()
	var error := FAILED
	match name.get_extension().to_lower():
		"png": error = picture.load_png_from_buffer(bytes)
		"jpg", "jpeg": error = picture.load_jpg_from_buffer(bytes)
		"webp": error = picture.load_webp_from_buffer(bytes)
	if error != OK:
		errors.append("The cover %s has to be a PNG, JPEG or WebP picture." % name)
		return
	var side := maxi(picture.get_width(), picture.get_height())
	if side > COVER_SIZES[1]:
		errors.append("The cover %s has %d pixels on its longer side. %d is the most." % [name, side, COVER_SIZES[1]])
	elif side < COVER_SIZES[0]:
		warnings.append("The cover %s has %d pixels on its longer side. It should have %d or more." % [name, side, COVER_SIZES[0]])


## What the engine needs, and what this add-on and the rest of the list use.
func _add_needs() -> void:
	var needs := ["wasm", "webgl2"]
	var can_use := ["saves"]
	if _objects(contents.get("boards")):
		can_use.append("scores")
	if _objects(contents.get("achievements")):
		can_use.append("achievements")
	var display: Variant = contents.get("display")
	if display is Dictionary and display.get("inputs") is Array and "gamepad" in display.inputs:
		can_use.append("gamepad")
	var requires: Variant = contents.get("requires", [])
	var uses: Variant = contents.get("uses", [])
	if not (requires is Array and uses is Array):
		return
	needs = needs.filter(func(name: String) -> bool: return name not in requires and name not in uses)
	can_use = can_use.filter(func(name: String) -> bool: return name not in requires and name not in uses)
	contents.requires = requires + needs
	contents.uses = uses + can_use


## Says what is wrong with the list, as far as it is there. A sentence is said once.
func check_form() -> void:
	var known := _known()
	var form := Form.new(known.schema)
	form.check(known.schema, contents)
	# These come later, and the ID has a sentence of its own.
	var wrong := form.wrong
	for text in ['"files" is missing.', '"id" is missing.']:
		wrong.erase(text)
	for path in form.unknown:
		wrong.append('"%s" isn\'t a member that the format has.%s' % [path, _hint(path.get_slice(".", path.count(".")), form.unknown[path])])
	wrong.append_array(_wrong_words(known.words))
	wrong.append_array(_wrong_names())
	wrong.append_array(_wrong_days())
	if contents.get("files") is Array:
		wrong.append_array(_wrong_files())
	for text in wrong:
		_say_once(errors, "In ayr.json: %s" % text)


static func _say_once(texts: PackedStringArray, text: String) -> void:
	if text not in texts:
		texts.append(text)


## IDs and addresses that are there twice, or that lead nowhere.
func _wrong_names() -> PackedStringArray:
	var wrong: PackedStringArray = []
	for name: String in ["chapters", "previews", "boards", "achievements"]:
		var ids := _objects(contents.get(name)).map(func(one: Dictionary) -> Variant: return one.get("id"))
		for i in ids.size():
			if ids.find(ids[i]) < i:
				wrong.append('"%s" has the ID "%s" twice.' % [name, ids[i]])
	var chapters := _objects(contents.get("chapters"))
	var taken: Array = [contents.get("entry")] + chapters.map(func(one: Dictionary) -> Variant: return one.get("entry"))
	for preview in _objects(contents.get("previews")):
		if preview.get("continueAt") is String and not chapters.any(func(one: Dictionary) -> bool: return one.get("id") == preview.continueAt):
			wrong.append('The preview "%s" goes on at "%s", which isn\'t the ID of a chapter.' % [preview.get("id"), preview.continueAt])
		if preview.get("entry") in taken:
			wrong.append('The preview "%s" has the entry "%s", with which something else begins already.' % [preview.get("id"), preview.entry])
		taken.append(preview.get("entry"))
	return wrong


## Words that the format doesn't have. An addition has the domain of its inventor and a colon in front.
func _wrong_words(known: Dictionary) -> PackedStringArray:
	var wrong: PackedStringArray = []
	var access: Variant = contents.get("accessibility")
	var display: Variant = contents.get("display")
	var all := {
		"action": [contents.get("action")],
		"categories": _list(contents.get("categories")),
		"display.inputs": _list(display.get("inputs")) if display is Dictionary else [],
		"requires": _list(contents.get("requires")),
		"uses": _list(contents.get("uses")),
	}
	for name: String in known.access:
		all["accessibility." + name] = _list(access.get(name)) if access is Dictionary else []
	for place: String in all:
		var words: Array = known.access[place.get_slice(".", 1)] if place.begins_with("accessibility.") else known[place]
		for word: Variant in all[place]:
			if word is not String or ":" in word or word in words:
				continue
			var text := '"%s" has "%s", which isn\'t %s.' + _hint(word, words)
			if place.begins_with("accessibility."):
				# This vocabulary grows without the format.
				_say_once(warnings, "In ayr.json: " + text % [place, word, "in the vocabulary of schema.org, as far as this add-on knows it"])
			else:
				wrong.append(text % [place, word, "a word of the format"])
		if place.begins_with("accessibility.") and all[place].size() > 1 and ("none" in all[place] or "unknown" in all[place]):
			wrong.append('"%s" has "none" or "unknown" beside other words. They say that there is nothing else.' % place)
	for word: Variant in all.requires:
		if word in all.uses:
			wrong.append('"%s" is in "requires" and in "uses". It belongs into one of them.' % word)
	return wrong


## The word that somebody probably meant.
static func _hint(word: String, known: Array) -> String:
	var best := ""
	for other: String in known:
		if word.similarity(other) > maxf(0.6, word.similarity(best)):
			best = other
	return ' Did you mean "%s"?' % best if best else ""


func _wrong_days() -> PackedStringArray:
	var wrong: PackedStringArray = []
	var date := str(contents.get("date", ""))
	if contents.has("date") and not _is_day(date):
		wrong.append('"date" is "%s", which isn\'t a day of the calendar.' % date)
	var translations: Variant = contents.get("translations")
	var languages := [str(contents.get("language")).to_lower()]
	for language: String in (translations if translations is Dictionary else {}):
		if language.to_lower() in languages:
			wrong.append('"translations" has "%s", which is there already or is the main language.' % language)
		languages.append(language.to_lower())
	return wrong


## Godot itself prints a fault about a day such as 30 February.
static func _is_day(date: String) -> bool:
	var form := RegEx.create_from_string("^(?!0000)\\d{4}-(0[1-9]|1[0-2])-\\d{2}\\z")
	if not form.search(date):
		return false
	var first := Time.get_unix_time_from_datetime_string(date.left(8) + "01")
	return date == Time.get_date_string_from_unix_time(first + (int(date.right(2)) - 1) * 86400)


## Names of files that aren't in the work, and pages that aren't pages.
func _wrong_files() -> PackedStringArray:
	var wrong: PackedStringArray = []
	var types := {}
	for file in _objects(contents.files):
		types[file.get("path")] = file.get("type")
	for name in named_files():
		if not types.has(name):
			wrong.append('It names the file "%s", which isn\'t in "files".' % name)
	for one in [contents] + _objects(contents.get("chapters")) + _objects(contents.get("previews")):
		var page := str(one.get("entry")).get_slice("#", 0).get_slice("?", 0)
		if types.get(page) != "text/html":
			wrong.append('"%s" can\'t be opened. A game from Godot has one page, %s, and what is behind its "?" is for the game.' % [one.get("entry"), PAGE])
	for preview in _objects(contents.get("previews")):
		if not preview.has("files"):
			continue
		var page := str(preview.get("entry")).get_slice("#", 0).get_slice("?", 0)
		for name: Variant in _list(preview.files):
			if not types.has(name):
				wrong.append('The preview "%s" names the file "%s", which isn\'t in "files".' % [preview.get("id"), name])
		if page not in _list(preview.files):
			wrong.append('The files of the preview "%s" don\'t have %s, with which it begins.' % [preview.get("id"), page])
	return wrong


static func _known() -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string(KNOWN))


static func _setting(name: String) -> String:
	return str(ProjectSettings.get_setting(name, "")).strip_edges()


## The objects of a list. What isn't one is for the schema to say.
static func _objects(value: Variant) -> Array:
	return _list(value).filter(func(one: Variant) -> bool: return one is Dictionary)


static func _list(value: Variant) -> Array:
	return value if value is Array else []


## A copy with whole numbers as such. Godot reads every number of a JSON text as a fraction, and writes it like one.
static func _whole(value: Variant) -> Variant:
	if value is float and value == floorf(value) and absf(value) < 2 ** 53:
		return int(value)
	if value is Array:
		return value.map(_whole)
	if value is Dictionary:
		var copy := {}
		for name: Variant in value:
			copy[name] = _whole(value[name])
		return copy
	return value


static func _type_of(name: String) -> String:
	return {
		"html": "text/html", "js": "text/javascript", "json": "application/json", "txt": "text/plain", "md": "text/markdown",
		"vtt": "text/vtt", "css": "text/css", "wasm": "application/wasm", "pdf": "application/pdf",
		"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif", "svg": "image/svg+xml",
		"mp3": "audio/mpeg", "wav": "audio/wav", "ogg": "audio/ogg", "webm": "video/webm", "mp4": "video/mp4", "woff2": "font/woff2",
	}.get(name.get_extension().to_lower(), "application/octet-stream")


static func _sum(bytes: PackedByteArray) -> String:
	var hash := HashingContext.new()
	hash.start(HashingContext.HASH_SHA256)
	if bytes:
		hash.update(bytes)
	return hash.finish().hex_encode()


## A random UUID.
static func _new_id() -> String:
	var bytes := Crypto.new().generate_random_bytes(16)
	bytes[6] = bytes[6] & 0x0f | 0x40
	bytes[8] = bytes[8] & 0x3f | 0x80
	var text := bytes.hex_encode()
	return "-".join([text.substr(0, 8), text.substr(8, 4), text.substr(12, 4), text.substr(16, 4), text.substr(20)])


## The icon of the project, half as large as a cover, or null.
static func _icon() -> Image:
	var path := ResourceUID.ensure_path(_setting("application/config/icon"))
	var bytes := FileAccess.get_file_as_bytes(path) if path else PackedByteArray()
	var icon := Image.new()
	if path.get_extension() == "svg":
		icon.load_svg_from_buffer(bytes)
		if not icon.is_empty():
			icon.load_svg_from_buffer(bytes, COVER_SIZES[0] / 2.0 / maxi(icon.get_width(), icon.get_height()))
	elif path:
		icon = Image.load_from_file(path)
	if not icon or icon.is_empty():
		return null
	icon.convert(Image.FORMAT_RGBA8)
	var scale: float = COVER_SIZES[0] / 2.0 / maxi(icon.get_width(), icon.get_height())
	icon.resize(roundi(icon.get_width() * scale), roundi(icon.get_height() * scale), Image.INTERPOLATE_LANCZOS)
	return icon


## The icon on the background of the project, for a game that has no cover yet.
static func _draw_cover(icon: Image) -> Image:
	var cover := Image.create_empty(COVER_SIZES[0], COVER_SIZES[0], false, Image.FORMAT_RGBA8)
	var background: Color = ProjectSettings.get_setting("application/boot_splash/bg_color")
	cover.fill(Color(background, 1))
	if icon:
		cover.blend_rect(icon, Rect2i(Vector2i.ZERO, icon.get_size()), (cover.get_size() - icon.get_size()) / 2)
	return cover

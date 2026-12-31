@tool
extends RefCounted
## Tells what pictures and sounds say about the person behind them without showing it: a place, a name, the serial number of a
## device, the home folder of a computer. It takes nothing out, because somebody can want their name in there. The expressions
## and tables are in format.json and come from `ayrport check`. It reads PNG, JPEG, WebP, SVG, MP3, WAV and Ogg.

## A file this large is a recording. `ayrport check` still looks at it.
const LARGE := 32 * 1024 * 1024
## The notes of an Ogg stand in its first pages.
const PAGES := 64
## How many bytes a value of Exif has, by its type.
const SIZES := [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]
const PNG := [0x89, 0x50, 0x4e, 0x47]
## How many files one sentence names.
const MOST := 5

## Who ayr.json names. They aren't hidden.
var people: PackedStringArray = []

var _known: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://addons/ayrport/export/format.json")).hidden
var _forms: Dictionary[String, RegEx] = {}
## A letter, what is a value at all, what has no width, and a text in UTF-8 that was read byte by byte.
var _letter := RegEx.create_from_string("\\p{L}")
var _value := RegEx.create_from_string("[\\p{L}1-9]")
var _gap := RegEx.create_from_string("[\\p{C}\\s]+")
var _utf8 := RegEx.create_from_string("^(?:[\\x00-\\x7f]|[\\xc2-\\xdf][\\x80-\\xbf]|[\\xe0-\\xef][\\x80-\\xbf]{2}|[\\xf0-\\xf4][\\x80-\\xbf]{3})*+\\z")
var _markup := RegEx.create_from_string("<[^>]*>")
## The sentences, each with the files that it is about.
var _found: Dictionary[String, PackedStringArray] = {}
## What the file at hand says: a name and a text each.
var _tags: Array[PackedStringArray] = []


func _init() -> void:
	for name: String in _known.forms:
		_forms[name] = RegEx.create_from_string(_known.forms[name])


func search(path: String) -> void:
	if FileAccess.get_size(path) > LARGE:
		return
	var says := tell(path, FileAccess.get_file_as_bytes(path))
	if says:
		var files: PackedStringArray = _found.get(says, PackedStringArray())
		if path not in files:
			files.append(path)
		_found[says] = files


## A sentence for everything that was found. Many files often say the same.
func sentences() -> PackedStringArray:
	var all: PackedStringArray = []
	for says in _found:
		var files := _found[says]
		var names := ", ".join(files.slice(0, MOST))
		if files.size() > MOST:
			names += " and %d more" % (files.size() - MOST)
		all.append("%s: %s" % [names, says])
	return all


## What is hidden in a file, in the words of `ayrport check`, or nothing.
func tell(name: String, bytes: PackedByteArray) -> String:
	_read(name, bytes)
	var found: Dictionary[String, PackedStringArray] = {}
	var add := func(kind: String, value: String) -> void:
		var values: PackedStringArray = found.get(kind, PackedStringArray())
		if value not in values:
			values.append(value)
		found[kind] = values
	for tag in _tags:
		var value := _gap.sub(tag[1].left(1000), " ", true).strip_edges()
		if _forms.place.search(tag[0]) and _value.search(value):
			add.call("place", "")
		elif _forms.serial.search(tag[0]) and _value.search(value):
			add.call("serial", "")
		elif tag[0] == "MakerNote" and tag[1].length() > 100 and not tag[1].begins_with("Apple iOS") and not tag[1].begins_with("HDRP"):
			add.call("serial", "maker")
		elif _forms.name.search(tag[0]) and _letter.search(_forms.nobody.sub(value, "", true)) and not _is_known(value):
			add.call("name", value)
		var home := _forms.home.search(tag[1])
		if home:
			add.call("home", home.get_string())
	_tags.clear()
	var words: PackedStringArray = []
	if found.has("place"):
		words.append("a place")
	if found.has("name"):
		words.append("a name (%s)" % _few(found.name))
	if found.has("serial"):
		words.append("the serial number of a device" if "" in found.serial else "notes of the camera's maker, which often have its serial number")
	if found.has("home"):
		words.append("a folder on somebody's computer (%s)" % _few(found.home))
	if not words:
		return ""
	var last := words[-1]
	if words.size() > 1:
		last = ", ".join(words.slice(0, -1)) + (", and " if words.size() > 2 else " and ") + last
	return "Hidden in it: %s. Everybody who gets the file can read that." % last


func _few(values: PackedStringArray) -> String:
	var first := '"%s%s"' % [values[0].left(60), "…" if values[0].length() > 60 else ""]
	return first if values.size() == 1 else "%s and %d more" % [first, values.size() - 1]


## Whether ayr.json names somebody too, also as a part of a text such as "© 2026 Mara Example".
func _is_known(value: String) -> bool:
	for one in people:
		var texts := [one.to_lower(), value.to_lower()]
		if texts[0].length() > texts[1].length():
			texts.reverse()
		if texts[0] == texts[1] or texts[0].length() > 2 and texts[0] in texts[1]:
			return true
	return false


func _read(name: String, bytes: PackedByteArray) -> void:
	var start := _text(bytes.slice(0, 12))
	if start.begins_with("\u00ff\u00d8\u00ff"):
		_read_jpeg(bytes)
	elif bytes.slice(0, 4) == PackedByteArray(PNG):
		_read_png(bytes)
	elif start.begins_with("RIFF"):
		for part in _parts(bytes, 12, bytes.size()):
			_read_part(part[0], part[1])
	elif start.begins_with("OggS"):
		_read_ogg(bytes)
	elif start.begins_with("ID3") or name.get_extension().to_lower() == "mp3":
		_read_mp3(bytes)
	elif name.get_extension().to_lower() == "svg":
		_read_drawing(_text(bytes))


func _add(name: String, text: String) -> void:
	_tags.append(PackedStringArray([name, text]))


## Each byte as a character. Godot ends a text at a 0, so that becomes a 1, which nobody can see either.
func _text(bytes: PackedByteArray) -> String:
	var whole := bytes.duplicate()
	var at := whole.find(0)
	while at >= 0:
		whole[at] = 1
		at = whole.find(0, at + 1)
	return whole.get_string_from_ascii()


## A text from [method _text] in its real characters.
func _plain(text: String) -> String:
	if not _utf8.search(text):
		return text
	var bytes := PackedByteArray()
	bytes.resize(text.length())
	for i in text.length():
		bytes[i] = text.unicode_at(i)
	return bytes.get_string_from_utf8()


## A number in some bytes, or -1 behind their end.
func _number(bytes: PackedByteArray, at: int, size: int, little := false) -> int:
	if at < 0 or at + size > bytes.size():
		return -1
	var number := 0
	for i in size:
		number = number << 8 | bytes[at + (size - 1 - i if little else i)]
	return number


func _read_exif(bytes: PackedByteArray) -> void:
	var little := bytes.size() > 0 and bytes[0] == 0x49
	var lists := [_number(bytes, 4, 4, little)]
	# One list can name another, or itself.
	for i in 5:
		if i == lists.size():
			return
		for entry in mini(_number(bytes, lists[i], 2, little), 500):
			var at: int = lists[i] + 2 + 12 * entry
			var id := _number(bytes, at, 2, little)
			var value := _number(bytes, at + 8, 4, little)
			# The lists of what the camera and what the satellites said.
			if id in [0x8769, 0x8825]:
				lists.append(value)
			if value < 0 or not _known.exif.has(str(id)):
				continue
			var kind := _number(bytes, at + 2, 2, little)
			var size: int = _number(bytes, at + 4, 4, little) * (SIZES[kind] if kind < SIZES.size() else 0)
			if size > bytes.size():
				continue
			var start := value if size > 4 else at + 8
			var part := bytes.slice(start, start + size)
			var text := _text(part)
			if text.begins_with("UNICODE\u0001"):
				# Not every camera keeps to the order of the other numbers in the file.
				text = _wide(part.slice(8), true) + "\n" + _wide(part.slice(8), false)
			elif kind == 1:
				text = _wide(part, true)
			elif kind == 2:
				text = _plain(text)
			elif kind == 5:
				# A place in numbers is one when they aren't all 0. Each has another behind it that divides it.
				text = "numbers" if range(part.size()).any(func(n: int) -> bool: return n % 8 < 4 and part[n] != 0) else ""
			_add(_known.exif[str(id)], text)


## An XMP packet, or the notes of a program in a drawing.
func _read_properties(text: String) -> void:
	for part in _forms.property.search_all(text):
		var inside := _markup.sub(part.get_string(2) + part.get_string(3) + part.get_string(4), " ", true)
		_add(part.get_string(1).get_slice(":", 1), _plain(inside).xml_unescape())


func _read_xmp(text: String) -> void:
	_add("XMP", text)
	_read_properties(text)


## The notes of news agencies, which Photoshop puts beside its own.
func _read_press(bytes: PackedByteArray) -> void:
	var at := 0
	while _text(bytes.slice(at, at + 4)) == "8BIM":
		var id := _number(bytes, at + 4, 2)
		at += 6 + (maxi(_number(bytes, at + 6, 1), 0) + 2 & ~1)
		var size := _number(bytes, at, 4)
		if size < 0:
			return
		at += 4
		var end := mini(at + size, bytes.size())
		var note := at
		while id == 0x0404 and note + 5 <= end and bytes[note] == 0x1c:
			var next := note + 5 + _number(bytes, note + 3, 2)
			if next > end:
				break
			var name: String = _known.press.get(str(bytes[note + 2]), "")
			if bytes[note + 1] == 2 and name:
				_add(name, _plain(_text(bytes.slice(note + 5, next))))
			note = next
		at += size + (size & 1)


## Content Credentials (C2PA)
func _read_credentials(text: String) -> void:
	for part in _forms.person.search_all(text):
		_add("Author", _plain(part.get_string(1) + part.get_string(2)))


func _read_jpeg(bytes: PackedByteArray) -> void:
	var at := 2
	while _number(bytes, at, 1) == 0xff:
		var marker := _number(bytes, at + 1, 1)
		if marker == 0xff:
			at += 1
			continue
		# The picture itself begins, or something is broken.
		var size := _number(bytes, at + 2, 2)
		if marker == 0xda or size < 2:
			return
		var part := bytes.slice(at + 4, at + 2 + size)
		var start := _text(part.slice(0, 32))
		at += 2 + size
		if marker == 0xe1 and start.begins_with("Exif"):
			_read_exif(part.slice(6))
		elif marker == 0xe1 and start.begins_with("http://ns.adobe.com/x"):
			_read_xmp(_text(part))
		elif marker == 0xed and start.begins_with("Photoshop 3.0"):
			_read_press(part.slice(14))
		elif marker == 0xeb:
			_read_credentials(_text(part))
		elif marker == 0xfe or marker >= 0xe0 and marker <= 0xef:
			_add("Comment", _text(part))


func _read_png(bytes: PackedByteArray) -> void:
	var at := 8
	while true:
		var size := _number(bytes, at, 4)
		if size < 0:
			return
		var part := bytes.slice(at + 8, at + 8 + size)
		match _text(bytes.slice(at + 4, at + 8)):
			"eXIf": _read_exif(part)
			"caBX": _read_credentials(_text(part))
			"tEXt": _read_png_text(part, part.find(0) + 1, false)
			"zTXt": _read_png_text(part, part.find(0) + 2, true)
			# Behind the two bytes about the packing is a language, and the name in it.
			"iTXt": _read_png_text(part, part.find(0, part.find(0, part.find(0) + 3) + 1) + 1, _number(part, part.find(0) + 1, 1) == 1)
		at += 12 + size


func _read_png_text(part: PackedByteArray, start: int, is_packed: bool) -> void:
	var name := _text(part.slice(0, maxi(part.find(0), 0)))
	var inside := part.slice(start)
	if is_packed and inside:
		inside = inside.decompress_dynamic(LARGE, FileAccess.COMPRESSION_DEFLATE)
	var text := _text(inside)
	if name == "XML:com.adobe.xmp":
		_read_xmp(text)
	elif name.begins_with("Raw profile type "):
		# ImageMagick writes the notes of other formats as a name, a length and hexadecimal numbers.
		var raw := "".join(text.strip_edges().replace("\n", " ").split(" ", false).slice(2)).hex_decode()
		var begin := _text(raw.slice(0, 4))
		if begin == "Exif":
			_read_exif(raw.slice(6))
		elif begin == "8BIM":
			_read_press(raw)
		else:
			_read_xmp(_text(raw))
	else:
		_add(name, _plain(text))


## The parts of a WebP or a WAV, each with its name.
func _parts(bytes: PackedByteArray, at: int, end: int) -> Array[Array]:
	var parts: Array[Array] = []
	while at + 8 <= end:
		var size := _number(bytes, at + 4, 4, true)
		parts.append([_text(bytes.slice(at, at + 4)), bytes.slice(at + 8, mini(at + 8 + size, end))])
		at += 8 + size + (size & 1)
	return parts


func _read_part(type: String, part: PackedByteArray) -> void:
	match type:
		"EXIF": _read_exif(part.slice(6) if _text(part.slice(0, 4)) == "Exif" else part)
		"XMP ": _read_xmp(_text(part))
		"C2PA": _read_credentials(_text(part))
		# Of the notes in a WAV, Godot takes these into the game.
		"LIST" when _text(part.slice(0, 4)) == "INFO":
			for one in _parts(part, 4, part.size()):
				_add(one[0], _plain(_text(one[1]).get_slice("\u0001", 0)))


func _read_mp3(bytes: PackedByteArray) -> void:
	# The oldest kind stands at the end, with thirty characters for each.
	var last := bytes.slice(-128)
	if _text(last.slice(0, 3)) == "TAG":
		_add("Artist", _text(last.slice(33, 63)))
		_add("Comment", _text(last.slice(97, 127)))
	if _text(bytes.slice(0, 3)) != "ID3" or bytes.size() < 10:
		return
	var version := bytes[3]
	var frames := bytes.slice(10, 10 + _seven(bytes, 6))
	if bytes[5] & 0x80:
		# It has a 0 behind each 0xff, so that nothing looks like the start of a sound.
		var whole := PackedByteArray()
		var done := 0
		var at := frames.find(0xff)
		while at >= 0:
			whole.append_array(frames.slice(done, at + 1))
			done = at + (2 if _number(frames, at + 1, 1) == 0 else 1)
			at = frames.find(0xff, done)
		frames = whole + frames.slice(done)
	var short := 3 if version < 3 else 4
	var head := 6 if version < 3 else 10
	var from := 0
	if bytes[5] & 0x40 and version >= 3:
		from = _number(frames, 0, 4) + (4 if version == 3 else 0)
	while from >= 0 and from + head < frames.size() and frames[from]:
		var id := _text(frames.slice(from, from + short))
		var size := _seven(frames, from + 4) if version > 3 else _number(frames, from + short, short)
		var part := frames.slice(from + head, from + head + size)
		from += head + size
		if id in ["APIC", "PIC"]:
			_read_cover(part)
		elif id == "GEOB" and _text(part.slice(0, 20)).contains("application/c2pa"):
			_read_credentials(_text(part))
		elif id == "PRIV" and _text(part.slice(0, 3)) == "XMP":
			_read_xmp(_text(part))
		elif part and (id[0] == "T" or id.begins_with("COM") or id.begins_with("WXX")):
			var text := _id3_text(part)
			# A text of its own kind has its name in front of it.
			if id.begins_with("TXX") and "\u0001" in text:
				_add(text.get_slice("\u0001", 0), text.substr(text.find("\u0001") + 1))
			else:
				_add(id, text)


## A number with seven bits in a byte
func _seven(bytes: PackedByteArray, at: int) -> int:
	var number := maxi(_number(bytes, at, 4), 0)
	return (number & 0x7f) | (number >> 8 & 0x7f) << 7 | (number >> 16 & 0x7f) << 14 | (number >> 24 & 0x7f) << 21


## A text whose first byte says how it is written.
func _id3_text(part: PackedByteArray) -> String:
	if part[0] in [1, 2]:
		return _wide(part.slice(1), part[0] == 1 and _number(part, 1, 1) == 0xff)
	return _plain(_text(part.slice(1)))


## A text with two bytes for a character, as Windows writes it. A 0 becomes a 1, as in [method _text].
func _wide(bytes: PackedByteArray, little: bool) -> String:
	var text := ""
	for at in range(0, bytes.size() - 1, 2):
		var unit := _number(bytes, at, 2, little)
		if unit != 0xfeff:
			text += char(maxi(unit, 1))
	return text


## The picture on the cover of a sound is a file of its own, with notes of its own.
func _read_cover(part: PackedByteArray) -> void:
	# In front of it are its type and some words about it.
	var head := _text(part.slice(0, 2000))
	for start: String in ["\u00ff\u00d8\u00ff", "\u0089PNG", "RIFF"]:
		if start in head:
			_read("", part.slice(head.find(start)))
			return


func _read_ogg(bytes: PackedByteArray) -> void:
	# What a stream says goes over the borders of its pages.
	var inside := PackedByteArray()
	var at := 0
	for page in PAGES:
		if _text(bytes.slice(at, at + 4)) != "OggS" or at + 27 > bytes.size():
			break
		var lengths := bytes.slice(at + 27, at + 27 + bytes[at + 26])
		at += 27 + lengths.size()
		var size := 0
		for length in lengths:
			size += length
		inside.append_array(bytes.slice(at, at + size))
		at += size
	var text := _text(inside)
	for start: String in ["\u0003vorbis", "OpusTags", "\u0081theora"]:
		var from := text.find(start)
		if from < 0:
			continue
		from += start.length()
		from += 4 + _number(inside, from, 4, true)
		var count := _number(inside, from, 4, true)
		from += 4
		for i in count:
			var size := _number(inside, from, 4, true)
			if size < 0 or from + 4 + size > inside.size():
				break
			var note := text.substr(from + 4, size)
			from += 4 + size
			var name := note.get_slice("=", 0)
			var value := note.substr(name.length() + 1)
			if name.to_lower() == "metadata_block_picture":
				_read_cover(Marshalls.base64_to_raw(value))
			else:
				_add(name, _plain(value.left(4000)))


## What is written in the drawing itself shows, so it is nothing hidden.
func _read_drawing(text: String) -> void:
	_read_properties(text)
	for part in _forms.note.search_all(text):
		var value := part.get_string(2) + part.get_string(3)
		# A picture in it is long, and has no folder in its letters.
		if not value.begins_with("data:"):
			_add("note", _plain((part.get_string(1) + value + part.get_string(5)).left(4000)).xml_unescape())

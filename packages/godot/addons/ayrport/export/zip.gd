@tool
extends RefCounted
## Writes the ZIP of an .ayr file. The format allows one way to write it: no dates, no additions, the same bytes for the
## same files. Godot's own ZIPPacker writes others.

const MEDIA_TYPE := "application/vnd.ayrport.ayr+zip"
## The first of January 1980, as a ZIP counts days.
const DAY := 0x21
const DEFLATE := 8
const UTF8 := 0x0800

var _file: FileAccess
var _central: Array[PackedByteArray] = []


## Writes the file. `files` has the content of every file by its name. The contents list goes to the front.
func write(path: String, contents: PackedByteArray, files: Dictionary[String, PackedByteArray]) -> Error:
	_file = FileAccess.open(path, FileAccess.WRITE)
	if not _file:
		return FileAccess.get_open_error()
	_add("mimetype", MEDIA_TYPE.to_ascii_buffer(), false)
	_add("ayr.json", contents, false)
	for name in in_order(files.keys()):
		_add(name, files[name], not is_packed(name))
	var start := _file.get_position()
	for entry in _central:
		_file.store_buffer(entry)
	var size := _file.get_position() - start
	_file.store_32(0x06054b50)
	_put([[0, 2], [0, 2], [_central.size(), 2], [_central.size(), 2], [size, 4], [start, 4], [0, 2]])
	_file.flush()
	var error := _file.get_error()
	_file.close()
	return error


## The names in the order of their bytes.
static func in_order(names: Array) -> Array:
	var sorted := names.duplicate()
	sorted.sort_custom(func(a: String, b: String) -> bool:
		return a.to_utf8_buffer().hex_encode() < b.to_utf8_buffer().hex_encode())
	return sorted


## Whether the content is compressed already, so that a player can also send a part of it.
static func is_packed(name: String) -> bool:
	return name.get_extension().to_lower() in [
		"png", "jpg", "jpeg", "gif", "webp", "avif", "woff", "woff2",
		"mp3", "wav", "ogg", "oga", "opus", "m4a", "weba", "webm", "ogv", "mp4", "m4v",
	]


func _add(name: String, bytes: PackedByteArray, deflate: bool) -> void:
	# A gzip file is a head of 10 bytes, the compressed content, its CRC-32 and its length. A ZIP needs the middle and the sum.
	var gzip := bytes.compress(FileAccess.COMPRESSION_GZIP)
	var crc := 0 if bytes.is_empty() else gzip.decode_u32(gzip.size() - 8)
	var data := gzip.slice(10, -8)
	var method := DEFLATE
	if not deflate or data.size() >= bytes.size() * 0.98:
		data = bytes
		method = 0
	var title := name.to_utf8_buffer()
	var flags := 0 if title.size() == name.length() else UTF8
	var both := [
		[20, 2], [flags, 2], [method, 2], [0, 2], [DAY, 2],
		[crc, 4], [data.size(), 4], [bytes.size(), 4], [title.size(), 2], [0, 2],
	]
	var at := _file.get_position()
	_file.store_32(0x04034b50)
	_put(both)
	_file.store_buffer(title)
	_file.store_buffer(data)

	var entry := StreamPeerBuffer.new()
	entry.put_u32(0x02014b50)
	entry.put_u16(20)
	for field: Array in both:
		if field[1] == 2:
			entry.put_u16(field[0])
		else:
			entry.put_u32(field[0])
	# No comment, one disk, no attributes, and where the entry begins.
	for zero in 3:
		entry.put_u16(0)
	entry.put_u32(0)
	entry.put_u32(at)
	entry.put_data(title)
	_central.append(entry.data_array)


## Writes numbers, each with its width in bytes.
func _put(fields: Array) -> void:
	for field: Array in fields:
		if field[1] == 2:
			_file.store_16(field[0])
		else:
			_file.store_32(field[0])

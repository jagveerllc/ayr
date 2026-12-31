extends Node2D
## Does one thing for each key, and says what it sees in the details of `finished`.

const COUNT := "user://count.json"
const PHOTO := "user://photos/moon.bin"

var heard: PackedStringArray = []
var saves := 0
var frames := 0
var ticks := 0
var tone := AudioStreamPlayer.new()


func _ready() -> void:
	Ayrport.paused.connect(func() -> void: heard.append("paused"))
	Ayrport.resumed.connect(func() -> void: heard.append("resumed"))
	Ayrport.not_saved.connect(func(code: String) -> void: heard.append("not saved: " + code))
	Ayrport.saved.connect(func() -> void: saves += 1)
	Ayrport.closing.connect(func() -> void: write("user://last.txt", "bye"))
	var timer := Timer.new()
	timer.process_mode = PROCESS_MODE_ALWAYS
	timer.timeout.connect(func() -> void: ticks += 1)
	add_child(timer)
	timer.start(0.05)
	var hum := AudioStreamWAV.new()
	hum.format = AudioStreamWAV.FORMAT_8_BITS
	hum.mix_rate = 8000
	hum.loop_mode = AudioStreamWAV.LOOP_FORWARD
	hum.loop_end = 8000
	var wave := PackedByteArray()
	for i in 8000:
		wave.append(int(40 * sin(i * TAU * 440 / 8000)) & 0xff)
	hum.data = wave
	tone.stream = hum
	add_child(tone)
	var page := JavaScriptBridge.get_interface("window")
	# Only for the test that asks for it: the engine can't end while it holds something of the page here.
	if page and page.drawn != null:
		RenderingServer.frame_post_draw.connect(func() -> void: page.drawn = page.drawn + 1)
	if Ayrport.preview:
		Ayrport.finish("won", state())
	elif Ayrport.chapter == "ends":
		Ayrport.loading(0.5)
		await get_tree().create_timer(0.5).timeout
		get_tree().quit()
	elif Ayrport.chapter == "leaves":
		await get_tree().create_timer(0.3).timeout
		get_tree().quit()


func _process(_delta: float) -> void:
	frames += 1
	rotation += 0.01
	queue_redraw()


func _draw() -> void:
	draw_rect(Rect2(100, 100, 100, 100), Color.GOLD)


func _unhandled_key_input(event: InputEvent) -> void:
	if not event.is_pressed() or event.is_echo():
		return
	match OS.get_keycode_string(event.keycode):
		"C":
			write(COUNT, JSON.stringify({ "count": count() + 1 }))
			tell({})
		"P":
			DirAccess.make_dir_recursive_absolute(PHOTO.get_base_dir())
			var file := FileAccess.open(PHOTO, FileAccess.WRITE)
			file.store_buffer(PackedByteArray([0, 1, 254, 255]))
			tell({})
		"D":
			DirAccess.remove_absolute(COUNT)
			tell({})
		"B":
			if FileAccess.file_exists("user://large.txt"):
				DirAccess.remove_absolute("user://large.txt")
			else:
				write("user://large.txt", "large ".repeat(200_000))
			tell({})
		"V":
			# Large only on its way: what isn't text gets longer there.
			var video := PackedByteArray([0, 1, 254, 255])
			if not FileAccess.file_exists("user://video.bin"):
				video.resize(900 * 1024)
			FileAccess.open("user://video.bin", FileAccess.WRITE).store_buffer(video)
			tell({})
		"L":
			tell(state())
		"M":
			tone.play()
			tell({})
		"S":
			show_answers([await Ayrport.submit_score("points", 120), await Ayrport.my_score("points"), await Ayrport.top_scores("points")])
		"A":
			show_answers([await Ayrport.unlock("first"), await Ayrport.achievements(), await Ayrport.unlock("nothing")])
		"N":
			show_answers([await Ayrport.person_name()])
		"K":
			Ayrport.merge = merge
			tell({})
		"Q":
			write("user://last.txt", "quit")
			get_tree().quit()


func merge(files: Dictionary) -> bool:
	# As if it asked something.
	await get_tree().create_timer(1.5).timeout
	var other: int = JSON.parse_string(files["count.json"].get_string_from_utf8()).count
	write(COUNT, JSON.stringify({ "count": count() + other }))
	return true


func count() -> int:
	return JSON.parse_string(FileAccess.get_file_as_string(COUNT)).count if FileAccess.file_exists(COUNT) else 0


func write(path: String, text: String) -> void:
	FileAccess.open(path, FileAccess.WRITE).store_string(text)


func state() -> Dictionary:
	return {
		"count": count(),
		"early": get_node("/root/Early").found,
		"photo": Array(FileAccess.get_file_as_bytes(PHOTO)) if FileAccess.file_exists(PHOTO) else null,
		"last": FileAccess.get_file_as_string("user://last.txt"),
		"heard": heard,
		"saves": saves,
		"shift": Input.is_key_pressed(KEY_SHIFT),
		"model": $Model.find_child("Part") != null,
		"frames": frames,
		"ticks": ticks,
		"clock": Time.get_ticks_msec(),
		"locale": OS.get_locale(),
		"preview": Ayrport.preview,
		"chapter": Ayrport.chapter,
		"has_player": Ayrport.has_player,
		"reduced_motion": Ayrport.reduced_motion,
	}


func show_answers(answers: Array) -> void:
	tell({ "answers": answers.map(func(answer: Ayrport.Answer) -> Dictionary: return { "ok": answer.ok, "value": answer.value, "code": answer.code }) })


func tell(what: Dictionary) -> void:
	Ayrport.finish("completed", what)

extends Node
## Plays the levels one after the other: counts the goals and the time, and has the menu, the pause and what is kept.
##
## Everything in the group "goals" of a level has a signal [code]reached[/code]. A level is done when all of them were
## reached. The levels are [code]levels/level_1.tscn[/code], [code]level_2.tscn[/code] and so on: add one more, and it is
## played. A preview of ayr.json is a scene in [code]previews/[/code] with its ID as the name.

const LEVEL := "res://levels/level_%d.tscn"
const PREVIEW := "res://previews/%s.tscn"
const KEPT := "user://progress.cfg"

## The letters of look.tres, how large they are at least for the eye, and the room that the menu needs. See [method fit].
const LETTERS := 24.0
const READABLE := 16.0
const ROOM := Vector2(500, 360)

enum { MENU, PLAYING, PAUSED }

## The next level, the seconds of this game until then, and the fewest seconds of a whole game. 0 is none.
var next := 1
var seconds := 0.0
var best := 0.0

var state := MENU
var level: Node
var left := 0
## The seconds in this level.
var time := 0.0

@onready var count: Label = %Count
@onready var clock: Label = %Clock
@onready var menu: Control = %Menu
@onready var title: Label = %Title
@onready var text: Label = %Text
@onready var buttons: Container = %Buttons


func _ready() -> void:
	Ayrport.paused.connect(pause)
	%Pause.pressed.connect(pause)
	get_viewport().size_changed.connect(fit)
	fit()
	if Ayrport.preview:
		open(PREVIEW % Ayrport.preview)
		play()
		return
	read()
	open(LEVEL % next)
	show_start()


func _process(delta: float) -> void:
	if state != PLAYING:
		return
	time += delta
	clock.text = clock_of(time)
	if level.seconds:
		clock.text = clock_of(maxf(0, level.seconds - time))
		if time >= level.seconds:
			end(false)


func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed("pause"):
		return
	if state == PLAYING:
		pause()
	elif state == PAUSED:
		play()


## On a small screen, everything in the game gets smaller. Its words and buttons stay large enough to read, as far as they fit.
func fit() -> void:
	var room := get_viewport().get_visible_rect().size
	var shrunk := get_window().size.x / room.x / DisplayServer.screen_get_scale()
	var larger := maxf(1, minf(READABLE / LETTERS / shrunk, minf(room.x / ROOM.x, room.y / ROOM.y)))
	for part: Control in [%Edge, menu]:
		part.scale = Vector2.ONE * larger
	%Edge.size.x = room.x / larger
	menu.size = room / larger


## Puts a level on the screen. It stands still until [method play].
func open(path: String) -> void:
	if level:
		level.free()
	level = load(path).instantiate()
	add_child(level)
	get_tree().paused = true
	time = 0
	var goals := get_tree().get_nodes_in_group("goals")
	left = goals.size()
	for goal in goals:
		goal.reached.connect(reach)
	count.text = tr_n("%d left", "%d left", left) % left
	clock.text = clock_of(level.seconds)


func play() -> void:
	state = PLAYING
	menu.hide()
	get_tree().paused = false


func reach() -> void:
	left -= 1
	count.text = tr_n("%d left", "%d left", left) % left
	%Reached.play()
	if left == 0:
		end(true)


func end(won: bool) -> void:
	get_tree().paused = true
	if won:
		%Won.play()
	if Ayrport.preview:
		state = MENU
		show_menu(tr("Done!") if won else tr("Time is up"), clock_of(time), {})
		Ayrport.finish("won" if won else "lost")
		return
	if not won:
		show_menu(tr("Time is up"), "", { "Try again": again })
		Ayrport.finish("lost")
		return
	seconds += time
	next += 1
	if ResourceLoader.exists(LEVEL % next):
		keep()
		show_menu(tr("Done!"), clock_of(time), { "Next level": go_on })
		return
	if best == 0 or seconds < best:
		best = seconds
	show_menu(tr("The end"), "%s\n%s" % [tr("Your time: %s") % clock_of(seconds), tr("Your best: %s") % clock_of(best)],
			{ "Play again": start_over })
	Ayrport.submit_score("fastest", roundi(seconds * 1000))
	Ayrport.unlock("the-end")
	Ayrport.finish("won")
	next = 1
	seconds = 0
	keep()


func go_on() -> void:
	open(LEVEL % next)
	play()


func again() -> void:
	open(level.scene_file_path)
	play()


func start_over() -> void:
	next = 1
	seconds = 0
	keep()
	go_on()


func pause() -> void:
	if state != PLAYING:
		return
	get_tree().paused = true
	var ways := { "Go on": play, "Start this level again": again }
	if not Ayrport.preview:
		ways["Start over"] = start_over
	show_menu(tr("Paused"), "", ways)
	state = PAUSED


func show_start() -> void:
	var ways := { "Play": play }
	if next > 1:
		ways = { "Go on with level %d" % next: play, "Start over": start_over }
	show_menu(ProjectSettings.get_setting("application/config/name"),
			tr("Your best: %s") % clock_of(best) if best else tr(level.how), ways)


## Shows the menu with a button for each way on. The first one has the focus.
func show_menu(heading: String, words: String, ways: Dictionary) -> void:
	state = MENU
	title.text = heading
	text.text = words
	text.visible = words != ""
	for button in buttons.get_children():
		button.free()
	for name: String in ways:
		var button := Button.new()
		button.text = name
		button.custom_minimum_size = Vector2(280, 56)
		button.pressed.connect(ways[name])
		buttons.add_child(button)
	menu.show()
	if buttons.get_child_count():
		buttons.get_child(0).grab_focus()


## Whole minutes, seconds and tenths, such as 1:07.3.
func clock_of(of: float) -> String:
	return "%d:%04.1f" % [int(of / 60), fmod(floorf(of * 10) / 10, 60)]


## What a file in user:// has is kept by the player, and by the browser when there is none.
func keep() -> void:
	var file := ConfigFile.new()
	file.set_value("game", "next", next)
	file.set_value("game", "seconds", seconds)
	file.set_value("game", "best", best)
	file.save(KEPT)


## An older version of the game can have written the file, so each value is checked.
func read() -> void:
	var file := ConfigFile.new()
	if file.load(KEPT) != OK:
		return
	var value: Variant = file.get_value("game", "next", 1)
	if value is int and ResourceLoader.exists(LEVEL % value):
		next = value
	value = file.get_value("game", "seconds", 0.0)
	if value is float and value >= 0 and next > 1:
		seconds = value
	value = file.get_value("game", "best", 0.0)
	if value is float and value >= 0:
		best = value

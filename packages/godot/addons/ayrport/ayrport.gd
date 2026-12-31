extends Node
## Talks to the player of the .ayr file that this game is in.
##
## Most of it needs nothing from you. What the game writes to [code]user://[/code] is there again the next time, the game
## stands still while the player pauses it, and it is silent when the person turned the sound off. The player shows the game
## when its first scene is there.[br]
## [br]
## Everywhere else, such as in the editor or in an app, the same calls work and answer that there is no player.

## The player paused the game: the person looks away or opened the player's menu. No time passes for the game until
## [signal resumed]. You can open the menu of the game here.
signal paused
## The game goes on.
signal resumed
## The person leaves the game. What it writes to [code]user://[/code] now is still saved. A tab that is closed says
## nothing, so save when something happened and not only here.
signal closing
## The files in [code]user://[/code] are saved. After [signal not_saved] it says that it works again. It never comes in the
## editor, in other exports and in a preview, where nobody saves them.
signal saved
## The files in [code]user://[/code] couldn't be saved. [param code] is [code]too-large[/code] when they need more than
## 1 MiB, and otherwise why the player refused. The game can say so to the person.
signal not_saved(code: String)

## What the player answers.
class Answer:
	extends RefCounted
	## Whether the player did it.
	var ok := false
	## What was asked for, when [member ok] is true.
	var value: Variant
	## Why not, when [member ok] is false, such as [code]unavailable[/code] without a player or in a preview.
	var code := "unavailable"
	## The same for the person who makes the game.
	var message := ""
	signal _given

## The most that a save can have, in bytes.
const MOST_BYTES := 1024 * 1024
## How often it looks for new files, in milliseconds.
const PATIENCE := 1000
## How long it waits when the player couldn't save them.
const LATER := 5000
## What Godot itself writes to user://.
const NOT_KEPT := ["logs", "shader_cache"]
## Files that are never there, for when it isn't known what is saved. Then everything is sent again.
const NOTHING := { "": "" }

## The ID of the preview that this is, or an empty text. A preview starts right with its task, without a menu, and ends with
## [method finish]. To try one in the editor, give the game the argument [code]-- --preview=ID[/code].
var preview := ""
## The ID of the chapter that the person chose in the player, or an empty text.
var chapter := ""
## Whether the person wants less motion.
var reduced_motion := false
## Whether a player answers.
var has_player := false

## What to do when the game was also played in another window or on another device, and that saved too. The function gets the
## files of that save, a [Dictionary] of [PackedByteArray]s by their names in user://. It takes from them what should stay,
## such as the best scores, writes the game's own files and returns true. The game then goes on with those. It can wait, for
## example for an answer of the person, and nothing is saved until then. Without such a function, or when it returns false,
## the person is asked which of both to go on with.
var merge := Callable()

## The page around the game, or null outside of a browser and in other exports.
var _page: JavaScriptObject
var _listener: JavaScriptObject
var _answers: Dictionary[int, Answer] = {}
var _last_id := 0
var _is_loading := false
## The files as they were saved last, and a short form of them to see whether something is new.
var _kept := {}
var _seen := ""
var _next_look := 0
var _are_too_large := false


func _init() -> void:
	process_mode = PROCESS_MODE_ALWAYS
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--preview="):
			preview = argument.trim_prefix("--preview=")
	if OS.has_feature("web"):
		_page = JavaScriptBridge.get_interface("ayrportGodot")
	if not _page:
		return
	var state: Dictionary = JSON.parse_string(_page.state)
	preview = state.preview
	chapter = state.chapter
	reduced_motion = state.reduced_motion
	has_player = state.has_player
	_kept = state.files
	_listener = JavaScriptBridge.create_callback(_hear)
	_page.listen(_listener)


func _ready() -> void:
	set_process(_page != null and not preview)
	if not _page:
		return
	# This signal comes before a picture is drawn. A 3D scene is often only in the second one, and drawing that is the slowest
	# moment of the start, because the browser makes the shaders ready. So the third says that the second is there.
	for i in 3:
		await get_tree().process_frame
	if not _is_loading:
		_page.loading(1.0)


func _process(_delta: float) -> void:
	if Time.get_ticks_msec() >= _next_look:
		_look()


func _exit_tree() -> void:
	_look()


## For a game that goes on loading after its first scene: how much is there, from 0 to 1. Call it before the end of the
## first frame, for example in [method Node._ready]. The player shows the game with 1.
func loading(part: float) -> void:
	_is_loading = true
	if _page:
		_page.loading(clampf(part, 0, 1))


## A round, the game or a preview came to its end. [param result] is [code]won[/code], [code]lost[/code] or
## [code]completed[/code]. [param details] are for tests, and nobody else sees them.
func finish(result: String, details := {}) -> void:
	assert(result in ["won", "lost", "completed"], "The result of a game is won, lost or completed.")
	if _page:
		_page.finish(result, JSON.stringify(details))
	else:
		print("Ayrport: finished, %s %s" % [result, details])


## Sends a score to one of the [code]boards[/code] of ayr.json. The value has [code]best[/code], the best score of the
## person, and [code]improved[/code].
func submit_score(board: String, score: int) -> Answer:
	return await _ask("scores.submit", { "board": board, "score": score })


## The value has [code]best[/code] and [code]rank[/code] of the person. Each can be null.
func my_score(board: String) -> Answer:
	return await _ask("scores.mine", { "board": board })


## The value is a list of the best scores, each with [code]rank[/code], [code]name[/code] and [code]score[/code].
func top_scores(board: String) -> Answer:
	return await _ask("scores.top", { "board": board }, "entries")


## Unlocks one of the [code]achievements[/code] of ayr.json. It does no harm to unlock one again.
func unlock(id: String) -> Answer:
	return await _ask("achievements.unlock", { "id": id })


## The value is a list of what the person has unlocked, each with [code]id[/code] and [code]unlockedAt[/code].
func achievements() -> Answer:
	return await _ask("achievements.list", {}, "achievements")


## The value is the name that the person shows to this game, or null.
func person_name() -> Answer:
	return await _ask("person.get", {}, "name")


func _ask(request: String, about: Dictionary, member := "") -> Answer:
	var answer := Answer.new()
	if not _page:
		return answer
	_last_id += 1
	_answers[_last_id] = answer
	_page.ask(_last_id, request, JSON.stringify(about))
	await answer._given
	if answer.ok and member:
		answer.value = answer.value[member]
	return answer


## Hears what the page says.
func _hear(said: Array) -> void:
	match said[0]:
		"paused":
			_look()
			paused.emit()
			_look()
		"resumed":
			resumed.emit()
		"closing":
			closing.emit()
			_look()
		"saved":
			_are_too_large = false
			saved.emit()
		"not saved":
			if said[1] == "too-large":
				_refuse()
				return
			# Nothing is forgotten: it is sent again later.
			_kept = NOTHING
			_seen = ""
			_next_look = Time.get_ticks_msec() + LATER
			not_saved.emit(said[1])
		"other":
			var files := _contents(JSON.parse_string(said[1]))
			var is_merged: bool = merge.is_valid() and await merge.call(files)
			_look()
			_page.settle(is_merged)
		"answer":
			var id := int(said[1])
			var answer := _answers[id]
			_answers.erase(id)
			var given: Dictionary = JSON.parse_string(said[2])
			answer.ok = given.ok
			answer.value = given.get("value")
			answer.code = given.get("code", "")
			answer.message = given.get("message", "")
			answer._given.emit()


## Saves the files of user:// when one of them changed.
func _look() -> void:
	if not _page or preview:
		return
	_next_look = Time.get_ticks_msec() + PATIENCE
	var paths := _paths("user://")
	var size := 0
	var newest := 0
	var seen := ""
	for path in paths:
		var changed := FileAccess.get_modified_time(path)
		newest = maxi(newest, changed)
		size += FileAccess.get_size(path)
		seen += "%s %d %d\n" % [path, changed, FileAccess.get_size(path)]
	# The time of a file has whole seconds, so one that is this new can change again without another time.
	if seen == _seen and newest < int(Time.get_unix_time_from_system()) - 1:
		return
	_seen = seen
	if size > MOST_BYTES:
		_refuse()
		return
	var files := {}
	for path in paths:
		files[path.trim_prefix("user://")] = _content(path)
	if files == _kept:
		return
	_kept = files
	_page.save(JSON.stringify(files))


## They are sent again when they changed, and the game hears of it once.
func _refuse() -> void:
	_kept = NOTHING
	if _are_too_large:
		return
	_are_too_large = true
	push_warning("The files in user:// need more than 1 MiB together, so none of them is saved any more. What isn't text needs a third more than its size.")
	not_saved.emit("too-large")


func _paths(folder: String) -> PackedStringArray:
	var paths: PackedStringArray = []
	for name in DirAccess.get_files_at(folder):
		paths.append(folder.path_join(name))
	for name in DirAccess.get_directories_at(folder):
		if folder != "user://" or name not in NOT_KEPT:
			paths.append_array(_paths(folder.path_join(name)))
	return paths


## The other way round from [method _content], for all files of a save.
func _contents(kept: Dictionary) -> Dictionary:
	var files := {}
	for name: String in kept:
		files[name] = kept[name].to_utf8_buffer() if kept[name] is String else Marshalls.base64_to_raw(kept[name].base64)
	return files


## A text as it is, and anything else in Base64.
func _content(path: String) -> Variant:
	var bytes := FileAccess.get_file_as_bytes(path)
	if not 0 in bytes:
		var text := bytes.get_string_from_utf8()
		if text.to_utf8_buffer() == bytes:
			return text
	return { "base64": Marshalls.raw_to_base64(bytes) }

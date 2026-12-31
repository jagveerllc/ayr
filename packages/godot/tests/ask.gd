extends SceneTree
## Asks the parts of the export what they think of some files and lists, for checks.test.mjs:
## `godot --script ask.gd -- <questions> <answers>`.

const Form := preload("res://addons/ayrport/export/form.gd")
const Work := preload("res://addons/ayrport/export/work.gd")
const Secrets := preload("res://addons/ayrport/export/secrets.gd")
const Hidden := preload("res://addons/ayrport/export/hidden.gd")
const KNOWN := "res://addons/ayrport/export/format.json"


func _init() -> void:
	var given := OS.get_cmdline_user_args()
	var questions: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(given[0]))
	var answers := { "files": {}, "lists": [], "works": [], "media": [] }
	for path: String in questions.files:
		var secrets := Secrets.new()
		secrets.search(path)
		answers.files[path] = secrets.found
	var schema: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(KNOWN)).schema
	for list: Variant in questions.lists:
		var form := Form.new(schema)
		form.check(schema, list)
		answers.lists.append({ "wrong": form.wrong, "unknown": form.unknown.keys() })
	for list: Dictionary in questions.works:
		var work := Work.new()
		work.contents = list
		work.check_form()
		answers.works.append(work.errors)
	for media: Dictionary in questions.media:
		var hidden := Hidden.new()
		hidden.people = media.people
		answers.media.append(hidden.tell(media.name, FileAccess.get_file_as_bytes("res://" + media.file)))
	FileAccess.open(given[1], FileAccess.WRITE).store_string(JSON.stringify(answers))
	quit()

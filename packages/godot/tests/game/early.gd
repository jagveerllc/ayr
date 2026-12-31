extends Node
## Comes before the add-on's own autoload, and finds the saved files all the same.

var found := FileAccess.get_file_as_string("user://count.json")

// Everything the app says besides index.html. To translate it, change both, start.json and the texts of ayr.json.
export const WORDS = {
  packed: (count, all) => `${count} of ${all} packed`,
  done: 'Everything is packed.',
  add: (group) => `Add to ${group}`,
  remove: (item) => `Remove ${item}`,
  removed: (item) => `${item} is off the list.`,
  saved: 'Saved',
  merged: 'Saved, together with the changes from another window',
  unsaved: 'Your list can’t be saved here.',
  failed: 'Not saved yet. The next change tries again.',
};

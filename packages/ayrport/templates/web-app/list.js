// The list, without a page: what is on it, and how two versions of it become one.
//
// It is an object with an entry for each item: { group, name, packed, removed, changed }. An item that was taken off stays
// there with `removed`, so that another window, which still has it, doesn't bring it back.

export function firstList({ groups }) {
  const list = {};
  for (const { id, items } of groups)
    items.forEach((name, i) => {
      list[`${id}-${i}`] = { group: id, name, packed: false, removed: false, changed: 0 };
    });
  return list;
}

/** What a save has, or `null` when it isn't a list. An older version of the app can have written it. */
export function readList(data) {
  if (!data || typeof data.list !== 'object' || !data.list) return null;
  const list = {};
  for (const [id, item] of Object.entries(data.list))
    if (typeof item?.name === 'string' && typeof item.group === 'string')
      list[id] = {
        group: item.group,
        name: item.name,
        packed: item.packed === true,
        removed: item.removed === true,
        changed: Number(item.changed) || 0,
      };
  return list;
}

/** Two windows changed the list. The later change of each item counts. */
export function merge(ours, theirs) {
  const list = { ...theirs };
  for (const [id, item] of Object.entries(ours))
    if (!list[id] || item.changed >= list[id].changed) list[id] = item;
  return list;
}

export const itemsOf = (list, group) =>
  Object.entries(list).filter(([, item]) => !item.removed && item.group === group);

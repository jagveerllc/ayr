// The rules of story.json: what a story needs so that a person can read it, and which places in it there are.

/** What keeps the story from being read, for the person who writes it, or `null`. */
export function faultOf(story) {
  if (!Array.isArray(story?.scenes) || !story.scenes.length) return 'It has no scenes.';
  const ids = new Set();
  for (const { id, text } of story.scenes) {
    if (ids.has(id)) return `Two scenes have the id "${id}".`;
    if (!id || !Array.isArray(text))
      return `The scene "${id}" needs an id, and its text as a list.`;
    ids.add(id);
  }
  if (!ids.has(story.start)) return `It starts with "${story.start}", and there is no such scene.`;
  for (const { id, next, choices = [] } of story.scenes)
    for (const to of [next, ...choices.map((choice) => choice.next)])
      if (to !== undefined && !ids.has(to))
        return `The scene "${id}" goes on with "${to}", and there is no such scene.`;
  return null;
}

/** The scenes from one to another, each the next of the one before. None when there is no such way. */
export function scenesBetween(story, from, to) {
  const scenes = new Map(story.scenes.map((scene) => [scene.id, scene]));
  const found = [];
  for (
    let scene = scenes.get(from);
    scene && !found.includes(scene);
    scene = scenes.get(scene.next)
  ) {
    found.push(scene);
    if (scene.id === to) return found;
  }
  return to ? [] : found;
}

const isIdList = (value, most) =>
  Array.isArray(value) && value.length <= most && value.every((id) => typeof id === 'string');

/**
 * The place that a save holds, as far as this version of the story has it. Another version can have written it. Gives `null`
 * when nothing of it is left. `moved` says that it is only close to where the person was.
 */
export function placeIn(story, data) {
  const scenes = new Map(story.scenes.map((scene) => [scene.id, scene]));
  const scene = scenes.get(data?.sceneId);
  if (!scene || !isPath(scenes, scene, data)) {
    const near = scene ?? story.scenes.find((one) => (one.chapterId ?? one.id) === data?.chapterId);
    return near
      ? { sceneId: near.id, history: [], choiceIds: [], inspected: [], moved: true }
      : null;
  }
  const { history = [], choiceIds = [], inspected, offsetSeconds, paragraphId } = data;
  return {
    sceneId: scene.id,
    history: [...history],
    choiceIds: [...choiceIds],
    inspected: isIdList(inspected, 16)
      ? inspected.filter((id) => scene.hotspots?.some((point) => point.id === id))
      : [],
    revealed: data.revealed === true,
    offsetSeconds: offsetSeconds > 0 && offsetSeconds < scene.durationSeconds ? offsetSeconds : 0,
    paragraphId,
  };
}

/** Whether these scenes and choices lead to this scene. */
function isPath(scenes, scene, { history = [], choiceIds = [] }) {
  if (!isIdList(history, scenes.size) || !isIdList(choiceIds, history.length)) return false;
  let made = 0;
  for (const [i, id] of history.entries()) {
    const step = scenes.get(id);
    const choice = step?.choices?.find((one) => one.id === choiceIds[made]);
    if (step?.choices) made++;
    if ((step?.choices ? choice?.next : step?.next) !== (history[i + 1] ?? scene.id)) return false;
  }
  return made === choiceIds.length;
}

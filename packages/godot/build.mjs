// Puts into the add-on what other packages have: the SDK that goes into every game, and the form and the words of the
// contents list, for the export to check. Neither is in git.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { FORMS, NAMES } from '../file/dist/secrets.js';
import { ACCESS, ACTIONS, CATEGORIES, FEATURES, INPUTS, SERVICES } from '../file/dist/words.js';

const at = (path) => new URL(path, import.meta.url);

copyFileSync(at('../sdk/dist/ayrport.js'), at('addons/ayrport/page/ayrport.js'));

/** An expression as Godot takes it, where `$` is also in front of a last line break. There, `\z` is only the end. */
const inGodot = ({ source, flags }) =>
  (flags.includes('i') ? '(?i)' : '') + source.replace(/(?<!\\|\[[^\]]*)\$/g, '\\z');

const schema = JSON.parse(readFileSync(at('../../spec/ayr.schema.json'), 'utf8'));
const known = {
  format: schema.properties.format.const,
  schema,
  secrets: {
    names: NAMES.map(({ kind, name, sentence, byName }) => ({
      kind,
      form: inGodot(name),
      says: sentence,
      byName,
    })),
    forms: FORMS.map(({ kind, form, what, files, byName }) => ({
      kind,
      form: inGodot(form),
      says: what,
      files: files && inGodot(files),
      byName,
    })),
  },
  words: {
    action: ACTIONS,
    categories: CATEGORIES,
    'display.inputs': INPUTS,
    requires: [...FEATURES, ...SERVICES],
    uses: [...FEATURES, ...SERVICES],
    access: ACCESS,
  },
};
writeFileSync(at('addons/ayrport/export/format.json'), `${JSON.stringify(known)}\n`);

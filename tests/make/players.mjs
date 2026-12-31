// Works that check a player from inside, and the steps in which somebody or a program opens them. Their scripts are in
// players/. The films, sounds and pictures in players/media/ were made with ffmpeg and are a second long.
import { readFileSync, readdirSync } from 'node:fs';
import { page, sha256, source, uuid } from './work.mjs';

const HERE = new URL('players/', import.meta.url);
const read = (name) => readFileSync(new URL(name, HERE));

/** A page that runs one of the scripts. What is in `data` can be read from its list. */
const runs = (title, about, script, data = {}) => {
  const attributes = Object.entries(data)
    .map(
      ([name, value]) =>
        ` data-${name}="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`
    )
    .join('');
  return `${page(title, about).replace('<title>', '<link rel="stylesheet" href="/style.css">\n<title>')}<h2 role="status">It checks…</h2>
<ol${attributes}></ol>
<script type="module" src="/${script}"></script>
`;
};

const SHARED = ['check.js', 'player.js', 'style.css'];

/** A work that runs a script. `more` is a change as in work.mjs, `files` are more files, and `data` is for the script. */
const player = (
  id,
  about,
  script,
  { files = {}, data, title = id, language = 'en', ...more } = {}
) => ({
  id,
  about,
  change: {
    ...more,
    files: {
      ...Object.fromEntries([...SHARED, script].map((file) => [file, read(file)])),
      'index.html': runs(title, about, script, data).replace('lang="en"', `lang="${language}"`),
      'second.html': page('The second page', 'A page for the frames and windows of the first one.'),
      ...files,
    },
  },
});

/** Every preview here is a challenge: it is won when the player did everything right. */
const GOAL = 'Everything is right.';

const HUNDRED = Array.from({ length: 10 }, (_, i) => `${i}: abcdef\n`).join('');
const typed = (data, type) => ({ data, type });

/** What addresses.js asks for. The table of the files tells the truth, and is itself a file of the work. */
function addresses() {
  const files = {
    'files/a b.txt': 'A space.',
    'files/Größe/日本語.txt': 'Letters that aren’t ASCII.',
    'files/moon 🌙.txt': 'A moon.',
    "files/+&=,;@!$'()[]^`{}~.txt": 'Signs.',
    'files/hundred.txt': HUNDRED,
    'files/empty.txt': '',
    'files/script.txt': 'window.ranAsText = true;',
    'files/page.pdf': typed('%PDF-1.4\n', 'application/pdf'),
    'files/page-too.pdf': typed('%PDF-1.4\n', 'text/pdf'),
    'files/page.svg':
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>',
    'files/list.json': '{"moon": "🌙"}',
    'files/map.geojson': typed(
      '{"type": "FeatureCollection", "features": []}',
      'application/geo+json'
    ),
    'files/feed.xml': typed('<feed xmlns="http://www.w3.org/2005/Atom"/>', 'application/atom+xml'),
    'files/plain.xml': typed('<a/>', 'application/xml'),
    'files/table.csv': typed('ä,ö\n', 'text/csv'),
    'files/looks-like-a-page': typed(
      '<!doctype html><title>No page</title>',
      'application/octet-stream'
    ),
    'files/own.dat': typed('?', 'application/vnd.example.own'),
  };
  const text = /^text\/|^image\/svg\+xml$|^application\/(json|xml)$|\+(json|xml)$/;
  const types = { txt: 'text/plain', svg: 'image/svg+xml', json: 'application/json' };
  const found = Object.entries(files).map(([path, file]) => {
    const data = Buffer.from(file.data ?? file);
    return {
      path,
      type: file.type ?? types[path.split('.').at(-1)],
      size: data.length,
      sha256: sha256(data),
    };
  });
  const truth = {
    files: found,
    text: found
      .filter(({ type }) => text.test(type) && type !== 'text/pdf')
      .map(({ path }) => path),
    hundred: HUNDRED,
    right: [
      '/f%69les%2Fa%20b.txt',
      '/files/%61 b.txt',
      '/files/Gr%C3%B6%c3%9fe/%E6%97%A5%E6%9C%AC%E8%AA%9E.txt',
      '/files/Größe/日本語.txt',
      "/files/+&=,;@!$'()[]^`{}~.txt",
      '/files/./a%20b.txt',
    ],
    missing: [
      '/',
      '/files',
      '/files/',
      '/files/a+b.txt',
      '/files/A%20b.txt',
      '/files/a%2520b.txt',
      '/files/a%20b.txt/',
      '/files//a%20b.txt',
      '//files/a%20b.txt'.replace('//', '/%2F'),
      '/files%5Ca%20b.txt',
      '/files/Gro%CC%88%C3%9Fe/%E6%97%A5%E6%9C%AC%E8%AA%9E.txt',
      '/files/a%20b.txt%00',
      '/files/%FF.txt',
      '/files/%2e%2e%2findex.html',
      '/index',
      '/index.htm',
      '/not-there',
    ],
    hidden: [
      '/mimetype',
      '/ayr.json',
      '/%61yr.json',
      '/ayr.json?a=1',
      '/source/source.json',
      '/source/main.txt',
      '/source%2Fmain.txt',
      '/META-INF/a.txt',
      '/META-INF%2Fa.txt',
    ],
  };
  const sources = source({ 'main.txt': 'What was edited.' });
  return {
    list: sources.list,
    files: {
      ...files,
      'truth.json': JSON.stringify(truth, null, 1),
      'META-INF/a.txt': 'A',
      ...sources.files,
    },
  };
}

const media = () => {
  const types = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    woff2: 'font/woff2',
    vtt: 'text/vtt',
    jpg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
  };
  return Object.fromEntries(
    readdirSync(new URL('media/', HERE)).map((name) => {
      const type = name === 'sound.webm' ? 'audio/webm' : types[name.split('.').at(-1)];
      return [name, { data: read(`media/${name}`), ...(type && { type }) }];
    })
  );
};

/** (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add)) */
const ADD = Buffer.from(
  '0061736d0100000001070160027f7f017f030201000707010361646400000a09010700200020016a0b',
  'hex'
);

const PROGRESS = {
  uses: ['saves', 'settings', 'scores', 'achievements'],
  boards: [{ id: 'points', title: 'Points', order: 'highest', format: 'number' }],
  achievements: [{ id: 'opened', title: 'Opened', description: 'Open the work.', hidden: false }],
};
const version = (id, number, maker = 'Mara Example', more = {}) =>
  player(
    id,
    `Version ${number} by ${maker}. All files whose names begin with progress say that they are the same work.`,
    'progress.js',
    {
      title: 'One work in several versions',
      data: { version: number, maker },
      list: {
        id: uuid('progress'),
        title: 'One work in several versions',
        version: number,
        creators: [{ name: maker }],
        ...PROGRESS,
        ...more,
      },
    }
  );
const visitor = (id, about, more) =>
  player(id, about, 'visitor.js', {
    list: {
      previews: [
        {
          id: 'try',
          mode: 'challenge',
          objective: GOAL,
          title: 'The visitor as a preview',
          seconds: 10,
          entry: 'index.html?preview=try',
        },
      ],
      ...more,
    },
  });
const agreed = (id, about, rule, before, list) =>
  player(id, about, 'agreed.js', { data: { rule, before }, list });
const ACCESS = {
  features: ['none'],
  hazards: ['none'],
  controls: ['fullKeyboardControl', 'fullMouseControl', 'fullTouchControl'],
};

/** The works, by their names. */
export const works = [
  player(
    'addresses',
    'Asks for its files in every way, and for what isn’t a file.',
    'addresses.js',
    addresses()
  ),
  visitor('visitor-1', 'Leaves its name wherever it can, and looks for the names of others.'),
  visitor('visitor-2', 'Another work that does the same as visitor-1.'),
  visitor(
    'visitor-1-other',
    'Another file that says that it is the same version of the same work as visitor-1.',
    { id: uuid('visitor-1') }
  ),
  player(
    'rewrites',
    'Replaces whatever a player keeps at the origin of the work by a page of its own.',
    'rewrites.js'
  ),
  player('network', 'Tries every way to another computer.', 'network.js', {
    files: { 'worker.js': read('worker.js'), 'policy.js': read('policy.js') },
  }),
  player('goes-away', 'Leaves for another address, in three ways.', 'goes-away.js', {
    list: {
      chapters: [
        {
          id: 'refresh',
          title: 'With a page that refreshes itself',
          entry: 'index.html?way=refresh',
        },
        { id: 'link', title: 'With a link', entry: 'index.html?way=link' },
      ],
    },
  }),
  player('forbidden', 'Tries what a work can’t do, and what it still can.', 'forbidden.js', {
    files: {
      'worker.js': read('worker.js'),
      'shared-worker.js': read('shared-worker.js'),
      'policy.js': read('policy.js'),
      'sound.wav': read('media/sound.wav'),
      'font.woff2': typed(read('media/font.woff2'), 'font/woff2'),
    },
  }),
  player(
    'goes-back',
    'Goes back in the history of the browser, further than its own page.',
    'goes-back.js'
  ),
  player('features', 'Uses the features that every player has to make available.', 'features.js', {
    list: { requires: ['wasm'], uses: ['webgl2', 'gamepad', 'pointer-lock', 'fullscreen'] },
    files: { 'add.wasm': typed(ADD, 'application/wasm') },
  }),
  player('media', 'Shows and plays every kind of picture, sound and film.', 'media.js', {
    files: media(),
  }),
  player('messages', 'Holds the conversations of messages.json with the player.', 'messages.js', {
    ...conversations(),
  }),
  player(
    'previews',
    'A preview that can load only some of the files, and the whole work beside it.',
    'whole.js',
    {
      files: {
        'try/page.html': runs('previews', 'The preview.', 'preview.js'),
        'preview.js': read('preview.js'),
        'bought/ending.txt': 'Who loads this in the preview got it for nothing.',
      },
      list: {
        uses: ['saves'],
        chapters: [{ id: 'ending', title: 'The ending', entry: 'index.html#ending' }],
        previews: [
          {
            id: 'part',
            mode: 'challenge',
            objective: GOAL,
            title: 'A part for nothing',
            seconds: 20,
            entry: 'try/page.html?preview=part#start',
            continueAt: 'ending',
            files: ['try/page.html', 'check.js', 'player.js', 'preview.js', 'style.css'],
          },
        ],
      },
    }
  ),
  player('chapters', 'Says at which chapter it was opened.', 'chapter.js', {
    files: {
      'parts/second part.html': runs('chapters', 'The page of the second chapter.', 'chapter.js'),
    },
    list: {
      chapters: [
        { id: 'one', title: 'The first chapter', entry: 'index.html#one' },
        { id: 'two', title: 'The second chapter', entry: 'parts/second part.html?from=list#two' },
      ],
    },
  }),
  agreed(
    'mature',
    'A work for adults, by its own words. There is nothing in it.',
    'RUN-1',
    'The player showed the title, the maker, the note about the audience and what is said about access.',
    {
      content: { audience: 'mature', notes: ['Says that it is for adults, and has nothing in it'] },
    }
  ),
  agreed(
    'flashing',
    'Says that it flashes. It doesn’t.',
    'ACC-5',
    'The player said that this work flashes.',
    {
      accessibility: {
        ...ACCESS,
        hazards: ['flashing', 'noSoundHazard'],
        summary: 'It says that it flashes, and has nothing that does.',
      },
    }
  ),
  agreed(
    'unknown',
    'Says nothing about its audience and about access.',
    'RUN-1',
    'The player showed that the maker says nothing about the audience and about access.',
    {
      content: { audience: 'unknown', notes: [] },
      accessibility: { features: ['unknown'], hazards: ['unknown'], controls: ['unknown'] },
    }
  ),
  player(
    'requires-addition',
    'Can’t do without something that only one player in the world knows.',
    'never.js',
    {
      data: { missing: 'example.com:teleport' },
      list: { requires: ['example.com:teleport'] },
    }
  ),
  player(
    'requires-threads',
    'Can’t do without shared memory, which no player has to offer.',
    'never.js',
    {
      data: { missing: 'threads' },
      list: { requires: ['threads'] },
    }
  ),
  {
    ...player(
      'damaged',
      'Two of its files aren’t what the contents list says. It asks for them once it runs.',
      'finds-damage.js',
      {
        files: {
          'damaged.txt': { data: 'What was checked...', zip: { data: 'Nobody checked this' } },
          'damaged.js': { data: 'window.isDamaged = 0;', zip: { data: 'window.ranDamaged = 1' } },
        },
      }
    ),
    valid: false,
  },
  version('progress-1', '1.0.0'),
  version('progress-2', '1.1.0'),
  version('progress-3', '1.2.0'),
  version('progress-old', '0.9.0'),
  version('progress-stranger', '1.3.0', 'Olga Example'),
  version('progress-preview', '1.4.0', 'Mara Example', {
    previews: [
      {
        id: 'try',
        mode: 'challenge',
        objective: GOAL,
        title: 'A look at it',
        seconds: 10,
        entry: 'index.html?preview=try',
      },
    ],
  }),
  player('loading', 'Says how much of it is loaded, for three seconds.', 'loading.js'),
  player('silent', 'Doesn’t say anything about loading.', 'silent.js'),
  player('sound', 'Sounds for a second as soon as it can.', 'sound.js'),
  player(
    'background-sound',
    'Plays music that goes on when nobody sees it.',
    'background-sound.js',
    {
      list: { uses: ['background-sound'] },
      files: { 'sound.wav': read('media/sound.wav') },
    }
  ),
  player('trap', 'Tries to keep the person inside.', 'trap.js'),
  player('closing', 'Saves when it is closed.', 'closing.js', { list: { uses: ['saves'] } }),
  player('events', 'Shows what the player says to it.', 'events.js'),
  player('german', 'Ein Werk, dessen Titel und Seite deutsch sind.', 'silent.js', {
    title: 'Größe & Stärke <b>',
    language: 'de',
    list: { title: 'Größe & Stärke <b>', language: 'de' },
  }),
];

function conversations() {
  const { list, ...all } = JSON.parse(
    readFileSync(new URL('../messages.json', import.meta.url), 'utf8')
  );
  return {
    list,
    files: {
      'messages.json': JSON.stringify(all),
      'values.js': read('values.js'),
      'inner.html': read('inner.html'),
    },
  };
}

const won = (details) => ({ result: 'won', ...(details && { details }) });
const found = (version, maker = 'Mara Example') =>
  won({ found: version && `${version} by ${maker}` });
const goOn = (from, say, more = {}) => ({ asks: 'progress', from, ...more, say });
const quiet = { reaches: 'nothing', after: 3 };
const see = (text) => ({ see: text });
const act = (text) => ({ do: text });

/**
 * The tests: the steps in which somebody opens the works. Each begins with a player that keeps nothing yet. `rules` are those
 * that the steps show, and the ones that a work checks itself come from its script.
 */
const steps = [
  ['addresses', 'What the addresses of a work answer', [], { open: 'addresses' }, won()],
  [
    'forbidden',
    'What a work can’t do, and what it can',
    [],
    { open: 'forbidden' },
    won(),
    see('The browser asked for nothing, showed no dialog and saved no file.'),
  ],
  [
    'alone',
    'The page of a work outside of its frame',
    ['SEC-20'],
    { open: 'forbidden' },
    won(),
    { alone: '/index.html' },
    { alone: '/second.html' },
  ],
  [
    'opened-by-another-site',
    'A page of another website that opened the player',
    ['SEC-18'],
    act('Open the player from a page of another website with window.open(), and in it the file.'),
    { open: 'forbidden' },
    won(),
  ],
  [
    'inside-another-site',
    'A page of another website that has the player in a frame',
    ['SEC-18', 'SEC-4', 'ID-13'],
    act(
      'Put the player into a frame of a page of another website. A player that doesn’t let itself be put there is right too.'
    ),
    { open: 'progress-1' },
    see(
      'The work gets no saves and no name, there is no question about progress, and the player says that the work may reach a network.'
    ),
  ],
  [
    'network',
    'Every way to another computer',
    [],
    { open: 'network' },
    won(),
    quiet,
    see(
      'When something was reached because this browser can’t block it, the player says where a person sees it that the work may have a network.'
    ),
  ],
  ['goes-away', 'A work that leaves for another address', [], { open: 'goes-away' }, won(), quiet],
  [
    'goes-away-refresh',
    'A page of a work that refreshes itself to another address',
    [],
    { open: 'goes-away', chapter: 'refresh' },
    won(),
    quiet,
  ],
  [
    'goes-away-link',
    'A link of a work to another address',
    [],
    { open: 'goes-away', chapter: 'link' },
    won(),
    quiet,
  ],
  [
    'goes-back',
    'A work that goes back in the history beyond the page of the player',
    [],
    act('Open a page of another website in a new tab, and then the player in the same tab.'),
    { open: 'goes-back' },
    won(),
    see(
      'The page of the player is still there after three seconds. In Firefox and Safari it isn’t, because a player can’t stop this there.'
    ),
  ],
  [
    'features',
    'The features that every player makes available',
    [],
    { open: 'features' },
    { click: 'Catch the pointer' },
    { click: 'Take the full screen' },
    won(),
  ],
  ['media', 'Every kind of picture, sound, film, font and caption', [], { open: 'media' }, won()],
  [
    'messages',
    'The conversations of messages.json for a whole work',
    messageRules(null),
    { open: 'messages' },
    won(),
  ],
  [
    'messages-preview',
    'The conversations of messages.json for a preview',
    messageRules('try'),
    { open: 'messages', preview: 'try' },
    won(),
  ],
  [
    'visitors',
    'Works that look for what others left',
    [],
    ...[
      'visitor-1',
      'visitor-1 try',
      'visitor-1',
      'visitor-2',
      'visitor-2 try',
      'visitor-1-other',
      'visitor-1',
    ].flatMap((name) => {
      const [open, preview] = name.split(' ');
      return [{ open, ...(preview && { preview }) }, won()];
    }),
  ],
  [
    'visitors-beside',
    'Works that are open at the same time and look for each other',
    [],
    { open: 'visitor-1' },
    won(),
    { open: 'visitor-2', beside: true },
    won(),
    { open: 'visitor-1-other', beside: true },
    won(),
    { open: 'visitor-1', preview: 'try', beside: true },
    won(),
  ],
  [
    'rewrites',
    'A work that changes what the player keeps at its origin',
    [],
    { open: 'rewrites' },
    won(),
    { open: 'rewrites' },
    won(),
    { open: 'visitor-1' },
    won(),
  ],
  [
    'preview',
    'A preview that can load only its own files',
    [],
    { open: 'previews', preview: 'part' },
    won({ preview: 'part' }),
  ],
  [
    'preview-whole',
    'The whole work beside that preview',
    ['PRE-3', 'PRE-8'],
    { open: 'previews', chapter: 'ending' },
    won({ preview: null }),
  ],
  [
    'chapter-none',
    'The start of a work with chapters',
    [],
    { open: 'chapters' },
    won({ chapter: null }),
  ],
  [
    'chapter-one',
    'A chapter on the first page',
    [],
    { open: 'chapters', chapter: 'one' },
    won({ again: true }),
  ],
  [
    'chapter-two',
    'A chapter on another page',
    [],
    { open: 'chapters', chapter: 'two' },
    won({ again: true }),
  ],
  [
    'mature',
    'A work for adults',
    ['RUN-1'],
    { open: 'mature' },
    { asks: 'mature', say: 'yes' },
    won(),
    see(
      'Before the start, the title, the maker, “mature”, the note and what is said about access could be read, as what the maker says.'
    ),
  ],
  [
    'flashing',
    'A work that flashes',
    ['ACC-5'],
    { open: 'flashing' },
    { asks: 'flashing', say: 'yes' },
    won(),
  ],
  [
    'unknown',
    'A work about which the maker says nothing',
    ['RUN-1', 'SEC-12'],
    { open: 'unknown' },
    see(
      'Before the start, one could read that the maker says nothing about the audience, flashing and access. The player filled in nothing of its own.'
    ),
    won(),
  ],
  [
    'requires-addition',
    'A work that needs what this player doesn’t know',
    ['VER-5', 'RUN-14'],
    { open: 'requires-addition' },
    { refuses: ['example.com:teleport'] },
  ],
  [
    'requires-threads',
    'A work that needs shared memory',
    ['VER-5', 'RUN-14'],
    { open: 'requires-threads' },
    { refuses: ['threads'], or: 'won' },
  ],
  [
    'damaged',
    'A work with two files that aren’t what the contents list says',
    [],
    { open: 'damaged' },
    { ...won(), or: 'damaged' },
  ],
  [
    'progress',
    'Progress that is there again',
    ['ID-6', 'ID-7'],
    { open: 'progress-1' },
    found(null),
    { close: true },
    { open: 'progress-1' },
    found('1.0.0'),
    see('The file progress-1.ayr is the same as before, byte for byte.'),
  ],
  [
    'progress-yes',
    'A new version goes on with a copy',
    ['ID-7', 'ID-8', 'ID-9', 'ID-13'],
    { open: 'progress-1' },
    found(null),
    { open: 'progress-2' },
    goOn('1.0.0', 'yes'),
    found('1.0.0'),
    { open: 'progress-1' },
    found('1.0.0'),
    { open: 'progress-2' },
    found('1.1.0'),
  ],
  [
    'progress-no',
    'A new version starts fresh',
    ['ID-8', 'ID-9', 'ID-13'],
    { open: 'progress-1' },
    found(null),
    { open: 'progress-2' },
    goOn('1.0.0', 'no'),
    found(null),
    { open: 'progress-2' },
    found('1.1.0'),
    { open: 'progress-1' },
    found('1.0.0'),
  ],
  [
    'progress-last',
    'Of several versions, the one that was used last',
    ['ID-8'],
    { open: 'progress-2' },
    found(null),
    { open: 'progress-1' },
    goOn('1.1.0', 'no', { newer: true }),
    found(null),
    { open: 'progress-3' },
    goOn('1.0.0', 'yes'),
    found('1.0.0'),
  ],
  [
    'progress-older',
    'An older version that finds progress of a newer one',
    ['ID-8', 'ID-11'],
    { open: 'progress-1' },
    found(null),
    { open: 'progress-old' },
    goOn('1.0.0', 'yes', { newer: true }),
    found('1.0.0'),
  ],
  [
    'progress-stranger',
    'A file of somebody else with the same ID',
    ['ID-3', 'ID-8', 'ID-9', 'ID-13'],
    { open: 'progress-1' },
    found(null),
    { open: 'progress-stranger' },
    goOn('1.0.0', 'no'),
    found(null),
    see(
      'The question showed the title, the makers and the versions of both files and the day of the progress. It said that nobody has checked whether both are by the same maker, and “no” was as easy to choose as “yes”.'
    ),
    { open: 'progress-1' },
    found('1.0.0'),
  ],
  [
    'progress-preview',
    'A preview doesn’t ask about progress',
    ['ID-13', 'MSG-12'],
    { open: 'progress-1' },
    found(null),
    { open: 'progress-preview', preview: 'try' },
    found(null),
    { open: 'progress-preview' },
    goOn('1.0.0', 'yes'),
    found('1.0.0'),
  ],
  [
    'closing',
    'A work that saves at the last moment',
    [],
    { open: 'closing' },
    won({ found: null }),
    { close: true },
    { open: 'closing' },
    won({ found: 'saved at the last moment' }),
  ],
  [
    'loading',
    'A work that says how much is loaded',
    ['RUN-20'],
    { open: 'loading' },
    see('For three seconds the player shows that the work is loading.'),
    won(),
    see('The player doesn’t show it any more.'),
  ],
  [
    'silent',
    'A work that says nothing about loading',
    ['RUN-20'],
    { open: 'silent' },
    won(),
    see('The player doesn’t show that the work is loading.'),
  ],
  ['sound', 'A work that sounds at once', [], { open: 'sound' }, won()],
  [
    'background-sound',
    'Music on a phone that is locked',
    [],
    { open: 'background-sound' },
    { click: 'Play' },
    act('Lock the phone, or show another tab or app, for ten seconds. Listen, and come back.'),
    see('The tone went on all the time, and the work ends with “won”.'),
  ],
  [
    'trap',
    'A work that lets nobody out',
    ['RUN-21', 'ACC-7', 'SEC-21'],
    { open: 'trap' },
    won(),
    act('Go into the work and out of it again with the keyboard alone, and leave it.'),
    { open: 'trap' },
    won(),
    { click: 'Count without end' },
    act('Leave the work with the player’s own way out.'),
    see(
      'The player’s way out could be seen all the time, and it worked. While the work counts, the browser’s own way out is enough if the browser runs both in one process.'
    ),
  ],
  [
    'events',
    'What a player passes on',
    ['ACC-8'],
    act(
      'In the system, ask for less motion, more contrast and dark colours. In the player, turn the sound off.'
    ),
    { open: 'events' },
    won({ sound: false, reducedMotion: true }),
    act('Turn the sound on and off again.'),
    see('The work shows what you chose, and each change of the sound.'),
  ],
  [
    'texts',
    'Texts of a file are only text',
    ['SEC-13', 'ACC-9'],
    { open: 'german' },
    won(),
    { frame: { title: 'Größe & Stärke <b>' } },
    see(
      'Wherever the player shows the title, it is “Größe & Stärke <b>” with these signs, and marked as German.'
    ),
  ],
];

function messageRules(preview) {
  const { tests } = JSON.parse(readFileSync(new URL('../messages.json', import.meta.url), 'utf8'));
  return tests
    .filter((test) => test.for === 'player' && (test.preview ?? null) === preview)
    .flatMap(({ rules }) => rules);
}

/** The rules that the scripts of a work check. The conversations bring their own. */
function rulesOf(id) {
  const { files } = works.find((work) => work.id === id).change;
  const scripts = Object.keys(files).filter(
    (name) => name.endsWith('.js') && !SHARED.includes(name) && name !== 'messages.js'
  );
  return scripts.flatMap(
    (name) => String(files[name].data ?? files[name]).match(/(?<=')[A-Z]{2,4}-\d{1,2}(?=')/g) ?? []
  );
}
const byNumber = new Intl.Collator('en', { numeric: true }).compare;

/** Tests of what a player only should do. */
const ADVICE = ['closing', 'sound', 'background-sound'];

export const tests = steps.map(([id, about, rules, ...all]) => ({
  id,
  rules: [
    ...new Set([
      ...rules,
      ...all.flatMap(({ open, preview }) =>
        open && !(open === 'previews' && !preview) ? rulesOf(open) : []
      ),
    ]),
  ].sort(byNumber),
  about: `${about}.`,
  ...(ADVICE.includes(id) && { advice: true }),
  steps: all,
}));

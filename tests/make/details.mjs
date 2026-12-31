// Files for SEC-23: pictures, sounds, films and drawings that say more than they show. make.py in details/ made them.
//
// `hidden` is what a tool finds in each: `place`, `name` (of a person), `serial` (of a device) and `home` (the path of a home folder).
import { readFileSync } from 'node:fs';
import { right } from './container.mjs';
import { source } from './work.mjs';

const read = (name) => readFileSync(new URL(`details/${name}`, import.meta.url));

/** What Inkscape writes into a drawing. */
const DRAWING = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
 xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
 xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"
 viewBox="0 0 120 80" sodipodi:docname="trip.svg" inkscape:export-filename="/home/janeexample/Desktop/trip.png">
 <metadata><rdf:RDF><cc:Work rdf:about=""><dc:creator><cc:Agent><dc:title>Jane Example</dc:title></cc:Agent></dc:creator></cc:Work></rdf:RDF></metadata>
 <title>A house</title>
 <path d="M20 70V40l40-30 40 30v30z"/>
</svg>
`;

/** One file in a work, with what it is about and what is hidden in it. */
const hides = (id, about, name, type, data, hidden) =>
  right(
    `sec-23-${id}`,
    ['SEC-23'],
    about,
    { files: { [name]: { data, type, list: { description: 'An example' } } } },
    hidden.length ? { advice: true, hidden: { [name]: hidden } } : { hidden: {} }
  );

const JPEG = 'image/jpeg';

export const details = [
  hides(
    'jpeg-exif',
    'A photo says in Exif where it was taken, who took it and the serial number of the camera, and that it lies on its side.',
    'media/photo.jpg',
    JPEG,
    read('exif.jpg'),
    ['place', 'name', 'serial']
  ),
  hides(
    'jpeg-xmp',
    'A photo says the same in XMP, with the folder of the file that it was made from.',
    'media/photo.jpg',
    JPEG,
    read('xmp.jpg'),
    ['place', 'name', 'serial', 'home']
  ),
  hides(
    'jpeg-iptc',
    'A photo of the press says in its IPTC fields who took it, and in which city.',
    'media/photo.jpg',
    JPEG,
    read('iptc.jpg'),
    ['place', 'name']
  ),
  hides(
    'png',
    'A PNG has a place in Exif, and an author and a folder in texts.',
    'media/picture.png',
    'image/png',
    read('texts.png'),
    ['place', 'name', 'home']
  ),
  hides(
    'webp',
    'A WebP says in Exif where it was taken, who took it and the serial number of the camera.',
    'media/picture.webp',
    'image/webp',
    read('exif.webp'),
    ['place', 'name', 'serial']
  ),
  hides(
    'avif',
    'An AVIF says in Exif where it was taken, who took it and the serial number of the camera.',
    'media/picture.avif',
    'image/avif',
    read('exif.avif'),
    ['place', 'name', 'serial']
  ),
  hides(
    'gif',
    'A GIF has a comment with a name and a folder of Windows.',
    'media/picture.gif',
    'image/gif',
    read('comment.gif'),
    ['name', 'home']
  ),
  hides(
    'svg',
    'A drawing has the name of who drew it, and the folder that it was exported to.',
    'media/drawing.svg',
    'image/svg+xml',
    DRAWING,
    ['name', 'home']
  ),
  hides(
    'mp3',
    'An MP3 has a name and a folder in its ID3 tag.',
    'media/voice.mp3',
    'audio/mpeg',
    read('tags.mp3'),
    ['name', 'home']
  ),
  hides(
    'wav',
    'A WAV has a name and a folder in its list of facts.',
    'media/voice.wav',
    'audio/wav',
    read('info.wav'),
    ['name', 'home']
  ),
  hides(
    'ogg',
    'A sound in Ogg has a name and a place in its comments.',
    'media/voice.ogg',
    'audio/ogg',
    read('comments.ogg'),
    ['place', 'name']
  ),
  hides(
    'mp4',
    'A film in MP4 has a name and a place in its user data, after the film.',
    'media/film.mp4',
    'video/mp4',
    read('place.mp4'),
    ['place', 'name']
  ),
  hides(
    'mp4-phone',
    'A film in MP4 has a name and a place in the form that phones write, before the film.',
    'media/film.mp4',
    'video/mp4',
    read('phone.mp4'),
    ['place', 'name']
  ),
  hides(
    'webm',
    'A film in WebM has a name and a folder in its tags.',
    'media/film.webm',
    'video/webm',
    read('tags.webm'),
    ['name', 'home']
  ),
  right(
    'sec-23-source',
    ['SEC-23'],
    'The photo with a place, a name and a serial number is in the source.',
    source({ 'photo.jpg': read('exif.jpg') }),
    { advice: true, hidden: { 'source/photo.jpg': ['place', 'name', 'serial'] } }
  ),
  hides(
    'nothing',
    'A photo says how to turn it, its colours, the kind of camera, and that an AI model made it. Nobody would hide that.',
    'media/photo.jpg',
    JPEG,
    read('nothing.jpg'),
    []
  ),
  hides(
    'creator',
    'The name in the photo is the one that ayr.json gives as the creator, so it isn’t hidden.',
    'media/photo.jpg',
    JPEG,
    read('creator.jpg'),
    []
  ),
];

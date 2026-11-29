/*
 * Release lookups shaped like MusicBrainz's answer to
 * /ws/2/release/<id>?inc=recordings+artist-credits+labels+artist-rels+place-rels+url-rels+release-groups+genres+release-group-level-rels+recording-level-rels
 * cut down to what the record page reads. The facts follow the real Rumours (US 1977) and Random
 * Access Memories (Germany 2013) pressings; the ids are made up.
 */
const artist = (name) => ({ id: `a-${name.toLowerCase().replace(/\W+/g, '-')}`, name });
const credit = (type, name, attributes = []) => ({ type, 'target-type': 'artist', artist: artist(name), attributes });
const place = (type, name) => ({ type, 'target-type': 'place', place: { id: `p-${name.length}`, name }, attributes: [] });
const url = (type, resource) => ({ type, 'target-type': 'url', url: { resource } });
const track = (number, title, seconds, relations = []) => ({
  number, title, length: seconds == null ? null : seconds * 1000, recording: { title, length: seconds == null ? null : seconds * 1000, relations },
});

function rumours(id = 'rel-rumours') {
  return {
    id,
    title: 'Rumours',
    status: 'Official',
    date: '1977-02-04',
    country: 'US',
    barcode: '',
    disambiguation: '',
    'label-info': [{ 'catalog-number': 'BSK 3010', label: { name: 'Warner Bros. Records' } }],
    'cover-art-archive': { count: 9, front: true, back: true },
    genres: [{ name: 'rock', count: 3 }],
    relations: [
      credit('producer', 'Ken Caillat'),
      credit('producer', 'Richard Dashut'),
      credit('producer', 'Fleetwood Mac'),
      place('recorded at', 'Zellerbach Auditorium'),
      credit('engineer', 'Ken Caillat'),
      credit('mastering', 'Ken Perry'),
      credit('photography', 'Herbert Worthington'),
      url('discogs', 'https://www.discogs.com/release/1873013'),
    ],
    'release-group': {
      id: 'rg-rumours',
      title: 'Rumours',
      'first-release-date': '1977-02-04',
      genres: [{ name: 'soft rock', count: 9 }, { name: 'rock', count: 12 }, { name: 'pop rock', count: 6 }],
      relations: [url('wikidata', 'https://www.wikidata.org/wiki/Q207000'), url('discogs', 'https://www.discogs.com/master/43345')],
    },
    media: [{
      position: 1,
      format: '12" Vinyl',
      title: '',
      tracks: [
        track('ONE 1', 'Second Hand News', 163),
        track('ONE 2', 'Dreams', 254, [credit('vocal', 'Stevie Nicks', ['lead vocals'])]),
        track('ONE 3', 'Never Going Back Again', 122),
        track('ONE 4', 'Don’t Stop', 191),
        track('ONE 5', 'Go Your Own Way', 218, [credit('instrument', 'Lindsey Buckingham', ['guitar'])]),
        track('ONE 6', 'Songbird', 200),
        track('TWO 1', 'The Chain', 268, [credit('instrument', 'John McVie', ['bass guitar'])]),
        track('TWO 2', 'You Make Loving Fun', 211),
        track('TWO 3', 'I Don’t Want to Know', 191),
        track('TWO 4', 'Oh Daddy', 234),
        track('TWO 5', 'Gold Dust Woman', 291),
      ],
    }],
  };
}

function randomAccessMemories(id = 'rel-ram') {
  const side = (letter, titles) => titles.map(([title, seconds], i) => track(`${letter}${i + 1}`, title, seconds));
  return {
    id,
    title: 'Random Access Memories',
    status: 'Official',
    date: '2013-05-17',
    country: 'DE',
    barcode: '888837168618',
    disambiguation: '',
    'label-info': [{ 'catalog-number': '88883716861', label: { name: 'Columbia' } }],
    relations: [
      credit('producer', 'Thomas Bangalter'),
      credit('producer', 'Guy-Manuel de Homem-Christo'),
      credit('producer', 'Daft Punk', ['executive']),
      credit('mix', 'Mick Guzauski'),
    ],
    'release-group': { id: 'rg-ram', title: 'Random Access Memories', genres: [{ name: 'disco', count: 8 }], relations: [] },
    media: [
      { position: 1, format: '12" Vinyl', tracks: [...side('A', [['Give Life Back to Music', 274], ['The Game of Love', 321], ['Giorgio by Moroder', 544]]), ...side('B', [['Within', 228], ['Instant Crush', 337], ['Lose Yourself to Dance', 353]])] },
      { position: 2, format: '12" Vinyl', tracks: [...side('C', [['Touch', 498], ['Get Lucky', 367], ['Beyond', 290]]), ...side('D', [['Motherboard', 341], ['Fragments of Time', 279], ['Doin’ It Right', 251], ['Contact', 381]])] },
    ],
  };
}

module.exports = { rumours, randomAccessMemories };

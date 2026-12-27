/*
 * A cassette's look: a tall case with the cover on its card, and the tape that goes in it.
 * - drawCase() makes the case, for the cover grid, the record page and Random's box.
 * - drawTape() makes the tape, with its title on the label and two reels that turn.
 * - drawPlayer() makes the player it drops into on Random.
 * The case and the tape take their color from --album, the cover's main color, or --label until that is known.
 * The .tape rules in css/styles.css do the rest. Loaded as a plain script in the browser
 * (window.Alexandria.cassette).
 */
(function (root) {
  'use strict';

  const el = (className, ...children) => {
    const node = document.createElement('div');
    node.className = className;
    node.append(...children);
    return node;
  };

  const text = (tag, className, words) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = words;
    return node;
  };

  // The front of a case for { title, artist }: its spine, `cover`, an element that fills the card's
  // width, and their names under it.
  function drawCase({ title = '', artist = '' }, cover) {
    return el('tape-case', el('tape-spine'),
      el('tape-card', cover, el('tape-band', text('b', '', title), text('span', '', artist))));
  }

  // The shell, 400 by 254. Every id in a page has to differ, so each drawing numbers its own.
  let drawn = 0;
  const wound = (x, r) => [[r, '#2b211d', 'none'], [r - 3, 'none', '#4a3a33'], [r - 8, 'none', '#3a2d28']]
    .map(([radius, fill, stroke]) => `<circle cx="${x}" cy="137" r="${radius}" fill="${fill}" stroke="${stroke}"/>`).join('');
  const screw = ([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#98a2b5"/><path d="M${x - 3} ${y}h6M${x} ${y - 3}v6" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/>`;

  function shell() {
    drawn += 1;
    const [body, glass] = [`tape-body-${drawn}`, `tape-glass-${drawn}`];
    const box = document.createElement('template');
    box.innerHTML = `<svg viewBox="0 0 400 254" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="${body}" x2="0" y2="1"><stop stop-color="#f7f9fc"/><stop offset=".12" stop-color="#e4e8f0"/><stop offset="1" stop-color="#c6cddb"/></linearGradient>
        <clipPath id="${glass}"><rect x="122" y="112" width="156" height="50" rx="8"/></clipPath>
      </defs>
      <rect x="1" y="1" width="398" height="252" rx="16" fill="url(#${body})" stroke="#000" stroke-opacity=".2" stroke-width="1.5"/>
      <path d="M78 253 92 204H308L322 253Z" fill="#d3d9e5" stroke="#000" stroke-opacity=".13" stroke-width="1.5"/>
      ${[[18, 18], [382, 18], [18, 236], [382, 236], [200, 222]].map(screw).join('')}
      <circle cx="118" cy="234" r="8" fill="#0d1018"/><circle cx="282" cy="234" r="8" fill="#0d1018"/>
      <rect x="32" y="24" width="336" height="168" rx="9" fill="#fbfaf6"/>
      <path class="tape-ink" d="M32 98H368V183a9 9 0 0 1-9 9H41a9 9 0 0 1-9-9Z"/>
      <rect class="tape-ink" x="32" y="92" width="336" height="4" opacity=".55"/>
      <rect x="100" y="106" width="200" height="62" rx="31" fill="#12151f"/>
      <g clip-path="url(#${glass})"><rect x="122" y="112" width="156" height="50" fill="#5b6273"/>${wound(142, 52)}${wound(258, 34)}<path d="M122 112h156v14L122 150Z" fill="#fff" opacity=".1"/></g>
    </svg>`;
    return box.content.firstElementChild;
  }

  // A reel is its own small picture over the shell, so turning it paints nothing again.
  function reel(side) {
    const node = el(`tape-reel ${side}`);
    const teeth = [12, 72, 132, 192, 252, 312].map((angle) => `<rect x="16" width="6" height="9" fill="#1a1e29" transform="rotate(${angle} 19 19)"/>`).join('');
    node.innerHTML = `<svg viewBox="0 0 38 38" aria-hidden="true" focusable="false"><circle cx="19" cy="19" r="19" fill="#f4f5f8"/>${teeth}<circle cx="19" cy="19" r="9.5" fill="#1a1e29"/></svg>`;
    return node;
  }

  const LONG = 24; // letters in a title that fit on one line of the label

  // The tape of { title, artist, year }. `still` keeps its reels from turning.
  function drawTape({ title = '', artist = '', year = null }, { still = false } = {}) {
    return el(`tape${still ? ' still' : ''}`, shell(), reel('left'), reel('right'),
      text('span', 'tape-side', 'A'),
      el(`tape-words${title.length > LONG ? ' long' : ''}`, text('b', '', title), text('span', '', [artist, year].filter(Boolean).join(' · '))));
  }

  const picture = (className, svg) => {
    const node = el(className);
    node.innerHTML = `<svg viewBox="0 0 400 290" aria-hidden="true" focusable="false">${svg}</svg>`;
    return node;
  };

  // A key on the player, 46 by 28, with its sign drawn around its middle.
  const key = (x, name, sign) => `<g class="player-key ${name}"><rect x="${x}" y="238" width="46" height="28" rx="5" fill="url(#player-key)" stroke="#000" stroke-opacity=".3"/><path d="${sign}" transform="translate(${x + 23} 252)" fill="#2a3040"/></g>`;

  /*
   * A pocket cassette player, 400 by 290, in two pictures: { back, front }. The tape goes between them,
   * in through the slot along the top, and shows through the window in the door.
   */
  function drawPlayer() {
    const back = picture('player back', `
      <path d="M34 2H366a32 32 0 0 1 32 32V150H2V34A32 32 0 0 1 34 2Z" fill="#16203f"/>
      <rect x="16" y="9" width="368" height="260" rx="14" fill="#090c17"/>
      <path d="M34 3.5H366" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/>`);
    const front = picture('player front', `
      <defs>
        <linearGradient id="player-door" x2="0" y2="1"><stop stop-color="#4f7bff"/><stop offset=".1" stop-color="#2f59e6"/><stop offset="1" stop-color="#1c3cae"/></linearGradient>
        <linearGradient id="player-metal" x2="0" y2="1"><stop stop-color="#f3f5f9"/><stop offset=".5" stop-color="#d0d6e2"/><stop offset="1" stop-color="#a5aec0"/></linearGradient>
        <linearGradient id="player-key" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#c3cad8"/></linearGradient>
      </defs>
      <path fill-rule="evenodd" d="M24 16H376a24 24 0 0 1 24 24V218H0V40A24 24 0 0 1 24 16ZM56 34a14 14 0 0 0-14 14V184a14 14 0 0 0 14 14H344a14 14 0 0 0 14-14V48a14 14 0 0 0-14-14Z" fill="url(#player-door)"/>
      <path d="M0 214H400V264a26 26 0 0 1-26 26H26A26 26 0 0 1 0 264Z" fill="url(#player-metal)"/>
      <path d="M0 214.75H400" stroke="#0a1433" stroke-opacity=".55" stroke-width="1.5"/>
      <path d="M22 17.5H378" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
      <rect x="42" y="34" width="316" height="164" rx="14" fill="none" stroke="#0a1433" stroke-opacity=".7" stroke-width="4"/>
      <rect x="39" y="31" width="322" height="170" rx="17" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/>
      <path d="M250 36H318L226 196H158Z" fill="#fff" opacity=".1"/><path d="M332 36H346L254 196H240Z" fill="#fff" opacity=".1"/>
      <circle class="player-light" cx="30" cy="252" r="5.5"/>
      ${key(58, 'rewind', 'M1-7V7L-9 0ZM11-7V7L1 0Z')}${key(110, 'play', 'M-6-8 8 0-6 8Z')}${key(162, 'forward', 'M-1-7V7L9 0ZM-11-7V7L-1 0Z')}${key(214, 'stop', 'M-6-6H6V6H-6Z')}
      <g fill="#6d778c">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${282 + i * 8}" y="241" width="3.5" height="22" rx="1.75"/>`).join('')}</g>
      <circle cx="358" cy="252" r="12.5" fill="#ff7a1a" stroke="#000" stroke-opacity=".25"/><path d="M350 247a10 10 0 0 1 11-4" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>`);
    return { back, front };
  }

  (root.Alexandria = root.Alexandria || {}).cassette = { drawCase, drawTape, drawPlayer };
})(typeof self !== 'undefined' ? self : this);

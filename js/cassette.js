/*
 * A cassette's look: a tall case with the cover on its card, and the tape that goes in it.
 * - drawCase() makes the case, for the cover grid, the record page and Random's box.
 * - drawTape() makes the tape, with its title on the label and two reels that turn.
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

  (root.Alexandria = root.Alexandria || {}).cassette = { drawCase, drawTape };
})(typeof self !== 'undefined' ? self : this);

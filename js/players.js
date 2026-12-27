/*
 * What plays the pick on Random:
 * - drawPlayer() makes the pocket player a tape drops into, shaped like the first ones of 1979, lying on its
 *   side with its keys toward you.
 * - drawNeedle() makes the tonearm beside a record, an S-shaped one like those on direct-drive turntables.
 * Both are drawn the way the logo is: flat shapes in the site's own colors, which the gear- classes in
 * css/styles.css give them in light and dark. js/app.js puts them in place, and the .player and .needle rules
 * there do the rest. Loaded as a plain script in the browser (window.Alexandria.players).
 */
(function (root) {
  'use strict';

  const picture = (className, box, drawing) => {
    const node = document.createElement('div');
    node.className = className;
    node.innerHTML = `<svg viewBox="${box}" aria-hidden="true" focusable="false">${drawing}</svg>`;
    return node;
  };

  // ---------- The pocket player ----------

  // The keys stick out of the player's edge, from under it, and each has its sign on the case above it.
  const KEYS = [
    ['stop', 34, 'M-5-5H5V5H-5Z'],
    ['rewind', 92, 'M0-5V5L-7 0ZM8-5V5L1 0Z'],
    ['play', 150, 'M-4-6 6 0-4 6Z'],
    ['forward', 208, 'M0-5V5L7 0ZM-8-5V5L-1 0Z'],
  ];
  const key = ([name, x]) => `<g class="player-key ${name}"><rect class="gear-key" x="${x}" y="254" width="50" height="31" rx="7"/><path class="gear-seam" d="M${x + 7} 279.5H${x + 43}"/></g>`;
  const sign = ([name, x, shape]) => `<path class="player-sign ${name}" d="${shape}" transform="translate(${x + 25} 244)"/>`;

  const slider = (y, at) => `<path class="gear-groove" d="M284 ${y}H346"/><circle class="gear-knob" cx="${at}" cy="${y}" r="5"/>`;
  const jack = (y) => `<circle class="gear-metal" cx="396" cy="${y}" r="8"/><circle class="gear-hole" cx="396" cy="${y}" r="4.5"/>`;

  // The case, the door in it, and the window in the door.
  const CASE = 'M22 16H408a21 21 0 0 1 21 21V245a21 21 0 0 1-21 21H22A21 21 0 0 1 1 245V37A21 21 0 0 1 22 16Z';
  const DOOR = 'M28 26H350a14 14 0 0 1 14 14V211a14 14 0 0 1-14 14H28a14 14 0 0 1-14-14V40a14 14 0 0 1 14-14Z';
  const WINDOW = 'M52 38H318a9 9 0 0 1 9 9V177a9 9 0 0 1-9 9H52a9 9 0 0 1-9-9V47a9 9 0 0 1 9-9Z';

  /*
   * The pocket player, 430 by 290, in two pictures: { back, front }. The tape goes between them, in through
   * the slot along the top, and shows through the window in the door. The window's middle is near 185, 122,
   * where the tape's is.
   */
  function drawPlayer() {
    const back = picture('player back', '0 0 430 290', `
      <path class="gear-back" d="M26 4H404a21 21 0 0 1 21 21V240H5V25A21 21 0 0 1 26 4Z"/>
      <rect class="gear-hole" x="14" y="9" width="350" height="216" rx="12"/>`);
    const front = picture('player front', '0 0 430 290', `
      <defs>
        <linearGradient id="player-case" x2="0" y2="1"><stop class="gear-top"/><stop offset="1" class="gear-bottom"/></linearGradient>
        <linearGradient id="player-door" x2="0" y2="1"><stop class="door-top"/><stop offset="1" class="door-bottom"/></linearGradient>
        <linearGradient id="player-light" x2="1" y2=".7"><stop offset=".1" stop-color="#fff" stop-opacity="0"/><stop offset=".32" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
      </defs>
      ${KEYS.map(key).join('')}
      <g fill-rule="evenodd">
        <path class="gear-case" d="${CASE}${WINDOW}"/>
        <path class="gear-door" d="${DOOR}${WINDOW}"/>
        <path d="${DOOR}${WINDOW}" fill="url(#player-light)"/>
      </g>
      <path class="player-shine" d="M22 17.5H408"/><path class="player-shine on-door" d="M28 27.2H350"/>
      <path class="player-window" d="${WINDOW}"/>
      <path class="player-rim" d="M52 34H318a13 13 0 0 1 13 13V177a13 13 0 0 1-13 13H52a13 13 0 0 1-13-13V47a13 13 0 0 1 13-13Z"/>
      <path d="M46 41H140L72 183H46Z" fill="#fff" opacity=".07"/>
      <text class="player-name" x="44" y="210.5">ALEXANDRIA</text>
      <text class="player-kind" x="311" y="209.5" text-anchor="end">STEREO</text>
      <circle class="player-light" cx="323" cy="206.5" r="4"/>
      ${KEYS.map(sign).join('')}
      ${slider(239, 326)}${slider(251, 326)}
      <rect class="gear-warm" x="380" y="38" width="32" height="18" rx="7"/><path class="player-shine warm" d="M387 41.5H405"/>
      <g class="gear-dots">${[0, 1, 2].map((row) => [0, 1, 2, 3].map((i) => `<circle cx="${385.5 + i * 7}" cy="${78 + row * 7}" r="1.7"/>`).join('')).join('')}</g>
      ${jack(124)}${jack(150)}`);
    return { back, front };
  }

  // ---------- The needle ----------

  // Down the arm from where it turns, at 0, 0, to the needle, at 0, 300. The curve goes out and comes
  // back, so the head is turned in toward the middle of the record.
  const TUBE = 'M0 14V92C0 132 27 142 27 182C27 214 23 228 14.5 249';

  // The tonearm: its base, which stays put, the post it rests on, and the arm itself.
  function drawNeedle() {
    const base = picture('needle-base', '-50 -50 100 100', `
      <circle class="gear-dark" r="39"/>
      <circle class="gear-line" r="31"/><circle class="gear-line" r="24"/>`);
    const post = picture('needle-post', '-20 -14 40 28', `
      <circle class="gear-dark" r="10"/><path class="gear-prongs" d="M-7-4V4M7-4V4"/>`);
    const arm = picture('needle-arm', '-60 -90 120 400', `
      <path class="gear-tube" d="M0-60V0"/>
      <rect class="gear-dark" x="-14" y="-76" width="28" height="42" rx="7"/>
      <path class="gear-blue" d="M-14-46H14V-41a7 7 0 0 1-7 7H-7a7 7 0 0 1-7-7Z"/>
      <path class="gear-tube edge" d="${TUBE}"/><path class="gear-tube" d="${TUBE}"/><path class="gear-shine" d="${TUBE}"/>
      <rect class="gear-metal" x="-15" y="-17" width="30" height="36" rx="9"/>
      <circle class="gear-blue" r="6"/>
      <g transform="translate(14.5 249) rotate(16)">
        <path class="gear-lift" d="M9 28C19 28 23 34 24 43"/>
        <g class="needle-head">
          <path class="gear-blue" d="M-7 40H7V50a4 4 0 0 1-4 4H-3a4 4 0 0 1-4-4Z"/>
          <path class="gear-dark" d="M-5 3H5a3 3 0 0 1 2.6 1.500L11 12V41a6 6 0 0 1-6 6H-5a6 6 0 0 1-6-6V12L-7.6 4.500A3 3 0 0 1-5 3Z"/>
        </g>
        <rect class="gear-metal" x="-7" y="-7" width="14" height="12" rx="3.5"/>
        <path class="gear-line" d="M-4 20V32M4 20V32"/>
      </g>`);
    const needle = document.createElement('div');
    needle.className = 'needle';
    needle.setAttribute('aria-hidden', 'true');
    needle.append(base, post, arm);
    return needle;
  }

  (root.Alexandria = root.Alexandria || {}).players = { drawPlayer, drawNeedle };
})(typeof self !== 'undefined' ? self : this);

/*
 * What plays the pick on Random:
 * - drawPlayer() makes the pocket player a tape drops into, after the blue and silver one of 1979, lying on
 *   its side with its keys toward you.
 * - drawNeedle() makes the tonearm beside a record, an S-shaped one like those on direct-drive turntables.
 * js/app.js puts them in place, and the .player and .needle rules in css/styles.css do the rest. Loaded as a
 * plain script in the browser (window.Alexandria.players).
 */
(function (root) {
  'use strict';

  const picture = (className, box, drawing) => {
    const node = document.createElement('div');
    node.className = className;
    node.innerHTML = `<svg viewBox="${box}" aria-hidden="true" focusable="false">${drawing}</svg>`;
    return node;
  };

  // A gradient down the page, or across it, from [offset, color, opacity] stops.
  const fade = (id, across, ...stops) => `<linearGradient id="${id}" x2="${across ? 1 : 0}" y2="${across ? 0 : 1}">${stops
    .map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('')}</linearGradient>`;

  // ---------- The pocket player ----------

  // The keys stick out of the player's edge, from under it, and each has its sign on the metal above it.
  const KEYS = [
    ['stop', 34, 'M-6-6H6V6H-6Z'],
    ['rewind', 92, 'M1-7V7L-9 0ZM11-7V7L1 0Z'],
    ['play', 150, 'M-6-8 8 0-6 8Z'],
    ['forward', 208, 'M-1-7V7L9 0ZM-11-7V7L-1 0Z'],
  ];
  const sign = ([, x, shape]) => `<path d="${shape}" transform="translate(${x + 25} 247.5) scale(.75)" fill="#262c3a"/>`;
  const key = ([name, x]) => `
    <g class="player-key ${name}">
      <path d="M${x} 262h50v19a4 4 0 0 1-4 4h-42a4 4 0 0 1-4-4Z" fill="url(#player-key)" stroke="#3d4454" stroke-width=".8"/>
      <path d="M${x + 1} 277.5h48" stroke="#fff" stroke-opacity=".8"/>
      <path d="M${x + 2} 281h46" stroke="#5b6375" stroke-opacity=".55" stroke-width="2.5"/>
    </g>`;

  const screw = (x, y, turn) => `
    <g transform="translate(${x} ${y}) rotate(${turn})"><circle r="4.2" fill="url(#player-screw)" stroke="#1c2745" stroke-opacity=".7" stroke-width=".8"/><path d="M-3 0H3M0-3V3" stroke="#3b4356" stroke-width="1.1"/></g>`;

  // A headphone jack: a metal ring around a hole.
  const jack = (y, letter) => `
    <circle cx="393" cy="${y}" r="9.5" fill="url(#player-ring)" stroke="#5b6375" stroke-width=".7"/>
    <circle cx="393" cy="${y}" r="5.6" fill="#07090f"/><path d="M389 ${y + 3.6}a5.4 5.4 0 0 0 8 0" fill="none" stroke="#c9a65a" stroke-width="1.2"/>
    <text x="413" y="${y + 2.8}" class="player-print">${letter}</text>`;

  // The door's outline, and its window in it.
  const DOOR = 'M22 24H352a10 10 0 0 1 10 10V212a10 10 0 0 1-10 10H22a10 10 0 0 1-10-10V34a10 10 0 0 1 10-10Z';
  const WINDOW = 'M50 36H320a8 8 0 0 1 8 8V178a8 8 0 0 1-8 8H50a8 8 0 0 1-8-8V44a8 8 0 0 1 8-8Z';

  /*
   * The pocket player, 430 by 290, in two pictures: { back, front }. The tape goes between them, in through
   * the slot along the top, and shows through the window in the door. Its middle is at 185, 122.
   */
  function drawPlayer() {
    const back = picture('player back', '0 0 430 290', `
      <defs>${fade('player-inside', false, [0, '#3a4256'], [0.05, '#141926'], [1, '#07090f'])}</defs>
      <path d="M14 4H416a12 12 0 0 1 12 12V252a14 14 0 0 1-14 14H16a14 14 0 0 1-14-14V16A12 12 0 0 1 14 4Z" fill="#7f889b"/>
      <path d="M16 7H366V232H8V15a8 8 0 0 1 8-8Z" fill="url(#player-inside)"/>
      <path d="M14 4.8H416" stroke="#fff" stroke-opacity=".7" stroke-linecap="round"/>`);
    const front = picture('player front', '0 0 430 290', `
      <defs>
        ${fade('player-metal', false, [0, '#f1f3f7'], [0.08, '#d9dde5'], [0.55, '#c3c9d4'], [0.92, '#a4acbb'], [1, '#7d8699'])}
        ${fade('player-blue', false, [0, '#5b7fc0'], [0.05, '#40639f'], [0.5, '#34548d'], [1, '#263f70'])}
        <linearGradient id="player-sheen" x2="1" y2=".62"><stop offset=".08" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".17"/><stop offset=".46" stop-color="#fff" stop-opacity=".02"/><stop offset=".72" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        ${fade('player-key', false, [0, '#6d7587'], [0.3, '#eef0f4'], [0.62, '#d3d8e1'], [1, '#8b94a6'])}
        ${fade('player-orange', false, [0, '#ffa04d'], [0.25, '#fb7a1e'], [1, '#d4540b'])}
        ${fade('player-ring', false, [0, '#fff'], [0.5, '#aab2c1'], [1, '#e6e9ef'])}
        ${fade('player-groove', false, [0, '#4b5366'], [1, '#8f98aa'])}
        ${fade('player-screw', false, [0, '#e4e8ef'], [1, '#8b94a7'])}
        <pattern id="player-brushed" width="430" height="7" patternUnits="userSpaceOnUse"><path d="M0 .5H430M0 3.2H430" stroke="#fff" stroke-opacity=".3" stroke-width=".6"/><path d="M0 1.9H430M0 5.6H430" stroke="#4b5366" stroke-opacity=".13" stroke-width=".6"/></pattern>
      </defs>
      ${KEYS.map(key).join('')}
      <g fill="none" fill-rule="evenodd">
        <path d="M14 16H416a14 14 0 0 1 14 14V252a14 14 0 0 1-14 14H14A14 14 0 0 1 0 252V30A14 14 0 0 1 14 16Z${WINDOW}" fill="url(#player-metal)"/>
        <path d="M14 16H416a14 14 0 0 1 14 14V252a14 14 0 0 1-14 14H14A14 14 0 0 1 0 252V30A14 14 0 0 1 14 16Z${WINDOW}" fill="url(#player-brushed)"/>
        <path d="M12 16.8H418" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M10 265.2H420" stroke="#4b5366" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round"/>
        <path d="${DOOR}" stroke="#fff" stroke-opacity=".75" stroke-width="1.2" transform="translate(0 1.6)"/>
        <path d="${DOOR}${WINDOW}" fill="url(#player-blue)"/>
        <path d="${DOOR}${WINDOW}" fill="url(#player-sheen)"/>
        <path d="${DOOR}" stroke="#141d36" stroke-opacity=".85" stroke-width="1.4"/>
        <path d="M22 25.6H352" stroke="#c4d5f5" stroke-opacity=".75" stroke-width="1.1" stroke-linecap="round"/>
        <path d="${WINDOW}" stroke="#16223f" stroke-width="6"/>
        <path d="M50 32.4H320a11.6 11.6 0 0 1 11.6 11.6V178a11.6 11.6 0 0 1-11.6 11.6H50A11.6 11.6 0 0 1 38.4 178V44A11.6 11.6 0 0 1 50 32.4Z" stroke="#9db7ea" stroke-opacity=".5"/>
        <path d="M50 39.6H320a4.4 4.4 0 0 1 4.4 4.4V178a4.4 4.4 0 0 1-4.4 4.4H50a4.4 4.4 0 0 1-4.4-4.4V44a4.4 4.4 0 0 1 4.4-4.4Z" stroke="#fff" stroke-opacity=".22"/>
      </g>
      <path d="M46 40H146L74 182H46Z" fill="#fff" opacity=".07"/><path d="M158 40H172L100 182H86Z" fill="#fff" opacity=".06"/>
      ${screw(26, 40, 20)}${screw(26, 206, 65)}${screw(347, 40, -15)}${screw(347, 206, 40)}
      <text x="44" y="209.5" class="player-name">ALEXANDRIA</text>
      <text x="326" y="208.5" text-anchor="end" class="player-print on-blue">STEREO CASSETTE PLAYER</text>

      ${KEYS.map(sign).join('')}
      <g stroke="#5b6375" stroke-width=".6">
        <rect x="277" y="238" width="62" height="5" rx="2.5" fill="url(#player-groove)"/><rect x="277" y="250" width="62" height="5" rx="2.5" fill="url(#player-groove)"/>
        <rect x="309" y="235" width="11" height="11" rx="2" fill="url(#player-key)"/><rect x="309" y="247" width="11" height="11" rx="2" fill="url(#player-key)"/>
      </g>
      <text x="271" y="243" text-anchor="end" class="player-print">L</text><text x="271" y="255" text-anchor="end" class="player-print">R</text>
      <text x="346" y="249" class="player-print">VOLUME</text>

      <rect x="379.5" y="35.5" width="35" height="21" rx="6" fill="#5b6375" opacity=".55"/>
      <rect x="381" y="37" width="32" height="17" rx="4.5" fill="url(#player-orange)" stroke="#8c3503" stroke-width=".8"/>
      <path d="M385 39.4H409" stroke="#ffd9b8" stroke-width="1.3" stroke-linecap="round"/>
      <text x="397" y="66" text-anchor="middle" class="player-print">HOT LINE</text>
      <g fill="#2a3040">${[0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((i) => `<circle cx="${387 + i * 5}" cy="${77 + row * 5}" r="1.25"/>`).join('')).join('')}</g>
      <text x="397" y="98" text-anchor="middle" class="player-print">MIC</text>
      ${jack(120, 'A')}${jack(147, 'B')}
      <text x="397" y="168" text-anchor="middle" class="player-print">PHONES</text>
      <circle cx="397" cy="190" r="5" fill="url(#player-ring)" stroke="#5b6375" stroke-width=".6"/><circle class="player-light" cx="397" cy="190" r="3.3"/>
      <text x="397" y="205" text-anchor="middle" class="player-print">BATT</text>`);
    return { back, front };
  }

  // ---------- The needle ----------

  // Down the arm from where it turns, at 0, 0, to the needle, at 0, 300. The curve goes out and comes
  // back, so the head is turned in toward the middle of the record.
  const TUBE = 'M0 18V92C0 132 27 142 27 182C27 214 23 228 14.5 249';
  const tube = (color, width, moved = '') => `<path d="${TUBE}" stroke="${color}" stroke-width="${width}"${moved && ` transform="translate(${moved})"`}/>`;

  // The marks on the ring around the base.
  const marks = Array.from({ length: 40 }, (_, i) => `<path d="M0-36.5V${i % 5 ? -34 : -32}" transform="rotate(${i * 9})"/>`).join('');

  // The tonearm: its base, which stays put, the post it rests on, and the arm itself.
  function drawNeedle() {
    const base = picture('needle-base', '-50 -50 100 100', `
      <defs>
        <linearGradient id="needle-plate" x2="1" y2="1"><stop stop-color="#fbfcfd"/><stop offset=".45" stop-color="#b9c0cc"/><stop offset="1" stop-color="#767f91"/></linearGradient>
        <linearGradient id="needle-well" x2="1" y2="1"><stop stop-color="#181b23"/><stop offset="1" stop-color="#474e5e"/></linearGradient>
        <linearGradient id="needle-dish" x2="1" y2="1"><stop stop-color="#596173"/><stop offset=".5" stop-color="#2b303c"/><stop offset="1" stop-color="#14171e"/></linearGradient>
      </defs>
      <circle r="40" fill="url(#needle-plate)" stroke="#4b5366" stroke-width=".7"/>
      <circle r="37.6" fill="url(#needle-well)"/>
      <g stroke="#e8ebf1" stroke-width=".8" stroke-opacity=".85">${marks}</g>
      <circle r="29.5" fill="url(#needle-plate)"/><circle r="28" fill="url(#needle-dish)"/>
      <circle r="21" fill="none" stroke="#fff" stroke-opacity=".1"/>`);
    const post = picture('needle-post', '-20 -14 40 28', `
      <circle r="9.5" fill="#23272f" stroke="#7d8699" stroke-width=".8"/>
      <path d="M-7-5V5M7-5V5" stroke="#c3c9d4" stroke-width="3" stroke-linecap="round"/>`);
    const arm = picture('needle-arm', '-60 -90 120 400', `
      <defs>
        ${fade('needle-weight', true, [0, '#0c0e13'], [0.2, '#353b48'], [0.36, '#838c9d'], [0.46, '#3c4351'], [1, '#07080b'])}
        ${fade('needle-metal', true, [0, '#6f788a'], [0.22, '#e6e9ef'], [0.4, '#fff'], [0.62, '#b4bbc8'], [1, '#636c7e'])}
        ${fade('needle-shell', true, [0, '#0f1116'], [0.25, '#4a5160'], [0.45, '#2c313c'], [1, '#0a0b0f'])}
        ${fade('needle-tip', false, [0, '#7be05a'], [1, '#2f9e2b'])}
      </defs>
      <rect x="-3.5" y="-78" width="7" height="60" rx="2" fill="url(#needle-metal)"/>
      <rect x="-15" y="-76" width="30" height="34" rx="3.5" fill="url(#needle-weight)"/>
      <path d="M-15-70H15M-15-66.5H15M-15-63H15" stroke="#000" stroke-opacity=".55" stroke-width="1.1"/>
      <rect x="-14" y="-42" width="28" height="8" rx="1.5" fill="url(#needle-metal)"/>
      <path d="M-10.5-42v4M-7-42v3M-3.5-42v4M0-42v3M3.5-42v4M7-42v3M10.5-42v4" stroke="#262c3a" stroke-width=".9"/>

      <path d="M-20-14h9v28h-9a3 3 0 0 1-3-3v-22a3 3 0 0 1 3-3ZM20-14h-9v28h9a3 3 0 0 0 3-3v-22a3 3 0 0 0-3-3Z" fill="url(#needle-metal)" stroke="#4b5366" stroke-width=".6"/>
      <rect x="-12" y="-20" width="24" height="40" rx="5" fill="url(#needle-metal)" stroke="#4b5366" stroke-width=".6"/>
      <circle r="7.5" fill="#d5dae3" stroke="#4b5366" stroke-width=".7"/><circle r="3.4" fill="#6f788a"/><path d="M-2.4-2.4 2.4 2.4" stroke="#20242d" stroke-width="1.2"/>
      <path d="M-17-8v16M17-8v16" stroke="#4b5366" stroke-opacity=".6"/>

      <g fill="none">${tube('#4f5768', 9)}${tube('#a9b1bf', 7.4)}${tube('#e9ecf1', 4.4, '-.9 0')}${tube('#fff', 1.6, '-1.5 0')}</g>
      <rect x="-7" y="17" width="14" height="10" rx="2" fill="url(#needle-metal)" stroke="#4b5366" stroke-width=".6"/>

      <g transform="translate(14.5 249) rotate(16)">
        <rect x="-6.5" y="-8" width="13" height="13" rx="2" fill="url(#needle-metal)" stroke="#4b5366" stroke-width=".6"/>
        <path d="M-6-4H6M-6-1H6M-6 2H6" stroke="#4b5366" stroke-opacity=".7" stroke-width=".9"/>
        <path d="M10 27C20 27 24 33 25 43" fill="none" stroke="#8b94a6" stroke-width="3" stroke-linecap="round"/><path d="M10 26.4C19.6 26.6 23.2 32 24.4 41" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width=".9" stroke-linecap="round"/>
        <g class="needle-head">
          <path d="M-6 5H6L11 15V44a4 4 0 0 1-4 4H-7a4 4 0 0 1-4-4V15Z" fill="url(#needle-shell)" stroke="#6d7587" stroke-width=".7"/>
          <path d="M-5 20v13M5 20v13" stroke="#07080b" stroke-width="3.2" stroke-linecap="round"/>
          <circle cx="-5" cy="24" r="2.3" fill="#d5dae3"/><circle cx="5" cy="24" r="2.3" fill="#d5dae3"/><path d="M-6.5 24h3M3.5 24h3" stroke="#333a47" stroke-width=".8"/>
          <path d="M-7.5 46H7.500V51a3 3 0 0 1-3 3H-4.500a3 3 0 0 1-3-3Z" fill="url(#needle-tip)" stroke="#1d6a1b" stroke-width=".6"/>
          <path d="M0 47.500V53" stroke="#eaffdf" stroke-width="1.4"/>
        </g>
      </g>`);
    const needle = document.createElement('div');
    needle.className = 'needle';
    needle.setAttribute('aria-hidden', 'true');
    needle.append(base, post, arm);
    return needle;
  }

  (root.Alexandria = root.Alexandria || {}).players = { drawPlayer, drawNeedle };
})(typeof self !== 'undefined' ? self : this);

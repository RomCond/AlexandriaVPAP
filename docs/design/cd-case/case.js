/* Mockup only: the refined jewel case. Units in the drawings are tenths of a millimetre, so a case is 1420 by 1250. */
window.CaseKit = (() => {
  let uid = 0;
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const cover = (i) => `https://coverartarchive.org/release-group/${i.id}/front-500`;
  const svg = (cls, body, box = '0 0 1420 1250') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${body}</svg>`;
  const CX = 779, CY = 625; // the middle of the disc, under the middle of the booklet

  const range = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');

  /* The tray, from above: ribbed strip by the hinge, the round well, finger scoops in the corners, and the hub. */
  function tray(i) {
    const n = ++uid;
    const scoops = [[300, 146], [1258, 146], [300, 1104], [1258, 1104]];
    return `<div class="t-base"><img class="t-inlay" src="${cover(i)}"></div>` + svg('t-lines', `
      <defs>
        <linearGradient id="tw${n}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".45" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity=".10"/></linearGradient>
        <linearGradient id="tr${n}" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".05"/><stop offset=".5" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
        <linearGradient id="ts${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity=".14"/></linearGradient>
      </defs>
      ${scoops.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="92" fill="url(#ts${n})"/><circle cx="${x}" cy="${y}" r="92" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="4"/>`).join('')}
      <circle cx="${CX}" cy="${CY}" r="607" fill="var(--t-well)"/>
      <circle cx="${CX}" cy="${CY}" r="607" fill="url(#tw${n})"/>
      <circle cx="${CX}" cy="${CY}" r="606" fill="none" stroke="url(#tr${n})" stroke-width="7"/>
      <circle cx="${CX}" cy="${CY}" r="560" fill="none" stroke="#fff" stroke-opacity=".06" stroke-width="5"/>
      <circle cx="${CX}" cy="${CY}" r="214" fill="#000" fill-opacity=".16"/>
      <circle cx="${CX}" cy="${CY}" r="214" fill="none" stroke="url(#tr${n})" stroke-width="6"/>
      <rect x="0" y="0" width="150" height="1250" fill="#000" fill-opacity=".18"/>
      ${range(52, (k) => `<rect x="34" y="${88 + k * 20.8}" width="78" height="8" rx="4" fill="#fff" fill-opacity=".17"/><rect x="34" y="${96 + k * 20.8}" width="78" height="5" fill="#000" fill-opacity=".3"/>`)}
      <rect x="148" y="0" width="5" height="1250" fill="#000" fill-opacity=".5"/><rect x="153" y="0" width="4" height="1250" fill="#fff" fill-opacity=".2"/>`);
  }

  /* The hub's teeth, which come up through the disc's hole. */
  const hub = () => svg('hub', `
      <circle r="98" fill="#000" fill-opacity=".34"/>
      <circle r="72" fill="var(--t-hub)"/><circle r="72" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="4"/>
      ${range(12, (k) => `<path transform="rotate(${k * 30})" d="M-3.4 -70V-30h6.8V-70Z" fill="#000" fill-opacity=".5"/>`)}
      <circle r="30" fill="#000" fill-opacity=".32"/><circle r="30" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>`, '-100 -100 200 200');

  /* The disc: the art printed from 23 mm out, a mirror band inside it, then clear plastic around the hole. */
  const disc = (i, turn = 0) => `<div class="disc"><div class="disc-clear"></div><div class="disc-mirror"></div><div class="disc-turn" style="transform:rotate(${turn}deg)"><img src="${cover(i)}"></div>${svg('disc-lines', `
      <circle r="593" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="7"/>
      <circle r="599" fill="none" stroke="#39425a" stroke-opacity=".5" stroke-width="3"/>
      <circle r="232" fill="none" stroke="#1c2436" stroke-opacity=".5" stroke-width="4"/>
      <circle r="168" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="6"/><circle r="176" fill="none" stroke="#1c2436" stroke-opacity=".35" stroke-width="5"/>
      <circle r="112" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>
      <circle r="78" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="6"/>`, '-600 -600 1200 1200')}<div class="disc-light"></div></div>`;

  /* What the clear lid adds over the booklet: its own edge, the tabs that hold the booklet, a hinge at each corner, and light. */
  function lid() {
    const n = ++uid;
    const tab = (x, y, flip) => `<path transform="translate(${x} ${y})${flip ? ' scale(1 -1)' : ''}" d="M-58 0A58 50 0 0 0 58 0Z" fill="#fff" fill-opacity=".13" stroke="#fff" stroke-opacity=".4" stroke-width="4"/>`;
    return svg('lid-lines', `
      <defs>
        <linearGradient id="le${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".25"/><stop offset=".7" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
        <linearGradient id="lg${n}" x1="0" y1="0" x2=".72" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".3" stop-color="#fff" stop-opacity=".07"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/><stop offset=".78" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient>
        <linearGradient id="lh${n}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".2" stop-color="#fff" stop-opacity=".04"/><stop offset=".72" stop-color="#fff" stop-opacity=".02"/><stop offset=".9" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      </defs>
      <rect x="0" y="0" width="158" height="1250" rx="16" fill="url(#lh${n})"/>
      <g class="lid-tabs">${tab(480, 26)}${tab(1080, 26)}${tab(480, 1224, true)}${tab(1080, 1224, true)}</g>
      <g fill="#fff" fill-opacity=".12" stroke="#fff" stroke-opacity=".42" stroke-width="4"><path d="M10 10h64v34a22 22 0 0 1-22 22H10Z"/><path d="M10 1240h64v-34a22 22 0 0 0-22-22H10Z"/></g>
      <rect x="5" y="5" width="1410" height="1240" rx="15" fill="url(#lg${n})"/>
      <rect x="5" y="5" width="1410" height="1240" rx="15" fill="none" stroke="url(#le${n})" stroke-width="10"/>
      <rect x="19" y="19" width="1382" height="1212" rx="8" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="5"/>`);
  }

  const front = (i) => `<div class="booklet"><img src="${cover(i)}"></div>${lid()}`;
  /* The back of the booklet, seen through the open lid: the cover's own color with the album and artist set small. */
  const inside = (i) => `<div class="booklet back"><img src="${cover(i)}"><p><b>${i.title}</b>${i.artist}</p></div>${lid()}`;

  const closed = (i, kind = 'black') => el(`<div class="case case-${kind}"><div class="tray">${tray(i)}</div><div class="face">${front(i)}</div></div>`);
  const stage = (i, kind = 'black') => el(`<div class="case-stage"><div class="case is-3d case-${kind}"><div class="tray">${tray(i)}<div class="hub-at">${hub()}</div></div><div class="riding">${disc(i, 20)}</div><div class="hub-at over">${hub()}</div><div class="lid3"><div class="face">${front(i)}</div><div class="face inner">${inside(i)}</div><i class="edge"></i></div></div></div>`);

  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2);
  const seg = (t, a, b) => ease((t - a) / (b - a));
  // Seconds. Opens, the disc lifts off the hub, slides out and starts to turn, and the case closes behind it.
  const LENGTH = 2.4;
  function set(root, s) {
    const q = (c) => root.querySelector(c), W = root.offsetWidth, box = q('.case'), cw = box.offsetWidth;
    const shut = seg(s, 1.45, 2.3), open = seg(s, 0.2, 0.95) - shut, lift = seg(s, 0.85, 1.1), out = seg(s, 0.98, 1.75), settle = seg(s, 1.7, 2.25);
    const k = 1 - 0.24 * open, angle = 128 * open;
    // Room for the open lid: its free edge, seen in perspective, stays on the stage.
    const a = angle * Math.PI / 180, reach = Math.max(0, (W / 2) * (cw * k * Math.sin(a) / 1500) - cw * k * Math.cos(a)) + 3 * open;
    const x = ((W - cw * k) / 2) * (1 - Math.max(open, seg(s, 0.9, 1.4))) + reach;
    box.style.transform = `translateX(${x}px) scale(${k})`;
    q('.lid3').style.transform = `rotateY(${-angle}deg)`;
    const d = q('.riding'), dw = d.offsetWidth, home = (CX / 1420) * cw - dw / 2;
    d.style.left = `${home + ((W - x) / k - dw - home) * out}px`;
    const up = lift - settle;
    d.style.transform = `translateZ(${2 + 1.5 * up}px) scale(${1 + 0.04 * up})`;
    d.style.setProperty('--lift', up.toFixed(3));
    q('.hub-at.over').style.opacity = lift > 0.05 ? 0 : 1;
    const r = Math.max(0, s - 0.95), turn = r < 1 ? 60 * r * r : 60 + 120 * (r - 1);
    q('.disc-turn').style.transform = `rotate(${20 + turn}deg)`;
  }
  return { closed, stage, set, disc, LENGTH };
})();

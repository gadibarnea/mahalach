// Board drawing. The piece set is original geometric artwork made for this app.
const B = '<rect x="26" y="74" width="48" height="11" rx="4"/>';
const ART = {
  p: '<path d="M39 76Q46 62 45 48H55Q54 62 61 76Z"/><circle cx="50" cy="38" r="13"/><rect x="31" y="74" width="38" height="11" rx="4"/>',
  r: '<path d="M29 20H41V29H45V20H55V29H59V20H71V38L64 45V76H36V45L29 38Z"/>' + B,
  n: '<path d="M68 76C74 48 68 24 45 16L43 25C33 31 27 43 23 54C23 61 30 64 35 60L46 55C48 62 37 66 35 76Z"/><circle class="eye" cx="43" cy="37" r="3"/>' + B,
  b: '<path d="M50 21C66 33 70 48 59 60L63 76H37L41 60C30 48 34 33 50 21Z"/><circle cx="50" cy="17" r="5"/><path class="cut" d="M56 34L48 46"/>' + B,
  q: '<path d="M22 32L36 50L39 25L50 46L61 25L64 50L78 32L68 76H32Z"/><circle cx="22" cy="29" r="5"/><circle cx="39" cy="21" r="5"/><circle cx="61" cy="21" r="5"/><circle cx="78" cy="29" r="5"/>' + B,
  k: '<path d="M50 38C60 26 82 32 78 50C75 62 67 64 66 76H34C33 64 25 62 22 50C18 32 40 26 50 38Z"/><path d="M46 9H54V16H61V24H54V34H46V24H39V16H46Z"/>' + B,
};
export const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${['w', 'b'].flatMap((c) => Object.entries(ART).map(([t, a]) => `<symbol id="${c}${t}" viewBox="0 0 100 100"><g class="pc ${c}">${a}</g></symbol>`)).join('')}</svg>`;

export const xy = (sq, flip) => { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return flip ? [7 - f, r] : [f, 7 - r]; };
export function readFen(fen) {
  const out = {};
  fen.split(' ')[0].split('/').forEach((row, y) => { let x = 0; for (const c of row) { if (/\d/.test(c)) x += +c; else out['abcdefgh'[x++] + (8 - y)] = (c === c.toUpperCase() ? 'w' : 'b') + c.toLowerCase(); } });
  return out;
}
function arrow([from, to, cls], flip) {
  const [a, b] = xy(from, flip).map((v) => v * 100 + 50), [c, d] = xy(to, flip).map((v) => v * 100 + 50);
  const len = Math.hypot(c - a, d - b), u = (c - a) / len, v = (d - b) / len, p = (t, s) => `${(a + u * t - v * s).toFixed(1)} ${(b + v * t + u * s).toFixed(1)}`;
  return `<path class="arrow ${cls}" d="M${p(22, 9)}L${p(len - 40, 9)}L${p(len - 40, 25)}L${p(len - 2, 0)}L${p(len - 40, -25)}L${p(len - 40, -9)}L${p(22, -9)}Z"/>`;
}
// marks: {square: class}; arrows: [[from, to, class]]; badge: [square, symbol, category]; dots: squares
export function board({ fen, flip = false, marks = {}, arrows = [], badge, dots = [], live = false, label = '' }) {
  const pieces = readFen(fen);
  let s = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const sq = 'abcdefgh'[flip ? 7 - x : x] + (flip ? y + 1 : 8 - y), dark = (x + y) % 2;
    s += `<rect class="${dark ? 'dk' : 'lt'}" x="${x * 100}" y="${y * 100}" width="100" height="100" data-sq="${sq}"/>`;
    if (marks[sq]) s += `<rect class="mark ${marks[sq]}" x="${x * 100}" y="${y * 100}" width="100" height="100"/>`;
    if (live && x === 0) s += `<text class="co" x="7" y="${y * 100 + 26}">${sq[1]}</text>`;
    if (live && y === 7) s += `<text class="co" x="${x * 100 + 80}" y="792">${sq[0]}</text>`;
  }
  for (const [sq, p] of Object.entries(pieces)) { const [x, y] = xy(sq, flip); s += `<g class="piece" data-p="${sq}" transform="translate(${x * 100} ${y * 100})"><use href="#${p}" width="100" height="100"/></g>`; }
  for (const sq of dots) { const [x, y] = xy(sq, flip); s += `<circle class="dot" cx="${x * 100 + 50}" cy="${y * 100 + 50}" r="${pieces[sq] ? 44 : 15}"${pieces[sq] ? ' data-ring' : ''}/>`; }
  s += arrows.map((a) => arrow(a, flip)).join('');
  if (badge) { const [x, y] = xy(badge[0], flip), cx = Math.min(x * 100 + 88, 772), cy = Math.max(y * 100 + 12, 28); s += `<g class="badge"><circle class="c-${badge[2]}" cx="${cx}" cy="${cy}" r="25"/><text x="${cx}" y="${cy + 10}">${badge[1]}</text></g>`; }
  return `<svg class="board${live ? ' live' : ''}" viewBox="0 0 800 800" direction="ltr" ${live ? 'id="board" tabindex="0"' : ''} role="img" aria-label="${label || 'לוח שחמט'}">${s}</svg>`;
}

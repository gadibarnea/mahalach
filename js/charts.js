import { CATS, PHASES, PIECES } from './core.js';
const pct = (v) => (v === null ? '–' : Math.round(v) + '%');

// My winning chances along the game: blue above 50%, red below, error markers clickable.
export function winChart(review, side, ply, width, start) {
  const H = 150, top = 8, bottom = 18, w = Math.max(280, width), h = H - top - bottom, n = review.length;
  const X = (i) => 30 + ((i + 1) / n) * (w - 42), Y = (v) => top + (1 - v / 100) * h;
  const v = [start, ...review.map((m) => (m.color === side ? m.winAfter : 100 - m.winAfter))];
  const line = v.map((p, i) => `${X(i - 1).toFixed(1)} ${Y(p).toFixed(1)}`).join('L'), mid = Y(50);
  const area = `M${X(-1)} ${mid}L${line}L${X(n - 1)} ${mid}Z`;
  const clip = (id, y, ht) => `<clipPath id="${id}"><rect x="0" y="${y}" width="${w}" height="${ht}"/></clipPath>`;
  let phases = '', last = null;
  review.forEach((m, i) => { if (m.phase !== last) { if (last) phases += `<path class="grid" d="M${X(i - 1)} ${top}V${top + h}"/>`; const end = review.findIndex((q, j) => j > i && q.phase !== m.phase); if ((X((end < 0 ? n : end) - 1) - X(i - 1)) > 74) phases += `<text x="${X(i - 1) + 5}" y="${H - 4}" text-anchor="start">${PHASES[m.phase]}</text>`; last = m.phase; } });
  const dots = review.filter((m) => m.loss >= 10).map((m) => `<circle class="c-${m.cat} ring" cx="${X(m.ply)}" cy="${Y(v[m.ply + 1])}" r="5"/>`).join('');
  const cur = ply >= 0 ? `<path class="cursor" d="M${X(ply)} ${top}V${top + h}"/><circle class="now ring" cx="${X(ply)}" cy="${Y(v[ply + 1])}" r="6"/>` : '';
  return `<svg id="winchart" class="chart" direction="ltr" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" data-n="${n}" role="img" aria-label="סיכויי הניצחון שלך לאורך המשחק">
    <defs>${clip('up', 0, mid)}${clip('dn', mid, H)}</defs>
    ${[0, 50, 100].map((t) => `<path class="grid" d="M30 ${Y(t)}H${w - 12}"/><text x="25" y="${Y(t) + 4}" text-anchor="end">${t}</text>`).join('')}${phases}
    <path class="up" clip-path="url(#up)" d="${area}"/><path class="dn" clip-path="url(#dn)" d="${area}"/>
    <path class="upl" clip-path="url(#up)" d="M${line}"/><path class="dnl" clip-path="url(#dn)" d="M${line}"/>${dots}${cur}</svg>`;
}
const bar = (value, max, cls = '') => `<span class="track"><i class="${cls}" style="width:${max ? (100 * value) / max : 0}%"></i></span>`;
export function catBars(me, foe) {
  const share = (s, k) => (s.all.length ? (100 * s.cats[k]) / s.all.length : 0);
  const max = Math.max(...Object.keys(CATS).flatMap((k) => [share(me, k), foe ? share(foe, k) : 0]), 1);
  return Object.entries(CATS).map(([k, c]) => `<div class="row"><span class="lab"><b class="chip c-${k}">${c.symbol}</b>${c.name}</span><span class="pair">
    <span class="line">${bar(share(me, k), max, 'me')}<em>${me.cats[k]}</em></span>${foe ? `<span class="line">${bar(share(foe, k), max, 'foe')}<em>${foe.cats[k]}</em></span>` : ''}</span></div>`).join('');
}
export function phaseBars(me, foe) {
  return Object.entries(PHASES).map(([k, name]) => `<div class="row"><span class="lab">${name}</span><span class="pair">${[[me, 'me'], ...(foe ? [[foe, 'foe']] : [])].map(([s, c]) => (s.phases[k].n ? `<span class="line">${bar(s.phases[k].accuracy, 100, c)}<em>${pct(s.phases[k].accuracy)}</em></span>` : '<span class="line none">לא היו מהלכים</span>')).join('')}</span></div>`).join('');
}
export function pieceBars(s) {
  const rows = Object.entries(PIECES).filter(([k]) => s.pieces[k].n).sort((a, b) => s.pieces[b[0]].loss - s.pieces[a[0]].loss), max = Math.max(...rows.map(([k]) => s.pieces[k].loss), 1);
  return rows.map(([k, name]) => `<div class="row"><span class="lab"><svg class="ico"><use href="#w${k}"/></svg>${name}</span><span class="line">${bar(s.pieces[k].loss, max, 'bad')}<em>${Math.round(s.pieces[k].loss)}</em></span></div>`).join('');
}
export function heatmap(s) {
  const max = Math.max(...s.heat.map((c) => c.loss), 1);
  return `<div class="heat" dir="ltr" role="img" aria-label="מפת חום של טעויות לפי משבצת יעד">${s.heat.map((c, i) => `<span class="${(i + (i >> 3)) % 2 ? 'dk' : 'lt'}" title="${c.n ? `${c.n} טעויות, ${Math.round(c.loss)} נקודות` : ''}">${c.n ? `<i style="opacity:${0.3 + (0.7 * c.loss) / max}"></i><b>${c.n}</b>` : ''}</span>`).join('')}</div>`;
}
export function timeBars(s) {
  const rows = s.time.filter((t) => t.n), max = Math.max(...rows.map((t) => t.loss / t.n), 1);
  return rows.map((t) => `<div class="row"><span class="lab">${t.label}</span><span class="line">${bar(t.loss / t.n, max, 'bad')}<em>${(t.loss / t.n).toFixed(1)}</em></span></div>`).join('');
}
export function trendChart(games, width) {
  const w = Math.max(280, width), H = 170, n = games.length, X = (i) => (n === 1 ? w / 2 : 44 + (i * (w - 70)) / (n - 1)), Y = (v) => 12 + (1 - v / 100) * 122;
  return `<svg class="chart" direction="ltr" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="דיוק לפי משחק">${[0, 50, 100].map((t) => `<path class="grid" d="M34 ${Y(t)}H${w - 10}"/><text x="28" y="${Y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
    <path class="upl" d="M${games.map((g, i) => `${X(i)} ${Y(g.accuracy)}`).join('L')}"/>${games.map((g, i) => `<circle class="hit r-${g.outcome} ring" data-open="${g.game.id}" cx="${X(i)}" cy="${Y(g.accuracy)}" r="6"><title>${Math.round(g.accuracy)}%</title></circle>`).join('')}
    <text x="${X(0)}" y="${H - 6}" text-anchor="middle">1</text>${n > 1 ? `<text x="${X(n - 1)}" y="${H - 6}" text-anchor="middle">${n}</text>` : ''}</svg>`;
}
export { pct };

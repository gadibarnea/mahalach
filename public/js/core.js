// Pure analysis logic: no DOM, runs in the browser and in Node tests.
import { Chess } from 'chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const CATS = {
  only: { name: 'מהלך יחיד', symbol: '!' },
  best: { name: 'הכי טוב', symbol: '★' },
  good: { name: 'טוב', symbol: '✓' },
  inaccuracy: { name: 'אי־דיוק', symbol: '?!' },
  mistake: { name: 'טעות', symbol: '?' },
  blunder: { name: 'טעות גסה', symbol: '??' },
};
export const PHASES = { opening: 'פתיחה', middle: 'אמצע המשחק', end: 'סיום' };
export const PIECES = { p: 'רגלי', n: 'פרש', b: 'רץ', r: 'צריח', q: 'מלכה', k: 'מלך' };
export const MOTIFS = {
  allowedMate: { name: 'אפשרת מט', tip: 'לפני כל מהלך, עבור על כל השחים האפשריים של היריב.' },
  missedMate: { name: 'החמצת מט', tip: 'כשמלך היריב חשוף, בדוק קודם כל שח, גם אם הוא כרוך בהקרבה.' },
  movedIntoLoss: { name: 'כלי נכנס למשבצת מסוכנת', tip: 'לפני שאתה מזיז: מי תוקף את משבצת היעד?' },
  leftHanging: { name: 'כלי נשאר בלי הגנה', tip: 'אחרי המהלך שלך, אילו מהכלים שלך נשארו מותקפים?' },
  missedFork: { name: 'החמצת מזלג', tip: 'חפש משבצת שממנה כלי אחד תוקף שניים.' },
  missedMaterial: { name: 'החמצת רווח חומר', tip: 'עבור על כל ההכאות האפשריות לפני שאתה בוחר מהלך שקט.' },
  positional: { name: 'ויתור עמדתי', tip: 'שאל מהו הכלי הכי פחות פעיל שלך, ומה היריב רוצה לעשות.' },
};

/* ---------- PGN ---------- */
export function splitPgn(text) {
  const games = [];
  let cur = [], inMoves = false;
  for (const line of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split('\n')) {
    const tag = /^\[[A-Za-z0-9_]+\s+"/.test(line);
    if (tag && inMoves) { games.push(cur.join('\n')); cur = []; inMoves = false; }
    if (!tag && line.trim()) inMoves = true;
    cur.push(line);
  }
  games.push(cur.join('\n'));
  return games.map((g) => g.trim()).filter(Boolean);
}
const hash = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const clockSeconds = (c) => { const m = c?.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };

export function parseGame(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const h = chess.getHeaders();
  if (h.Variant && !/^(standard|chess)$/i.test(h.Variant)) throw new Error('וריאנט שאינו נתמך: ' + h.Variant);
  const history = chess.history({ verbose: true });
  if (!history.length) throw new Error('אין מהלכים במשחק');
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const tc = h.TimeControl?.match(/^(\d+)(?:\+(\d+(?:\.\d+)?))?$/);
  const base = tc ? +tc[1] : null, inc = tc ? +(tc[2] || 0) : 0;
  const last = { w: base, b: base };
  const moves = history.map((m) => {
    const clock = clockSeconds(comments.get(m.after));
    let spent = null;
    if (clock !== null && base !== null) {
      spent = Math.max(0, Math.round((last[m.color] + inc - clock) * 10) / 10);
      last[m.color] = clock;
    }
    return { san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured || null, before: m.before, after: m.after, clock, spent };
  });
  const known = (v) => (v && !/^\?/.test(v) ? v : '');
  const slug = h.ECOUrl?.split('/').pop();
  const opening = slug ? slug.replace(/-/g, ' ').replace(/\s*\d+\..*$/, '') : known(h.Opening) || known(h.ECO);
  return {
    id: hash([h.Link || '', h.UTCDate || h.Date || '', h.UTCTime || '', h.White, h.Black, moves.map((m) => m.uci).join('')].join('|')),
    white: known(h.White) || 'לבן', black: known(h.Black) || 'שחור',
    whiteElo: known(h.WhiteElo), blackElo: known(h.BlackElo),
    date: known(h.UTCDate || h.Date), time: known(h.UTCTime), result: h.Result || '*',
    opening, base, inc, moves, evals: null, side: 'w',
  };
}
export function parseMany(text) {
  const games = [], errors = [];
  splitPgn(text).forEach((pgn, i) => { try { games.push(parseGame(pgn)); } catch (e) { errors.push({ index: i + 1, message: e.message }); } });
  return { games, errors };
}
export const positions = (game) => [game.moves[0].before, ...game.moves.map((m) => m.after)];
// A shared game link, e.g. .../game/live/123456 -> "123456"
export const linkId = (text) => text.match(/chess\.com\/\S*?\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{6,})/i)?.[1] || null;

/* ---------- Evaluation ---------- */
export function terminalEval(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return [{ cp: null, mate: 0, winner: c.turn() === 'w' ? 'b' : 'w', pv: [] }];
  if (c.isStalemate() || c.isInsufficientMaterial()) return [{ cp: 0, mate: null, pv: [] }];
  return null;
}
// White's winning chances, 0-100 (logistic fit published by the Lichess project).
export function winWhite(line) {
  if (line.mate !== null) return (line.winner ? line.winner === 'w' : line.mate > 0) ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * line.cp));
}
export const winFor = (line, color) => (color === 'w' ? winWhite(line) : 100 - winWhite(line));
const mateFor = (line, color) => line.mate !== null && winFor(line, color) === 100;
export function evalText(line) {
  if (line.mate !== null) return line.winner ? '#' : `${line.mate < 0 ? '-' : ''}M${Math.abs(line.mate)}`;
  return `${line.cp > 0 ? '+' : ''}${(line.cp / 100).toFixed(1)}`;
}
const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

export function phaseOf(fen, ply) {
  const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) || []).length;
  return pieces <= 6 ? 'end' : ply >= 20 || pieces <= 10 ? 'middle' : 'opening';
}
function material(fen, color) {
  let s = 0;
  for (const c of fen.split(' ')[0]) { const v = VALUE[c.toLowerCase()]; if (v) s += (c === c.toUpperCase()) === (color === 'w') ? v : -v; }
  return s;
}
export const uciMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export function playLine(fen, pv, max = 6) {
  const c = new Chess(fen), out = [];
  for (const u of pv.slice(0, max)) {
    try {
      const m = c.move(uciMove(u));
      out.push({ san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured || null, before: m.before, after: m.after });
    } catch { break; }
  }
  return out;
}
// Material change along a line, measured only where the captures have settled.
function settledGain(fen, line, color) {
  const start = material(fen, color);
  let gain = 0;
  line.forEach((m, i) => { if (i + 1 < line.length ? !line[i + 1].captured : !m.captured) gain = material(m.after, color) - start; });
  return gain;
}
export function forkTargets(move) {
  const c = new Chess(move.after), enemy = move.color === 'w' ? 'b' : 'w', out = [];
  for (const sq of c.board().flat()) {
    if (!sq || sq.color !== enemy || !c.attackers(sq.square, move.color).includes(move.to)) continue;
    const loose = sq.type !== 'p' && !c.attackers(sq.square, enemy).length;
    if (sq.type === 'k' || loose || VALUE[sq.type] > VALUE[move.piece]) out.push(sq.square);
  }
  return out;
}
function findMotif(move, before, after) {
  const foe = move.color === 'w' ? 'b' : 'w';
  if (mateFor(before, move.color) && !mateFor(after, move.color)) return { key: 'missedMate', squares: [] };
  if (mateFor(after, foe) && !mateFor(before, foe)) return { key: 'allowedMate', squares: [] };
  const reply = playLine(move.after, after.pv);
  if (settledGain(move.before, [move, ...reply], move.color) <= -2) {
    const hit = reply.find((m) => m.color === foe && m.captured);
    if (hit) return { key: hit.to === move.to ? 'movedIntoLoss' : 'leftHanging', squares: [hit.to] };
  }
  const line = playLine(move.before, before.pv);
  if (line.length && settledGain(move.before, line, move.color) >= 2) {
    const targets = forkTargets(line[0]);
    if (targets.length >= 2) return { key: 'missedFork', squares: targets };
    const hit = line.find((m) => m.color === move.color && m.captured);
    return { key: 'missedMaterial', squares: hit ? [hit.to] : [] };
  }
  return { key: 'positional', squares: [] };
}
export const isError = (m) => m.loss >= 10;

export function reviewGame(game) {
  return game.moves.map((m, ply) => {
    const lines = game.evals[ply], before = lines[0], after = game.evals[ply + 1][0];
    const isBest = before.pv[0] === m.uci;
    const winBefore = winFor(before, m.color), winAfter = winFor(after, m.color);
    const loss = isBest ? 0 : Math.max(0, winBefore - winAfter);
    const gap = lines[1] ? winBefore - winFor(lines[1], m.color) : 0;
    const recapture = m.captured && ply > 0 && game.moves[ply - 1].to === m.to;
    let cat = loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : isBest ? 'best' : 'good';
    if (isBest && gap >= 15 && !recapture) cat = 'only';
    const r = { ...m, ply, cat, loss, winBefore, winAfter, accuracy: moveAccuracy(loss), phase: phaseOf(m.before, ply), best: before.pv[0] || null };
    r.motif = isError(r) ? findMotif(m, before, after) : null;
    r.lowTime = m.clock !== null && game.base > 0 && m.clock < Math.max(10, game.base * 0.1);
    r.rushed = m.spent !== null && m.spent < 3 && !r.lowTime && r.phase !== 'opening';
    return r;
  });
}

/* ---------- Summaries and conclusions ---------- */
const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
const TIME_BUCKETS = [['עד 3 שנ׳', 0, 3], ['3–10 שנ׳', 3, 10], ['10–30 שנ׳', 10, 30], ['30–60 שנ׳', 30, 60], ['מעל דקה', 60, Infinity]];

export function outcome(game, side) {
  if (game.result === '1/2-1/2') return 'draw';
  if (game.result !== '1-0' && game.result !== '0-1') return null;
  return (game.result === '1-0') === (side === 'w') ? 'win' : 'loss';
}
// entries: [{ game, side }]. One entry summarizes a game, many give trends.
export function summarize(entries) {
  const games = entries.filter((e) => e.game.evals).map((e) => {
    const review = reviewGame(e.game);
    const moves = review.filter((m) => m.color === e.side).map((m) => ({ ...m, game: e.game, side: e.side }));
    const peak = Math.max(...review.map((m) => (m.color === e.side ? m.winAfter : 100 - m.winAfter)));
    return { ...e, moves, accuracy: mean(moves.map((m) => m.accuracy)), outcome: outcome(e.game, e.side), peak };
  }).filter((g) => g.moves.length);
  const all = games.flatMap((g) => g.moves), errors = all.filter(isError);
  const stat = (ms) => ({ n: ms.length, accuracy: mean(ms.map((m) => m.accuracy)), loss: sum(ms.map((m) => m.loss)), errors: ms.filter(isError).length });
  const group = (keys, of) => Object.fromEntries(keys.map((k) => [k, stat(all.filter((m) => of(m) === k))]));
  // Index 0 is the top-left square as this player sees the board.
  const heat = Array.from({ length: 64 }, () => ({ loss: 0, n: 0 }));
  for (const m of errors) {
    const f = m.to.charCodeAt(0) - 97, r = +m.to[1] - 1;
    const cell = heat[m.side === 'w' ? (7 - r) * 8 + f : r * 8 + (7 - f)];
    cell.loss += m.loss; cell.n++;
  }
  const s = {
    games, all, errors, heat, accuracy: mean(all.map((m) => m.accuracy)),
    cats: Object.fromEntries(Object.keys(CATS).map((k) => [k, all.filter((m) => m.cat === k).length])),
    phases: group(Object.keys(PHASES), (m) => m.phase),
    pieces: group(Object.keys(PIECES), (m) => m.piece),
    time: TIME_BUCKETS.map(([label, a, b]) => ({ label, ...stat(all.filter((m) => m.spent !== null && m.phase !== 'opening' && m.spent >= a && m.spent < b)) })),
  };
  s.conclusions = conclude(s);
  return s;
}
function conclude(s) {
  const out = [];
  const add = (key, title, tip, ms) => ms.length && out.push({ key, title, tip, count: ms.length, cost: sum(ms.map((m) => m.loss)), examples: [...ms].sort((a, b) => b.loss - a.loss).slice(0, 3) });
  for (const [key, m] of Object.entries(MOTIFS)) add(key, m.name, m.tip, s.errors.filter((e) => e.motif.key === key));
  add('lowTime', 'טעויות בלחץ זמן', 'שמור רזרבה: מהלך סביר ומהיר בזמן עדיף על מהלך מושלם שמשאיר אותך בלי שעון.', s.errors.filter((m) => m.lowTime));
  add('rushed', 'מהלכים מהירים מדי', 'היה לך זמן ושיחקת בפחות מ־3 שניות. עצור רגע כשהעמדה משתנה.', s.errors.filter((m) => m.rushed));
  const ph = Object.entries(s.phases).filter(([, p]) => p.n >= 5).sort((a, b) => a[1].accuracy - b[1].accuracy);
  if (ph.length > 1 && ph.at(-1)[1].accuracy - ph[0][1].accuracy >= 5) {
    add('phase', `השלב החלש: ${PHASES[ph[0][0]]}`, `דיוק ${Math.round(ph[0][1].accuracy)}% לעומת ${Math.round(ph.at(-1)[1].accuracy)}% בשלב ${PHASES[ph.at(-1)[0]]}.`, s.errors.filter((m) => m.phase === ph[0][0]));
  }
  const slipped = s.games.filter((g) => g.peak >= 80 && g.outcome && g.outcome !== 'win');
  add('convert', 'יתרון שלא הפך לניצחון', 'כשאתה מוביל: החלף כלים, פשט, ובטל קודם את האיום של היריב.', slipped.flatMap((g) => g.moves.filter((m) => isError(m) && m.winBefore >= 65)));
  return out.sort((a, b) => b.cost - a.cost).slice(0, 6);
}
export function openings(s) {
  const map = new Map();
  for (const g of s.games) {
    const name = g.game.opening.split(/[:,]/)[0].split(' ').slice(0, 3).join(' ') || 'לא ידוע';
    const o = map.get(name) || { name, n: 0, points: 0, rated: 0, acc: [] };
    o.n++; o.acc.push(g.accuracy);
    if (g.outcome) { o.rated++; o.points += g.outcome === 'win' ? 1 : g.outcome === 'draw' ? 0.5 : 0; }
    map.set(name, o);
  }
  return [...map.values()].map((o) => ({ ...o, accuracy: mean(o.acc), score: o.rated ? (100 * o.points) / o.rated : null })).sort((a, b) => b.n - a.n);
}

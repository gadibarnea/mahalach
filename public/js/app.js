import { Chess } from 'chess.js';
import * as C from './core.js';
import { SPRITE, board, xy } from './board.js';
import * as V from './charts.js';
import { LEVELS, analysePositions, evaluate } from './engine.js';
import { loadGames, saveGame, removeGame, pref } from './store.js';
import { takeShared, gameByLink, recentGames } from './incoming.js';

const $ = (s) => document.querySelector(s), main = $('#main');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ltr = (s) => `<bdi dir="ltr">${esc(s)}</bdi>`;
const S = { view: 'home', games: [], id: null, ply: -1, branch: null, sel: null, job: null, train: null, note: '', pending: null };
const user = () => pref('user') || '', level = () => (LEVELS[pref('level')] ? pref('level') : 'balanced');
const game = () => S.games.find((g) => g.id === S.id);
const cache = new WeakMap();
const review = (g) => { if (!g.evals) return null; if (!cache.has(g.evals)) cache.set(g.evals, C.reviewGame(g)); return cache.get(g.evals); };
const foe = (c) => (c === 'w' ? 'b' : 'w');
const turn = (fen) => fen.split(' ')[1];
const no = (m) => `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '…'} ${m.san}`;
const note = (t) => { S.note = t; draw(); };

/* ---------- Importing ---------- */
async function importText(text) {
  text = text.trim();
  if (!text) return;
  const looksPgn = /^\s*\[\w+\s+"/m.test(text) || /\b1\.\s*[a-hNBRQKO]/.test(text);
  if (!looksPgn && C.linkId(text)) {
    if (!user()) { S.pending = text; S.view = 'home'; return note('קיבלתי קישור למשחק. הזן את שם המשתמש שלך ב־chess.com כדי שאביא אותו.'); }
    note('מביא את המשחק מ־chess.com…');
    try { text = await gameByLink(text, user()); } catch (e) { return note(e.message + '. אפשר גם לשתף או להדביק את ה־PGN.'); }
  }
  // Drop any caption before the first tag.
  const at = text.search(/^\s*\[\w+\s+"/m);
  const { games, errors } = C.parseMany(at > 0 ? text.slice(at) : text);
  if (!games.length) return note('לא מצאתי משחק תקין. צריך טקסט PGN, קובץ ‎.pgn או קישור למשחק.');
  for (const g of games) {
    const old = S.games.find((o) => o.id === g.id);
    if (old) continue;
    g.side = user() && g.black.toLowerCase() === user().toLowerCase() ? 'b' : 'w';
    g.added = Date.now();
    S.games.push(g);
    try { await saveGame(g); } catch { S.note = 'אין גישה לאחסון בדפדפן, המשחקים לא יישמרו.'; }
  }
  S.note = errors.length ? `${errors.length} משחקים לא נקראו: ${errors[0].message}` : '';
  if (games.length === 1) { openGame(games[0].id); if (!game().evals) analyse([game()]); } else { S.view = 'home'; S.note ||= `נטענו ${games.length} משחקים.`; draw(); }
  return true;
}
function openGame(id, ply = -1) { Object.assign(S, { id, ply, view: 'game', branch: null, sel: null }); draw(); scrollTo(0, 0); }

async function analyse(list) {
  if (S.job) return;
  const ctl = new AbortController();
  S.job = { ctl, done: 0, total: 1, i: 0, n: list.length }; draw();
  try {
    for (const g of list) {
      S.job.i++; S.job.id = g.id;
      const evals = await analysePositions(C.positions(g), { nodes: LEVELS[level()], signal: ctl.signal, onResult: (d, t) => { S.job.done = d; S.job.total = t; progress(); } });
      g.evals = evals; g.level = level();
      await saveGame(g).catch(() => {});
      if (S.view !== 'train') draw();
    }
  } catch (e) { if (!ctl.signal.aborted) S.note = 'הניתוח נכשל: ' + e.message; }
  S.job = null; draw();
}
function progress() {
  const p = $('#prog'); if (!p) return;
  p.value = S.job.done / S.job.total; $('#progt').textContent = jobText();
}
const jobText = () => `${S.job.n > 1 ? `משחק ${S.job.i} מתוך ${S.job.n}, ` : ''}${S.job.done} מתוך ${S.job.total} עמדות`;
const jobCard = () => `<section class="job"><b>Stockfish מנתח</b><span id="progt">${jobText()}</span><progress id="prog" max="1" value="${S.job.done / S.job.total}"></progress><button id="stop" data-do="stop">עצירה</button></section>`;

/* ---------- Views ---------- */
// iPhone web apps cannot join the share sheet, so a Shortcut opens this address with the game in it.
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const shareBase = () => location.origin + location.pathname + '#pgn=';
const iosHelp = () => `<details class="ios" ${S.games.length ? '' : 'open'}><summary>שיתוף מ־chess.com באייפון</summary><p>הגדרה חד־פעמית באפליקציית ״קיצורי דרך״ (Shortcuts):</p><ol>
  <li>צור קיצור דרך חדש בשם ״מהלך״. בפרטים שלו (ⓘ) הפעל ״הצג בגיליון השיתוף״ (Show in Share Sheet).</li>
  <li>הוסף ״קבל טקסט מקלט״ (Get Text from Input), עם קלט קיצור הדרך.</li>
  <li>הוסף ״קידוד URL״ (URL Encode).</li>
  <li>הוסף ״טקסט״ (Text), הדבק בו את הכתובת, ומיד אחריה הכנס את המשתנה של הטקסט המקודד.<input id="base" dir="ltr" readonly aria-label="הכתובת לקיצור הדרך" value="${esc(shareBase())}"><button id="copybase" data-do="copybase">העתקת הכתובת</button></li>
  <li>הוסף ״פתח כתובות URL״ (Open URLs).</li></ol>
  <p>המשך להשתמש ב״מהלך״ בתוך Safari. סמל במסך הבית שומר משחקים בנפרד, ומה שתשתף לא יופיע בו.</p></details>`;
const played = (g) => ({ win: 'ניצחון', loss: 'הפסד', draw: 'תיקו' }[C.outcome(g, g.side)] || 'ללא תוצאה');
function home() {
  const open = S.games.filter((g) => !g.evals).length;
  return `<h1>המשחקים שלי</h1>
  <section class="import"><div><h2>הוספת משחק</h2><p>${ios ? 'שתף משחק דרך קיצור הדרך' : 'שתף משחק ישירות לאפליקציה המותקנת'}, הדבק PGN או קישור, או בחר קובץ.</p>
    <textarea id="pgn" dir="ltr" rows="4" aria-label="PGN או קישור" placeholder="PGN / https://www.chess.com/game/…"></textarea>
    <div class="btns"><button id="add" class="pri" data-do="add">הוספה</button><label class="btn">בחירת קובץ<input id="file" type="file" accept=".pgn,.txt,text/plain" multiple></label><button id="sample" data-do="sample">משחק לדוגמה</button></div>${ios ? iosHelp() : ''}</div>
    <div><h2>החשבון שלי</h2><p>שם המשתמש ב־chess.com קובע באיזה צד שיחקת. הוא נשמר רק במכשיר, ונשלח ל־chess.com כשמביאים משחקים.</p>
    <input id="user" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="שם משתמש ב־chess.com" placeholder="username" value="${esc(user())}">
    <div class="btns"><button id="saveuser" data-do="saveuser">שמירה</button><button id="recent" data-do="recent">הבאת 10 אחרונים</button></div>
    <label class="field">עומק הניתוח <select id="level">${[['fast', 'מהיר'], ['balanced', 'מאוזן'], ['deep', 'עמוק ואיטי']].map(([k, n]) => `<option value="${k}"${k === level() ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div></section>
  ${S.job ? jobCard() : open ? `<div class="btns"><button id="all" class="pri" data-do="all">ניתוח כל המשחקים שנותרו (${open})</button></div>` : ''}
  <ul class="games">${[...S.games].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.added - a.added).map((g) => {
    const s = g.evals && C.summarize([{ game: g, side: g.side }]), o = C.outcome(g, g.side), last = g.moves.at(-1);
    return `<li><button class="game" data-open="${g.id}">${board({ fen: last.after, flip: g.side === 'b', marks: { [last.to]: 'to' } })}<span><b>${ltr(g.white)} – ${ltr(g.black)}</b><small>${ltr(g.opening || 'פתיחה לא ידועה')}</small><small><i class="res r-${o}"></i>${played(g)}${g.date ? ' · ' + ltr(g.date.replace(/\./g, '/')) : ''}</small></span><strong>${s ? V.pct(s.accuracy) : '<small>לא נותח</small>'}</strong></button><button class="del" data-del="${g.id}" aria-label="מחיקת המשחק">×</button></li>`;
  }).join('') || '<li class="empty">עדיין אין משחקים. אפשר להתחיל מהמשחק לדוגמה.</li>'}</ul>`;
}
const strip = (title, line, flip, cls) => line.length ? `<h3>${title}</h3><div class="film">${line.slice(0, 5).map((m) => `<figure>${board({ fen: m.after, flip, marks: { [m.from]: 'from', [m.to]: 'to' }, arrows: [[m.from, m.to, cls]] })}<figcaption>${ltr(m.san)}</figcaption></figure>`).join('')}</div>` : '';

function gameView() {
  const g = game(); if (!g) return empty('בחר משחק מהרשימה כדי לראות אותו על הלוח.');
  const r = review(g), flip = g.side === 'b', m = S.ply >= 0 ? g.moves[S.ply] : null, a = r && m ? r[S.ply] : null;
  const b = S.branch, fen = b ? b.moves.at(-1).after : m ? m.after : g.moves[0].before;
  const line = b ? b.eval : g.evals?.[S.ply + 1]?.[0], win = line ? C.winWhite(line) : 50, lastMove = b ? b.moves.at(-1) : m;
  const marks = {}, arrows = [];
  if (lastMove) { marks[lastMove.from] = 'from'; marks[lastMove.to] = 'to'; }
  a?.motif && !b && a.motif.squares.forEach((q) => (marks[q] = 'danger'));
  if (b?.eval?.pv[0]) arrows.push([b.eval.pv[0].slice(0, 2), b.eval.pv[0].slice(2, 4), 'best']);
  else if (a && !b && a.loss >= 5) arrows.push([a.best.slice(0, 2), a.best.slice(2, 4), 'best']);
  const top = flip ? 'white' : 'black', bot = flip ? 'black' : 'white', name = (c) => `<div class="player"><i class="${c}"></i>${ltr(g[c])} <small>${esc(g[c + 'Elo'])}</small></div>`;
  let card;
  if (b) card = `<section class="card"><h2>מה אם?</h2><p>${b.moves.map((x) => ltr(x.san)).join(' ')}</p><p>${b.eval ? `הערכה: ${ltr(C.evalText(b.eval))}. החץ מראה את ההמשך הטוב ביותר.` : b.error ? esc(b.error) : 'Stockfish חושב…'}</p><div class="btns"><button id="back" class="pri" data-do="back">חזרה למשחק</button></div></section>`;
  else if (a) {
    const cat = C.CATS[a.cat], mot = a.motif && C.MOTIFS[a.motif.key];
    card = `<section class="card"><h2><b class="chip c-${a.cat}">${cat.symbol}</b>${ltr(no(a))} · ${cat.name}</h2>
      <div class="shift" role="img" aria-label="סיכויי הניצחון לפני ואחרי המהלך"><span>לפני</span>${V.pct(a.winBefore)}<span class="track"><i class="me" style="width:${a.winBefore}%"></i></span><span>אחרי</span>${V.pct(a.winAfter)}<span class="track"><i class="${a.loss >= 10 ? 'bad' : 'me'}" style="width:${a.winAfter}%"></i></span></div>
      ${mot ? `<p><b>${mot.name}.</b> ${mot.tip}</p>` : ''}
      ${a.loss >= 5 ? strip('מה היה עדיף', C.playLine(a.before, g.evals[a.ply][0].pv), flip, 'best') + strip('מה קורה אחרי המהלך ששוחק', C.playLine(a.after, g.evals[a.ply + 1][0].pv), flip, 'bad') : ''}</section>`;
  } else card = `<section class="card"><h2>${r ? 'תחילת המשחק' : 'המשחק עוד לא נותח'}</h2><p>${r ? 'התקדם במהלכים, או קפוץ לנקודת מפנה על הגרף. אפשר גם להזיז כלים על הלוח ולבדוק ״מה אם״.' : 'הניתוח רץ במכשיר שלך.'}</p>${r || S.job ? '' : '<div class="btns"><button id="run" class="pri" data-do="run">ניתוח המשחק</button></div>'}</section>`;
  const start = g.evals ? C.winFor(g.evals[0][0], g.side) : 50, side = flip ? 100 - win : win;
  return `<div class="play"><div class="left">${name(top)}<div class="evalbar" dir="ltr" role="img" aria-label="סיכויי הניצחון שלך ${Math.round(side)}%"><i style="width:${side}%"></i><span>${line ? esc(C.evalText(line)) : '–'}</span></div>
    ${board({ fen, flip, marks, arrows, live: true, dots: dots(fen), badge: a && !b ? [a.to, C.CATS[a.cat].symbol, a.cat] : null })}${name(bot)}
    <nav class="steps" dir="ltr">${[['first', '⏮', 'להתחלה'], ['prev', '◀', 'מהלך אחורה'], ['next', '▶', 'מהלך קדימה'], ['last', '⏭', 'לסוף']].map(([d, t, l]) => `<button id="${d}" data-do="${d}" aria-label="${l}">${t}</button>`).join('')}<button id="flip" data-do="flip" aria-label="החלפת הצד שלי">⇅</button></nav></div>
    <div class="right">${S.job ? jobCard() : ''}${card}${r ? `<section class="card"><h2>סיכויי הניצחון שלך</h2>${V.winChart(r, g.side, S.ply, chartWidth(true), start)}<div class="btns"><button id="turnp" data-do="perr">הטעות הקודמת</button><button id="turnn" class="pri" data-do="nerr">הטעות הבאה</button></div></section>` : ''}
    <div class="moves" dir="ltr" id="moves">${g.moves.map((x, i) => `${i % 2 ? '' : `<span>${i / 2 + 1}.</span>`}<button data-ply="${i}" class="${i === S.ply ? 'on' : ''}">${r ? `<i class="c-${r[i].cat}"></i>` : ''}${esc(x.san)}</button>`).join('')}</div></div></div>`;
}
const chartWidth = (half) => Math.min(main.clientWidth, 1200) * (half && innerWidth >= 900 ? 0.46 : 1) - 64;
const empty = (t) => `<section class="card"><h2>אין עדיין מה להציג</h2><p>${t}</p><div class="btns"><button id="gohome" class="pri" data-view="home">למשחקים שלי</button></div></section>`;
const legend = '<p class="legend"><i class="me"></i>אני <i class="foe"></i>היריב</p>';
const sec = (title, sub, body) => `<section class="card"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}${body}</section>`;

function lessons(s) {
  if (!s.conclusions.length) return sec('מסקנות', '', '<p>לא נמצאו טעויות משמעותיות. משחק נקי.</p>');
  const max = s.conclusions[0].cost;
  return `<h2 class="big">מה כדאי ללמוד מזה</h2><div class="lessons">${s.conclusions.map((c) => {
    const m = c.examples[0];
    return `<button class="lesson" data-open="${m.game.id}" data-at="${m.ply}">${board({ fen: m.before, flip: m.side === 'b', marks: Object.fromEntries((m.motif?.squares || []).map((q) => [q, 'danger'])), arrows: [[m.from, m.to, 'bad'], [m.best.slice(0, 2), m.best.slice(2, 4), 'best']] })}
      <span><b>${c.title}</b><span class="track"><i class="bad" style="width:${(100 * c.cost) / max}%"></i></span><small>${c.count === 1 ? 'פעם אחת' : c.count + ' פעמים'} · עלות ${Math.round(c.cost)} נקודות סיכוי</small><span>${c.tip}</span></span></button>`;
  }).join('')}</div><p class="legend"><i class="best"></i>המהלך העדיף <i class="bad"></i>המהלך ששוחק</p>`;
}
const common = (s, f) => `<div class="grid2">${sec('איכות המהלכים', 'אורך הפס: חלק מכלל המהלכים. המספר: כמות.', V.catBars(s, f) + (f ? legend : ''))}${sec('דיוק לפי שלב', '', V.phaseBars(s, f) + (f ? legend : ''))}
  ${sec('איפה הטעויות על הלוח', 'משבצות היעד של הטעויות, כשהצד שלך למטה. המספר: כמה טעויות.', V.heatmap(s))}${sec('איזה כלי עולה לך ביוקר', 'נקודות סיכוי שאבדו במהלכים של כל כלי.', V.pieceBars(s))}
  ${s.time.some((t) => t.n) ? sec('זמן חשיבה מול איבוד סיכויים', 'ממוצע נקודות שאבדו למהלך, אחרי הפתיחה.', V.timeBars(s)) : ''}</div>`;
function insights() {
  const g = game() || S.games.find((x) => x.evals); if (!g?.evals) return empty('נתח משחק אחד, וכאן יופיעו התובנות שלו.');
  const s = C.summarize([{ game: g, side: g.side }]), f = C.summarize([{ game: g, side: foe(g.side) }]);
  const dial = (v, n, c) => `<div class="dial ${c}" style="--v:${v ?? 0}"><b>${V.pct(v)}</b><span>${n}</span></div>`;
  return `<h1>תובנות מהמשחק</h1><p>${ltr(g.white)} – ${ltr(g.black)} · ${played(g)}</p><section class="hero">${dial(s.accuracy, 'הדיוק שלי', 'me')}${dial(f.accuracy, 'הדיוק של היריב', 'foe')}</section>${lessons(s)}${common(s, f)}<p class="fine">הדיוק מחושב כאן בנוסחה פתוחה, ולכן יכול להיות שונה מהמספר ב־chess.com.</p>`;
}
function trends() {
  const list = S.games.filter((g) => g.evals).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.added - b.added);
  if (list.length < 2) return empty('המגמות מופיעות אחרי ניתוח של שני משחקים לפחות.');
  const s = C.summarize(list.map((g) => ({ game: g, side: g.side }))), ops = C.openings(s).slice(0, 8);
  return `<h1>המגמות שלי ב־${list.length} משחקים</h1>${sec('דיוק לאורך זמן', 'מהמשחק הישן לחדש. נקודה פותחת את המשחק.', V.trendChart(s.games, chartWidth()) + '<p class="legend"><i class="r-win"></i>ניצחון <i class="r-draw"></i>תיקו <i class="r-loss"></i>הפסד</p>')}${lessons(s)}${common(s)}
  ${sec('הפתיחות שלי', 'אחוז הנקודות מהמשחקים שהסתיימו.', ops.map((o) => `<div class="row"><span class="lab">${ltr(o.name)} (${o.n})</span><span class="line"><span class="track"><i class="me" style="width:${o.score ?? 0}%"></i></span><em>${V.pct(o.score)}</em></span></div>`).join(''))}`;
}

/* ---------- Training on my own mistakes ---------- */
const solved = () => new Set(pref('solved') || []);
const tasks = () => S.games.filter((g) => g.evals).flatMap((g) => review(g).filter((m) => m.color === g.side && C.isError(m) && m.winBefore > 15).map((m) => ({ ...m, g, key: g.id + ':' + m.ply })));
function train() {
  const all = tasks(), done = solved(); if (!all.length) return empty('אחרי ניתוח, כל טעות שלך הופכת כאן לתרגיל.');
  S.train ??= { key: (all.find((t) => !done.has(t.key)) || all[0]).key, state: 'ask', hint: 0 };
  const T = S.train, t = all.find((x) => x.key === T.key) || all[0], flip = t.color === 'b', marks = {}, arrows = [], best = [t.best.slice(0, 2), t.best.slice(2, 4)];
  if (T.hint) marks[best[0]] = 'hint';
  if (T.hint > 1 || T.state === 'ok') arrows.push([...best, 'best']);
  if (T.move && T.state !== 'ok') { marks[T.move.from] = 'from'; marks[T.move.to] = 'to'; }
  if (T.reply) arrows.push([T.reply.slice(0, 2), T.reply.slice(2, 4), 'bad']);
  const fen = T.move ? T.move.after : t.before, mot = C.MOTIFS[t.motif.key];
  const msg = { ask: ['מצא מהלך טוב יותר', `במשחק שיחקת ${ltr(t.san)}. ${t.color === 'w' ? 'לבן' : 'שחור'} במסע.`], wait: ['Stockfish בודק…', ''], ok: ['נכון', `${mot.name}: ${mot.tip}`], no: ['לא הפעם', T.reply ? 'החץ האדום מראה את התשובה של היריב.' : 'יש מהלך טוב יותר.'], err: ['הבדיקה נכשלה', esc(T.error)] }[T.state];
  return `<h1>אימון מהטעויות שלי</h1><div class="play"><div class="left">${board({ fen, flip, marks, arrows, live: true, dots: T.state === 'ask' ? dots(fen) : [] })}</div><div class="right"><section class="card ${T.state}"><h2>${msg[0]}</h2><p>${msg[1]}</p>
    <div class="btns">${T.state === 'ask' ? '<button id="hint" data-do="hint">רמז</button>' : T.state === 'no' || T.state === 'err' ? '<button id="again" class="pri" data-do="again">ניסיון נוסף</button>' : ''}<button id="nextt" ${T.state === 'ok' ? 'class="pri"' : ''} data-do="nextt">לתרגיל הבא</button><button id="see" data-open="${t.g.id}" data-at="${t.ply}">למשחק</button></div></section>
    ${sec('התקדמות', `${all.filter((x) => done.has(x.key)).length} מתוך ${all.length} נפתרו`, `<div class="dots">${all.map((x, i) => `<button data-task="${x.key}" class="${done.has(x.key) ? 'done' : ''} ${x === t ? 'on' : ''}" aria-label="תרגיל ${i + 1}">${done.has(x.key) ? '✓' : i + 1}</button>`).join('')}</div>`)}</div></div>`;
}

/* ---------- Board input ---------- */
const boardFen = () => { if (S.view === 'train') { const t = tasks().find((x) => x.key === S.train?.key); return S.train?.state === 'ask' && t ? t.before : null; } const g = game(); return S.view !== 'game' || !g ? null : S.branch ? S.branch.moves.at(-1).after : S.ply >= 0 ? g.moves[S.ply].after : g.moves[0].before; };
const dots = (fen) => (S.sel ? [...new Set(new Chess(fen).moves({ square: S.sel, verbose: true }).map((m) => m.to))] : []);
function tapSquare(sq, sticky) {
  const fen = boardFen(); if (!fen) return;
  if (S.sel && S.sel !== sq && dots(fen).includes(sq)) { const from = S.sel; S.sel = null; return moveMade(C.playLine(fen, [from + sq])[0] || C.playLine(fen, [from + sq + 'q'])[0]); }
  const p = new Chess(fen).get(sq);
  S.sel = p && p.color === turn(fen) && (sticky || S.sel !== sq) ? sq : null; draw();
}
async function moveMade(m) {
  if (S.view === 'train') {
    const T = S.train, t = tasks().find((x) => x.key === T.key);
    T.move = m; T.state = 'wait'; T.reply = null; draw();
    try {
      let ok = m.uci === t.best, reply = null;
      if (!ok) { const [e] = await evaluate(m.after); ok = t.winBefore - C.winFor(e, m.color) < 4; reply = e.pv[0]; }
      T.state = ok ? 'ok' : 'no'; if (!ok) T.reply = reply;
      if (ok) { T.move = null; const d = solved(); if (T.hint < 2) d.add(t.key); pref('solved', [...d]); }
    } catch (e) { T.state = 'err'; T.error = e.message; }
    if (S.train === T) draw();
    return;
  }
  if (!S.branch && game().moves[S.ply + 1]?.uci === m.uci) { S.ply++; return draw(m); }
  const b = (S.branch = { moves: [...(S.branch?.moves || []), m], eval: null }); draw(m);
  try { b.eval = (await evaluate(m.after))[0]; } catch (e) { b.error = 'הבדיקה נכשלה: ' + e.message; }
  if (S.branch === b) draw();
}
function step(to) {
  const g = game(); if (!g) return;
  const old = S.ply; S.branch = null; S.sel = null; S.ply = Math.max(-1, Math.min(g.moves.length - 1, to));
  draw(S.ply === old + 1 ? g.moves[S.ply] : null);
}
function jumpError(dir) {
  const g = game(), list = review(g).filter((m) => m.color === g.side && C.isError(m)), hit = dir > 0 ? list.find((m) => m.ply > S.ply) : list.findLast((m) => m.ply < S.ply);
  if (hit) step(hit.ply); else note(dir > 0 ? 'אין עוד טעויות משמעותיות בהמשך.' : 'אין טעויות משמעותיות לפני המהלך הזה.');
}

/* ---------- Rendering and events ---------- */
function draw(moved) {
  const focus = document.activeElement?.id, typed = $('#pgn')?.value, name = $('#user')?.value;
  main.innerHTML = (S.note ? `<p class="note" role="status">${esc(S.note)}</p>` : '') + { home, game: gameView, insights, train, trends }[S.view]();
  if (typed && $('#pgn')) $('#pgn').value = typed;
  if (name && $('#user')) $('#user').value = name;
  document.querySelectorAll('#tabs button').forEach((b) => (b.dataset.view === S.view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  const on = $('#moves .on'), box = $('#moves');
  if (on) { box.scrollLeft = on.offsetLeft - box.clientWidth / 2; box.scrollTop = on.offsetTop - box.clientHeight / 2; }
  if (moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const flip = game().side === 'b', [a, b] = xy(moved.from, flip), [c, d] = xy(moved.to, flip);
    $(`#board [data-p="${moved.to}"] use`)?.animate([{ transform: `translate(${(a - c) * 100}px,${(b - d) * 100}px)` }, { transform: 'none' }], { duration: 170, easing: 'ease-out' });
  }
}
// Whatever is typed in the name field counts, even without pressing save.
function keepUser() {
  const name = $('#user')?.value.trim();
  if (name !== undefined && name !== user()) {
    pref('user', name);
    for (const g of S.games) { const u = name.toLowerCase(), side = g.black.toLowerCase() === u ? 'b' : g.white.toLowerCase() === u ? 'w' : g.side; if (side !== g.side) { g.side = side; saveGame(g).catch(() => {}); } }
  }
  return true;
}
const actions = {
  add: () => keepUser() && importText($('#pgn').value).then((ok) => { if (ok && $('#pgn')) $('#pgn').value = ''; }),
  sample: async () => importText(await (await fetch('sample.pgn')).text()),
  saveuser: () => {
    keepUser();
    const p = S.pending; S.pending = null; if (p && user()) importText(p); else note(user() ? 'נשמר.' : 'שם המשתמש נמחק.');
  },
  recent: async () => {
    keepUser(); if (!user()) return note('הזן קודם את שם המשתמש.');
    note('מביא משחקים מ־chess.com…'); try { await importText(await recentGames(user())); } catch (e) { note('לא הצלחתי להביא משחקים: ' + e.message); }
  },
  copybase: () => navigator.clipboard.writeText(shareBase()).then(() => { $('#copybase').textContent = 'הועתק'; }, () => $('#base').select()),
  stop: () => S.job?.ctl.abort(), run: () => analyse([game()]), all: () => analyse(S.games.filter((g) => !g.evals)),
  back: () => { S.branch = null; draw(); }, first: () => step(-1), prev: () => (S.branch ? actions.back() : step(S.ply - 1)), next: () => step(S.ply + 1), last: () => step(Infinity),
  flip: () => { const g = game(); g.side = foe(g.side); saveGame(g).catch(() => {}); draw(); }, perr: () => jumpError(-1), nerr: () => jumpError(1),
  hint: () => { S.train.hint++; draw(); }, again: () => { S.train = { key: S.train.key, state: 'ask', hint: S.train.hint }; draw(); },
  nextt: () => { const all = tasks(), d = solved(), i = all.findIndex((t) => t.key === S.train.key), rest = [...all.slice(i + 1), ...all.slice(0, i + 1)]; S.train = { key: (rest.find((t) => !d.has(t.key)) || rest[0]).key, state: 'ask', hint: 0 }; S.sel = null; draw(); },
};
let dragged = null;
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-do],[data-view],[data-open],[data-del],[data-ply],[data-task],#winchart'); if (!t) return;
  const d = t.dataset; S.note = '';
  if (d.do) actions[d.do]();
  else if (d.view) { S.view = d.view; S.sel = null; draw(); scrollTo(0, 0); }
  else if (d.open) openGame(d.open, d.at === undefined ? -1 : +d.at);
  else if (d.del) { if (t.dataset.sure) { S.games = S.games.filter((g) => g.id !== d.del); if (S.id === d.del) S.id = null; removeGame(d.del).catch(() => {}); draw(); } else { t.dataset.sure = 1; t.textContent = 'למחוק?'; } }
  else if (d.ply) step(+d.ply);
  else if (d.task) { S.train = { key: d.task, state: 'ask', hint: 0 }; S.sel = null; draw(); }
  else { const b = t.getBoundingClientRect(), w = t.viewBox.baseVal.width, x = ((e.clientX - b.left) / b.width) * w; step(Math.round(((x - 30) / (w - 42)) * d.n) - 1); }
});
const squareAt = (e) => { const b = $('#board')?.getBoundingClientRect(); if (!b) return null; const x = Math.floor(((e.clientX - b.left) / b.width) * 8), y = Math.floor(((e.clientY - b.top) / b.height) * 8); if (x < 0 || y < 0 || x > 7 || y > 7) return null; const flip = S.view === 'train' ? tasks().find((t) => t.key === S.train.key)?.color === 'b' : game().side === 'b'; return 'abcdefgh'[flip ? 7 - x : x] + (flip ? y + 1 : 8 - y); };
document.addEventListener('pointerdown', (e) => { if (e.button || !e.target.closest('#board')) return; dragged = { sq: squareAt(e), x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' }; });
document.addEventListener('pointermove', (e) => {
  if (!dragged || dragged.touch || Math.hypot(e.clientX - dragged.x, e.clientY - dragged.y) < 6) return;
  if (!dragged.on) { if (!boardFen() || new Chess(boardFen()).get(dragged.sq)?.color !== turn(boardFen())) { dragged = null; return; } dragged.on = true; S.sel = null; tapSquare(dragged.sq, true); }
  const k = 800 / $('#board').getBoundingClientRect().width, p = $(`#board [data-p="${dragged.sq}"] use`); if (p) p.style.transform = `translate(${(e.clientX - dragged.x) * k}px,${(e.clientY - dragged.y) * k}px)`;
});
document.addEventListener('pointerup', (e) => { const d = dragged; dragged = null; if (!d) return; const sq = squareAt(e); if (d.on) { if (sq && sq !== d.sq) tapSquare(sq); else draw(); } else if (sq === d.sq) tapSquare(sq); });
document.addEventListener('pointercancel', () => (dragged = null));
document.addEventListener('keydown', (e) => { if (S.view !== 'game' || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const k = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[e.key]; if (k) { e.preventDefault(); S.note = ''; actions[k](); } });
document.addEventListener('change', async (e) => { if (e.target.id === 'level') pref('level', e.target.value); if (e.target.id === 'file') importText((await Promise.all([...e.target.files].map((f) => f.text()))).join('\n\n')); });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; importText(f.length ? (await Promise.all(f.map((x) => x.text()))).join('\n\n') : e.dataTransfer.getData('text')); });
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; draw(); } });
const receive = async () => { const t = await takeShared().catch(() => null); if (t) await importText(t); };
addEventListener('hashchange', receive);

document.body.insertAdjacentHTML('afterbegin', SPRITE);
try { S.games = await loadGames(); } catch { S.note = 'אין גישה לאחסון בדפדפן, המשחקים לא יישמרו.'; }
draw();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
await receive();

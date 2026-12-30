// Ways a game reaches the app: phone share menu, link hash, or a chess.com game link.
import { linkId } from './core.js';

export async function takeShared() {
  if (location.hash.startsWith('#pgn=')) {
    const raw = location.hash.slice(5);
    history.replaceState(null, '', location.pathname);
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  if (!new URLSearchParams(location.search).has('shared')) return null;
  history.replaceState(null, '', location.pathname);
  const box = await caches.open('mahalach-inbox'), hit = await box.match('inbox');
  await box.delete('inbox');
  return hit ? hit.text() : null;
}
async function checkUser(user) {
  const r = await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(user.toLowerCase()));
  if (r.status === 404) throw new Error(`אין ב־chess.com משתמש בשם ${user}. בדוק את האיות`);
}
async function month(user, back) {
  const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back);
  const url = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const r = await fetch(url);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('chess.com לא ענה כרגע (' + r.status + ')');
  return (await r.json()).games.filter((g) => g.pgn && g.rules === 'chess');
}
export async function gameByLink(text, user) {
  await checkUser(user);
  const id = linkId(text);
  for (const back of [0, 1, 2]) {
    // The site URL carries a number, the PGN's own Link tag a UUID: accept either.
    const hit = (await month(user, back)).find((g) => linkId(g.url) === id || g.pgn.includes(`/${id}"`));
    if (hit) return hit.pgn;
  }
  throw new Error('המשחק לא נמצא בשלושת החודשים האחרונים של ' + user);
}
export async function recentGames(user, count = 10) {
  await checkUser(user);
  let games = await month(user, 0);
  if (games.length < count) games = [...(await month(user, 1)), ...games];
  if (!games.length) throw new Error('לא נמצאו משחקים אחרונים של ' + user);
  return games.slice(-count).map((g) => g.pgn).join('\n\n');
}

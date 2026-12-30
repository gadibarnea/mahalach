import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseMany, positions, terminalEval, reviewGame, summarize, winWhite, forkTargets, playLine, linkId } from '../public/js/core.js';
import { UciSession } from '../public/js/uci.js';
const text = readFileSync(new URL('./fixture.pgn', import.meta.url), 'utf8');

test('parses a multi-game chess.com export, clocks included', () => {
  const { games, errors } = parseMany(text);
  assert.equal(games.length, 2); assert.deepEqual(errors.map((e) => e.index), [3]);
  assert.equal(games[0].opening, 'Kings Pawn Opening Wayward Queen Attack');
  assert.deepEqual(games[0].moves.map((m) => m.spent), [1, 1.5, 5, 7.5, 10, 1, 3]);
});
test('win chances, mates, links and forks', () => {
  const { games } = parseMany(text);
  assert.equal(winWhite({ cp: 0, mate: null }), 50);
  assert.equal(winWhite(terminalEval(positions(games[0]).at(-1))[0]), 100);
  assert.equal(winWhite(terminalEval(positions(games[1]).at(-1))[0]), 0);
  assert.equal(linkId('look https://www.chess.com/game/live/123456789?x=1'), '123456789');
  assert.equal(linkId('https://www.chess.com/game/live/7d45dcbd-0403-11f2-838a-726d7001000f'), '7d45dcbd-0403-11f2-838a-726d7001000f');
  assert.equal(linkId('hello'), null);
  const [m] = playLine('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7']);
  assert.deepEqual(forkTargets(m).sort(), ['a8', 'e8']);
});
test('the real engine finds the allowed mate and builds conclusions', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))]);
  const s = new UciSession((l) => child.stdin.write(l + '\n'), () => child.kill());
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; const i = buf.lastIndexOf('\n'); if (i >= 0) { s.receive(buf.slice(0, i)); buf = buf.slice(i + 1); } });
  try {
    await s.init();
    const { games } = parseMany(text);
    for (const g of games) { g.evals = []; for (const f of positions(g)) g.evals.push(terminalEval(f) || await s.search(f, 40000)); }
    const r = reviewGame(games[0]);
    assert.equal(r[5].cat, 'blunder'); assert.equal(r[5].motif.key, 'allowedMate'); assert.equal(r[6].loss, 0);
    const t = summarize([{ game: games[0], side: 'b' }, { game: games[1], side: 'w' }]);
    assert.equal(t.conclusions[0].key, 'allowedMate'); assert.equal(t.conclusions[0].count, 2);
  } finally { s.close(); }
});

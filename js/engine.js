import { UciSession } from './uci.js';
import { terminalEval } from './core.js';

export const LEVELS = { fast: 60_000, balanced: 250_000, deep: 1_000_000 };

function open() {
  const worker = new Worker('vendor/stockfish-19-lite-single.js');
  const session = new UciSession((s) => worker.postMessage(s), () => worker.terminate());
  worker.onmessage = (e) => session.receive(e.data);
  worker.onerror = (e) => session.fail(new Error('טעינת המנוע נכשלה' + (e.message ? ': ' + e.message : '')));
  return session;
}
export async function analysePositions(fens, { nodes, onResult, signal }) {
  const evals = fens.map(terminalEval), todo = [...fens.keys()].filter((i) => !evals[i]);
  const cores = Math.floor((navigator.hardwareConcurrency || 4) / 2);
  const count = Math.min(todo.length, Math.max(1, Math.min(6, cores)));
  const sessions = Array.from({ length: count }, open);
  const stop = () => sessions.forEach((s) => s.close());
  signal.addEventListener('abort', stop);
  let next = 0, done = 0;
  try {
    await Promise.all(sessions.map(async (s) => {
      await s.init();
      while (next < todo.length) {
        const i = todo[next++];
        evals[i] = await s.search(fens[i], nodes);
        signal.throwIfAborted();
        onResult(++done, todo.length);
      }
    }));
  } finally { signal.removeEventListener('abort', stop); stop(); }
  return evals;
}
let live = null;
export async function evaluate(fen, nodes = LEVELS.balanced) {
  const t = terminalEval(fen);
  if (t) return t;
  const mine = (live ??= open().init());
  try { return await (await mine).search(fen, nodes); } catch (e) { if (live === mine) live = null; throw e; }
}

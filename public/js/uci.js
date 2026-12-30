// One UCI conversation over any transport (browser Worker, or a child process in tests).
export class UciSession {
  constructor(send, close) { this.send = send; this.end = close; this.waiters = []; this.info = null; this.queue = Promise.resolve(); }
  receive(text) {
    for (const line of String(text).split(/\r?\n/)) {
      if (this.info && line.startsWith('info ')) this.parseInfo(line);
      for (const w of [...this.waiters]) if (line.startsWith(w.prefix)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(); }
    }
  }
  fail(error) { this.dead = error; for (const w of this.waiters.splice(0)) w.reject(error); }
  ask(command, prefix) {
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((resolve, reject) => { this.waiters.push({ prefix, resolve, reject }); this.send(command); });
  }
  async init() {
    await this.ask('uci', 'uciok');
    this.send('setoption name MultiPV value 2');
    await this.ask('isready', 'readyok');
    return this;
  }
  parseInfo(line) {
    const score = line.match(/ score (cp|mate) (-?\d+)/), pv = line.match(/ pv (.+)$/);
    if (!score || !pv || / (lower|upper)bound/.test(line)) return;
    this.info[+(line.match(/ multipv (\d+)/)?.[1] ?? 1) - 1] = {
      cp: score[1] === 'cp' ? +score[2] : null, mate: score[1] === 'mate' ? +score[2] : null,
      pv: pv[1].trim().split(/\s+/).slice(0, 8),
    };
  }
  // Searches run one at a time; scores come back from White's point of view.
  search(fen, nodes) {
    const result = this.queue.then(async () => {
      this.info = [];
      this.send(`position fen ${fen}`);
      await this.ask(`go nodes ${nodes}`, 'bestmove');
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1, flip = (v) => (v === null ? null : v * sign || 0);
      const lines = this.info.filter(Boolean).map((l) => ({ ...l, cp: flip(l.cp), mate: flip(l.mate) }));
      this.info = null;
      if (!lines.length) throw new Error('המנוע לא החזיר הערכה');
      return lines;
    });
    this.queue = result.catch(() => {});
    return result;
  }
  close() { this.fail(new Error('המנוע נסגר')); this.end(); }
}

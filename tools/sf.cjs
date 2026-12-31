// 검증용 스톡피시 래퍼 (npm stockfish 19, lite-single)
const sfInit = require(process.env.STOCKFISH_NPM || 'stockfish');
module.exports = async function () {
  let listeners = [];
  const sf = sfInit('lite-single', (l) => listeners.forEach((f) => f(l)));
  const send = (c) => sf.processCommand ? sf.processCommand(c) : sf.postMessage(c);
  const waitFor = (pred) => new Promise((res) => { const f = (l) => { if (pred(l)) { listeners = listeners.filter((x) => x !== f); res(l); } }; listeners.push(f); });
  await new Promise((r) => setTimeout(r, 300));
  let w = waitFor((l) => l === 'uciok'); send('uci'); await w;
  w = waitFor((l) => l === 'readyok'); send('isready'); await w;
  return {
    async go(fen, depth = 16, multipv = 3, moves = "") {
      send(`setoption name MultiPV value ${multipv}`);
      send('ucinewgame'); send(`position fen ${fen}`);
      const w1 = waitFor((l) => l === 'readyok'); send('isready'); await w1;
      const lines = {};
      const f = (l) => { const m = String(l).match(/ depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/); if (m) lines[m[2]] = { depth: +m[1], cp: m[3] === 'cp' ? +m[4] : null, mate: m[3] === 'mate' ? +m[4] : null, pv: m[5].trim().split(' ') }; };
      listeners.push(f);
      const w2 = waitFor((l) => String(l).startsWith('bestmove'));
      send(`go depth ${depth}${moves ? " searchmoves " + moves : ""}`);
      await w2;
      listeners = listeners.filter((x) => x !== f);
      return Object.keys(lines).sort().map((k) => lines[k]);
    },
  };
};

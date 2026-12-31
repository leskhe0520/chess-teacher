import { createRequire } from 'module';
import { Engine } from '../js/engine.js';
import { Chess } from '../js/lib/chess.js';
import { analyzeUserMove, analyzeOpponentMove, uciToMove } from '../js/facts.js';
import { commentUserMove, commentOpponentMove, hintText } from '../js/coach.js';
import { pickOpponentMove } from '../js/opponent.js';
import { moveFeatures } from '../js/facts.js';
const require = createRequire(import.meta.url);
const sfInit = require('/home/claude/deps/node_modules/stockfish');
let cb = () => {};
const sf = sfInit('lite-single', (l) => cb(l));
const eng = new Engine({ send: (c) => sf.processCommand(c), onLine: (fn) => (cb = fn) });
await eng.init();

async function userMove(moves, uci, label) {
  const c = new Chess();
  for (const m of moves) c.move(m);
  const fenBefore = c.fen();
  const before = await eng.analyse(fenBefore, { depth: 12 });
  const mv = c.move({ from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] });
  const after = await eng.analyse(c.fen(), { depth: 12, multipv: 4 });
  const f = analyzeUserMove({ fenBefore, move: mv, before, after, plyIndex: moves.length });
  const out = commentUserMove(f);
  console.log(`\n[${label}] ${mv.san} cls=${f.cls} drop=${f.drop.toFixed(1)}`);
  console.log('  ' + out.lines.join(' / '));
  const opp = pickOpponentMove(after, c.turn(), 2);
  console.log('  opponent picks:', opp, ' arrows', JSON.stringify(out.arrows), 'punish', f.punishLine.join(' '));
  const bm = uciToMove(fenBefore, before.lines[0].pv[0]);
  console.log('  hint2:', hintText(bm, moveFeatures(fenBefore, bm, moves.length), 2).lines.join(' '));
}
const t0 = Date.now();
await userMove(['e4','e5','Qh5','Nc6','Bc4'], 'g8f6', 'scholar blunder');
await userMove(['e4','e5','Qh5','Nc6','Bc4'], 'd8e7', 'defend');
await userMove([], 'e2e4', 'opening e4');
await userMove(['e4','e5'], 'g1f3', 'develop');
await userMove(['e4','e5','Nf3','d6'], 'f3e5', 'hang knight?');
await userMove(['e4','e5','Nf3','Nc6','Bc4','Nd4'], 'f3e5', 'grab pawn trap');
await userMove(['e4','d5'], 'e4d5', 'capture');
await userMove(['e4','e5','Nf3','Nc6','Bc4','Nf6','Ng5','d5','exd5'], 'f6d5', 'fried liver allow');
// opponent move comment
{ const c = new Chess(); for (const m of ['e4','e5','Nf3']) c.move(m); const fb=c.fen(); const mv=c.move('d6');
  console.log('\n[opp]', commentOpponentMove(analyzeOpponentMove({fenBefore: fb, move: mv, plyIndex: 3})).lines); }
{ const c = new Chess(); for (const m of ['e4','e5','Nf3','Nc6','Bc4','Nf6']) c.move(m); const fb=c.fen(); const mv=c.move('Ng5');
  console.log('[opp attack f7]', commentOpponentMove(analyzeOpponentMove({fenBefore: fb, move: mv, plyIndex: 6})).lines); }
{ const c = new Chess('r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1'); const fb=c.fen(); const mv=c.move('Nxc7+');
  const o=analyzeOpponentMove({fenBefore: fb, move: mv, plyIndex: 20}); console.log('[opp fork]', commentOpponentMove(o).lines); }
console.log('time', Date.now()-t0, 'ms');
process.exit(0);

import { t as _t, LOCALE, LANG, LANGS, setLang, translateDom } from './i18n.js?v=20261229085707';
import { Chess } from './lib/chess.js?v=20261229085707';
import { Board, setBoardStyle, clack } from './board.js?v=20261229085707';
import { HybridEngine, pickEngineSize } from './engine.js?v=20261229085707';
import * as lichess from './lichess.js?v=20261229085707';
import { initHub, openHub, loadChallenges, renderAnalysis } from './hub.js?v=20261229085707';
import { analyzeUserMove, analyzeOpponentMove, uciToMove, moveFeatures, winPct, hangingPieces, threatAfter } from './facts.js?v=20261229085707';
import * as coach from './coach.js?v=20261229085707';
import { pickOpponentMove, LEVELS } from './opponent.js?v=20261229085707';
import { Voice } from './speech.js?v=20261229085707';
import { renderHome, showOnboarding } from './home.js?v=20261229085707';
import { pickLocal, hasLocal, LOCAL_COUNT } from './puzzle-bank.js?v=20261229085707';
import { OPENINGS } from './openings-data.js?v=20261229085707';
import { analyzeGame, renderReport } from './report.js?v=20261229085707';
import { renderInfo } from './info.js?v=20261229085707';
import { settings, gameStore, stats, history, mistakeBank, BOX_DAYS, activity, backup } from './store.js?v=20261229085707';
import { colorKo, jSan, moveNoun as moveNounKo } from './korean.js?v=20261229085707';
import { COURSE, ALL_LESSONS, buildLesson } from './lessons.js?v=20261229085707';
translateDom(); // index.html의 고정 문구를 현재 언어로

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opp = (c) => (c === 'w' ? 'b' : 'w');

const state = {
  chess: new Chess(),
  userColor: 'w',
  level: 2,
  phase: 'loading', // loading | idle | user | thinking | review | opp | over
  startFen: null,    // 처음 국면이 아닌 곳에서 시작한 게임이면 그 FEN
  view: null,        // 지난 수를 둘러보는 중이면 그 수 번호
  mode: 'coach',     // 'coach' 선생님 상대 | 'lichessAi' 리체스 AI 실제 대국
  aiLevel: 2,
  ended: false,
  hintStage: 0,
  radar: false,
  lastFacts: null,
  lastOut: null,
  tags: {}, // plyIndex -> cls
  animToken: 0,
};
const cache = new Map();
let engine;
const voice = new Voice(settings);

// ── 엔진 분석 (같은 국면은 캐시) ──
function analyse(fen, multipv = 1) {
  const key = fen.split(' ').slice(0, 4).join(' ') + '|' + multipv;
  if (!cache.has(key)) {
    const p = engine.analyse(fen, { multipv, depth: 12, movetime: 2500 });
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 300) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

// ── 리체스 오프닝 탐색기 ──
let tokenWarned = false;
async function bookMove(fen) {
  const s = settings.get();
  if (!s.lichessToken || !s.useBook || s.engineMode === 'local') return null;
  if (state.level >= 5 || state.chess.history().length >= 24) return null;
  const book = await lichess.explorer(fen, { token: s.lichessToken, level: state.level });
  if (!book) return null;
  if (book.error === 'token') {
    if (!tokenWarned) { tokenWarned = true; say([_t('m.ee752054')], { kind: 'warn', label: _t('m.e29d147e'), interrupt: false }); }
    return null;
  }
  showOpening(book.opening);
  const uci = lichess.pickBookMove(book);
  if (uci) setSource('explorer');
  return uci;
}

function showOpening(op) {
  const el = $('#opening');
  if (!el || !op) return;
  el.hidden = false;
  el.textContent = `📖 ${op.eco} ${op.name}`;
}

const SOURCE_TEXT = {
  cloud: _t('m.d007ec88'),
  tablebase: _t('m.721d8b14'),
  explorer: _t('m.8c233626'),
  local: _t('m.73fae71f'),
};
function setSource(src) {
  const el = $('#source');
  if (el) el.textContent = SOURCE_TEXT[src] || '';
}

// ── 리체스 AI 실제 대국 연결 ──
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const remote = { id: null, moves: [], status: 'started', winner: null, stream: null, waiters: [], ready: false, gen: 0, full: null, state: null, gone: null };
const isAi = () => state.mode === 'lichessAi';
const isHuman = () => state.mode === 'lichessHuman';
const isRemote = () => isAi() || isHuman();
const token = () => settings.get().lichessToken;
const localUcis = () => state.chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
const remoteStart = () => remote.initialFen || START_FEN;
const remoteUcis = () => lichess.normalizePv(remoteStart(), remote.moves);
const newGameChess = () => (state.startFen ? new Chess(state.startFen) : new Chess());
const remoteOver = () => remote.status && remote.status !== 'started' && remote.status !== 'created';

function notifyRemote() {
  remote.waiters = remote.waiters.filter((w) => { if (w.pred()) { w.resolve(true); return false; } return true; });
  // 리체스 쪽에서 게임이 끝났는데(기권 등) 내 차례로 기다리는 중이면 마무리
  if (isRemote() && remoteOver() && state.phase === 'user' && !state.ended) endGame();
  if (isHuman()) humanUpdate();
}
function waitRemote(pred, timeout = 0) {
  if (pred()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const w = { pred, resolve };
    remote.waiters.push(w);
    if (timeout) setTimeout(() => { remote.waiters = remote.waiters.filter((x) => x !== w); resolve(false); }, timeout);
  });
}
function closeRemote() {
  remote.stream?.close();
  remote.stream = null;
  remote.waiters.forEach((w) => w.resolve(false));
  remote.waiters = [];
}
function connectRemote(id, onFirst) {
  closeRemote();
  Object.assign(remote, { id, moves: [], status: 'started', winner: null, ready: false, full: null, state: null, gone: null, initialFen: null });
  remote.gen++;
  const open = () => {
    remote.stream = lichess.streamGame(token(), id, (ev) => {
      if (ev.type === 'gameFull') { remote.full = ev; remote.initialFen = ev.initialFen && ev.initialFen !== 'startpos' ? ev.initialFen : null; }
      if (ev.type === 'chatLine') { addChat(ev); return; }
      if (ev.type === 'opponentGone') { remote.gone = ev; humanUpdate(); return; }
      const st = ev.type === 'gameFull' ? ev.state : ev.type === 'gameState' ? ev : null;
      if (!st) return;
      remote.state = st;
      remote.stateAt = Date.now();
      remote.moves = st.moves ? st.moves.trim().split(/\s+/) : [];
      remote.status = st.status;
      remote.winner = st.winner || null;
      if (ev.type === 'gameFull' && !remote.ready) { remote.ready = true; onFirst?.(); }
      notifyRemote();
    }, () => {
      // 연결이 끊기면 대국이 진행 중일 때 다시 연결
      if (remote.id === id && isRemote() && !remoteOver()) setTimeout(() => { if (remote.id === id && isRemote()) open(); }, 2000);
    });
  };
  open();
}
// 리체스 기록에 맞춰 보드를 다시 세움
function rebuildFromRemote() {
  remote.gen++; // 기다리던 상대 수 대기는 무효
  const ucis = remoteUcis();
  state.startFen = remote.initialFen;
  state.chess = newGameChess();
  for (const u of ucis) state.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  for (const k of Object.keys(state.tags)) if (+k >= ucis.length) delete state.tags[k];
  board.setPosition(state.chess.fen());
  syncBoardDecor();
  board.clearAnnotations();
  refreshMarks();
  renderMoves();
  saveGame();
}
// 아직 리체스에 안 보낸 내 수를 보냄
async function pushUserMove() {
  const local = localUcis();
  const rem = remoteUcis();
  if (remoteOver()) return false;
  if (local.length <= rem.length && rem.slice(0, local.length).join() === local.join()) return true; // 이미 반영됨(상대 수까지 와 있을 수 있음)
  if (local.length === rem.length + 1 && local.slice(0, -1).join() === rem.join()) {
    const r = await lichess.boardMove(token(), remote.id, local[local.length - 1]);
    if (r.ok) { await waitRemote(() => remoteUcis().length >= local.length || remoteOver(), 8000); return true; }
  } else {
    rebuildFromRemote();
    return true;
  }
  return false;
}
// 새 게임을 시작하면 진행 중이던 리체스 대국은 정리
async function leaveRemoteGame() {
  if (isRemote() && remote.id && !remoteOver() && !state.ended) {
    const n = remote.moves.length;
    const r = n < 2 ? await lichess.boardAbort(token(), remote.id) : await lichess.boardResign(token(), remote.id);
    if (!r.ok && n < 2) await lichess.boardResign(token(), remote.id);
  }
  closeRemote();
  remote.id = null;
}
function levelLabel() {
  const opp = state.userColor === 'w' ? remote.full?.black : remote.full?.white;
  const who = isAi() ? _t('m.a268efdd', state.aiLevel) : isHuman() ? `${opp?.title ? opp.title + ' ' : ''}${opp?.name || _t('m.0e33b0bd')} (${opp?.rating || '?'}) · ${remote.full?.speed ? remote.full.speed : ''}` : _t('m.1858bfff', LEVELS[state.level]?.name || '', state.level);
  $('#level-label').textContent = _t('m.ca948462', who, colorKo(state.userColor));
}

// ── 끝난 게임을 리체스로 가져오기 ──
async function importToLichess() {
  const s = settings.get();
  if (!s.lichessToken || !s.autoImport) return null;
  const c = new Chess();
  for (const u of localUcis()) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const me = s.lichessUser || _t('m.811e0293');
  const teacher = _t('m.8c96db5d', state.level);
  const d = new Date();
  let result = '1/2-1/2';
  if (state.chess.isCheckmate()) result = state.chess.turn() === 'w' ? '0-1' : '1-0';
  c.setHeader('Event', _t('m.e6f73500'));
  c.setHeader('Site', location.origin + location.pathname);
  c.setHeader('Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`);
  c.setHeader('White', state.userColor === 'w' ? me : teacher);
  c.setHeader('Black', state.userColor === 'b' ? me : teacher);
  c.setHeader('Result', result);
  return lichess.importGame(s.lichessToken, c.pgn() + (c.pgn().trim().endsWith(result) ? '' : ' ' + result));
}

// ═════════════ 사람과의 실제 대국 ═════════════
let clockTimer = null;
const fmtClock = (ms) => {
  if (ms == null || ms > 1e9) return '∞';
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
function startClocks() {
  clearInterval(clockTimer);
  const render = () => {
    const st = remote.state;
    if (!st || !isHuman()) return;
    const turn = remoteUcis().length % 2 === 0 ? 'w' : 'b';
    const running = remoteUcis().length >= 2 && !remoteOver();
    const pass = running ? Date.now() - remote.stateAt : 0;
    const t = { w: st.wtime - (turn === 'w' ? pass : 0), b: st.btime - (turn === 'b' ? pass : 0) };
    const me = state.userColor, op = me === 'w' ? 'b' : 'w';
    const mineEl = $('#clock-me'), oppEl = $('#clock-opp');
    mineEl.textContent = _t('m.fb31f744', fmtClock(t[me]));
    oppEl.textContent = _t('m.fdb096e8', fmtClock(t[op]));
    mineEl.classList.toggle('run', running && turn === me);
    oppEl.classList.toggle('run', running && turn === op);
    mineEl.classList.toggle('low', t[me] < 20000);
  };
  render();
  clockTimer = setInterval(render, 200);
}
// ── 스톡피시 실전 모드 시계 ──
const lc = { on: false, t: { w: 0, b: 0 }, inc: 0, side: null, since: 0, timer: null };
function lcSetup(clock) {
  clearInterval(lc.timer);
  lc.on = !!(clock && clock.base);
  lc.t = clock?.t ? { ...clock.t } : { w: (clock?.base || 0) * 1000, b: (clock?.base || 0) * 1000 };
  lc.inc = (clock?.inc || 0) * 1000;
  lc.base = clock?.base || 0;
  lc.side = null;
  lcRender();
}
function lcLeft(c) { return lc.t[c] - (lc.side === c ? Date.now() - lc.since : 0); }
function lcRun(color) {
  if (!lc.on || state.ended) return;
  lc.side = color;
  lc.since = Date.now();
  clearInterval(lc.timer);
  lc.timer = setInterval(lcRender, 200);
  lcRender();
}
function lcPress(color) {
  if (!lc.on || lc.side !== color) return;
  lc.t[color] = lcLeft(color) + lc.inc;
  lc.side = null;
  clearInterval(lc.timer);
  lcRender();
}
function lcStop() { if (lc.side) lc.t[lc.side] = lcLeft(lc.side); lc.side = null; clearInterval(lc.timer); }
const lcSnapshot = () => (lc.on ? { base: lc.base, inc: lc.inc / 1000, t: { w: lcLeft('w'), b: lcLeft('b') } } : null);
function lcRender() {
  if (!lc.on || isHuman()) return;
  const me = state.userColor, op = opp(me);
  const mineEl = $('#clock-me'), oppEl = $('#clock-opp');
  mineEl.textContent = _t('m.fb31f744', fmtClock(lcLeft(me)));
  oppEl.textContent = _t('m.8a887093', fmtClock(lcLeft(op)));
  mineEl.classList.toggle('run', lc.side === me);
  oppEl.classList.toggle('run', lc.side === op);
  mineEl.classList.toggle('low', lcLeft(me) < 20000);
  if (lc.side && lcLeft(lc.side) <= 0 && !state.ended) lcFlag(lc.side);
}
function lcFlag(color) {
  lc.t[color] = 0;
  lcStop();
  const me = state.userColor;
  const other = opp(color);
  // 시간이 다 된 쪽의 상대가 메이트할 기물이 없으면 무승부
  const pcs = state.chess.board().flat().filter((p) => p && p.color === other && p.type !== 'k');
  const noMate = !pcs.length || (pcs.length === 1 && (pcs[0].type === 'n' || pcs[0].type === 'b'));
  const result = noMate ? 'draw' : color === me ? 'loss' : 'win';
  state.localEnd = { result, lines: [color === me ? (noMate ? _t('m.da0730f8') : _t('m.85bc38f0')) : _t('m.4bdce8b4')] };
  state.animToken++;
  setThinking(false);
  setActions([]);
  endGame();
}

// 상대의 무승부·무르기 제안, 접속 끊김 표시
function humanUpdate() {
  if (!isHuman() || state.ended) return;
  const st = remote.state || {};
  const op = state.userColor === 'w' ? 'b' : 'w';
  const box = $('#human-offers');
  const parts = [];
  if (st[`${op}draw`]) parts.push([_t('m.b11bf170'), [[_t('m.2f0e02c8'), () => lichess.api(`/api/board/game/${remote.id}/draw/yes`, { method: 'POST' })], [_t('m.09797ed8'), () => lichess.api(`/api/board/game/${remote.id}/draw/no`, { method: 'POST' })]]]);
  if (st[`${op}takeback`]) parts.push([_t('m.35f8e86a'), [[_t('m.2f0e02c8'), () => lichess.api(`/api/board/game/${remote.id}/takeback/yes`, { method: 'POST' })], [_t('m.09797ed8'), () => lichess.api(`/api/board/game/${remote.id}/takeback/no`, { method: 'POST' })]]]);
  if (remote.gone?.gone) parts.push([remote.gone.claimWinInSeconds > 0 ? _t('m.24079dda', remote.gone.claimWinInSeconds) : _t('m.9014c450'), remote.gone.claimWinInSeconds === 0 ? [[_t('m.6848cba1'), () => lichess.api(`/api/board/game/${remote.id}/claim-victory`, { method: 'POST' })], [_t('m.c775220b'), () => lichess.api(`/api/board/game/${remote.id}/claim-draw`, { method: 'POST' })]] : []]);
  box.innerHTML = '';
  for (const [text, btns] of parts) {
    const d = document.createElement('div');
    d.className = 'offer';
    d.innerHTML = `<span>${esc(text)}</span>`;
    for (const [label, fn] of btns) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = label; b.onclick = async () => { b.disabled = true; await fn(); }; d.appendChild(b); }
    box.appendChild(d);
  }
  // 리체스 상태가 바뀌었으면(무르기 수락 등) 보드 맞추기
  const rem = remoteUcis();
  if (rem.length < state.chess.history().length && state.phase !== 'thinking') {
    rebuildFromRemote();
    remote.waiters = remote.waiters.filter((w) => { if (w.pred()) { w.resolve(true); return false; } return true; });
    state.phase = state.chess.turn() === state.userColor ? 'user' : 'opp';
    updateButtons();
    say([_t('m.6b34135a')], { kind: 'info', speak: false });
    if (state.phase === 'opp') opponentTurn();
  }
}
function addChat(ev) {
  const log = $('#chat-log');
  const d = document.createElement('div');
  d.innerHTML = `<b>${esc(ev.username)}</b>: ${esc(ev.text)}`;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
}
async function loadChat() {
  $('#chat-log').innerHTML = '';
  const r = await lichess.api(`/api/board/game/${remote.id}/chat`);
  if (r.ok && Array.isArray(r.data)) r.data.forEach(addChat);
}
// 리체스에서 시작된 게임을 이 앱의 메인 보드에서 두기
async function startHumanGame(gameId) {
  if (remote.id === gameId && isRemote() && !state.ended) return;
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.08051310')); return; }
  if (isAi() && !state.ended && !remoteOver()) await leaveRemoteGame();
  state.animToken++;
  voice.stop();
  state.mode = 'lichessHuman';
  state.ended = false;
  state.tags = {};
  state.chess = new Chess();
  state.phase = 'opp';
  setActions([]);
  board.clearAnnotations();
  updateButtons();
  setThinking(true, _t('m.99afbe57'));
  connectRemote(gameId, () => {
    setThinking(false);
    const f = remote.full;
    const myId = (settings.get().lichessUser || '').toLowerCase();
    state.userColor = f.black?.id === myId ? 'b' : 'w';
    if (f.variant?.key && f.variant.key !== 'standard') {
      say([_t('m.3e2aaa10')], { kind: 'warn', label: _t('m.e29d147e') });
      window.open(lichess.gameUrl(gameId), '_blank');
      state.mode = 'coach';
      return showIdle();
    }
    board.setOrientation(state.userColor);
    rebuildFromRemote();
    levelLabel();
    updateEval(null);
    startClocks();
    loadChat();
    setSource('');
    refreshAnalysis();
    say([_t('m.47256310', (state.userColor === 'w' ? f.black : f.white)?.name || _t('m.0e33b0bd')), _t('m.1b7f62be')], { kind: 'info', label: _t('m.103823a3') });
    if (remoteOver()) return endGame();
    if (state.chess.turn() === state.userColor) { state.phase = 'user'; updateButtons(); } else opponentTurn();
  });
}

// ═════════════ 리체스 알림(도전·게임 시작) ═════════════
let eventStream = null;
function startEventStream() {
  eventStream?.close();
  eventStream = lichess.stream('/api/stream/event', (ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'gameStart') {
      const g = ev.game;
      if (!g || g.id === remote.id || g.source === 'ai') return;
      if (!g.compat?.board) { toast(_t('m.a47d4f60'), [[_t('m.e5637183'), () => window.open(lichess.gameUrl(g.gameId || g.id), '_blank')]]); return; }
      toast(_t('m.576f74b5', g.opponent?.username || _t('m.0e33b0bd')), [[_t('m.66d981bc'), () => { $('#dlg-hub').open && $('#dlg-hub').close(); startHumanGame(g.gameId || g.id); }], [_t('m.11117f4e'), () => window.open(lichess.gameUrl(g.gameId || g.id), '_blank')]], 0);
      if (!isRemote() || state.ended) { $('#dlg-hub').open && $('#dlg-hub').close(); startHumanGame(g.gameId || g.id); }
    } else if (ev.type === 'challenge') {
      const c = ev.challenge;
      const me = (settings.get().lichessUser || '').toLowerCase();
      if (!c || c.challenger?.id === me) return;
      toast(_t('m.1ed53e08', c.challenger?.name, c.challenger?.rating || '?', c.timeControl?.show || _t('m.98a1bf67'), c.rated ? _t('m.ecc10547') : _t('m.a8d84e82')), [
        [_t('m.2f0e02c8'), async () => { const r = await lichess.api(`/api/challenge/${c.id}/accept`, { method: 'POST' }); if (!r.ok) toast(`⚠️ ${r.error}`); }],
        [_t('m.09797ed8'), () => lichess.api(`/api/challenge/${c.id}/decline`, { method: 'POST', form: { reason: 'generic' } })],
      ], 0);
      loadChallenges();
    } else if (ev.type === 'challengeDeclined') {
      toast(_t('m.c3268893', ev.challenge?.destUser?.name || _t('m.0e33b0bd')));
      loadChallenges();
    }
  }, { onEnd: () => setTimeout(() => { if (settings.get().lichessToken) startEventStream(); }, 5000) });
}

// ═════════════ 메인 보드 복기 (선생님 해설) ═════════════
const rv = { on: false, fens: [], moves: [], idx: 0, userColor: 'w', title: '', tags: {}, token: 0 };
const START_POS = new Chess().fen();

function startReview({ fens, moves, userColor = 'w', title = '' }) {
  if (isRemote() && !state.ended && !remoteOver()) {
    toast(isHuman() ? _t('m.72d09d51') : _t('m.3f0d5000'));
    return false;
  }
  const real = moves.filter((m) => m && m.from && m.to && m.san);
  if (!real.length) { toast(_t('m.d7010a94')); return false; }
  state.animToken++;
  voice.stop();
  Object.assign(rv, { on: true, fens: fens.slice(0, real.length + 1), moves: real, idx: 0, userColor, title, tags: {} });
  state.phase = 'reviewing';
  setActions([]);
  board.clearAnnotations();
  board.setOrientation(userColor);
  $('#level-label').textContent = _t('m.ef1d4372', title || '');
  updateButtons();
  say([_t('m.7c0dc071'), _t('m.0f22ee27', colorKo(userColor))], { kind: 'info', label: _t('m.b3f6bf60') });
  reviewGo(0);
  return true;
}

async function reviewGo(i) {
  if (!rv.on) return;
  i = Math.max(0, Math.min(rv.fens.length - 1, i));
  const fwd = i === rv.idx + 1;
  rv.idx = i;
  const token = ++rv.token;
  const m = rv.moves[i - 1] || null;
  await board.setPosition(rv.fens[i], fwd ? m : null, fwd ? 260 : 0);
  board.setLastMove(m);
  const ch = new Chess(rv.fens[i]);
  if (ch.inCheck()) { const k = ch.board().flat().find((p) => p && p.type === 'k' && p.color === ch.turn()); board.setCheck(k.square); } else board.setCheck(null);
  board.setArrows([]);
  board.setMarks([]);
  renderReviewMoves();
  refreshAnalysis();
  $('#rv-pos').textContent = `${i} / ${rv.fens.length - 1}`;
  if (i === 0) { updateEval(50); return; }
  // 이 수를 선생님이 해설
  setThinking(true, _t('m.1c9eb4c2'));
  const fenBefore = rv.fens[i - 1];
  const fenAfter = rv.fens[i];
  const mover = m.color;
  try {
    const before = await analyse(fenBefore, 1);
    let after;
    const c = new Chess(fenAfter);
    if (c.isGameOver()) { const v = c.isCheckmate() ? 100 : 50; after = { terminal: { [mover]: v, [opp(mover)]: 100 - v }, lines: [] }; }
    else after = await analyse(fenAfter, 3);
    if (token !== rv.token || !rv.on) return;
    const f = analyzeUserMove({ fenBefore, move: m, before, after, plyIndex: i - 1, mode: settings.get().strictness });
    rv.tags[i - 1] = f.cls;
    renderReviewMoves();
    const out = coach.commentUserMove(f, { mode: 'all' });
    const mine = mover === rv.userColor;
    const no = Math.floor((i - 1) / 2) + 1;
    const head = `${no}${mover === 'w' ? '.' : '...'} ${m.san} — ${mine ? _t('m.fa80a0ed') : _t('m.b3bf3319')}`;
    const lines = mine ? out.lines : [_t('m.1afbf539', out.lines[0] || ''), ...out.lines.slice(1)];
    say([head, ...lines], { kind: f.cls, label: coach.CLS_LABEL[f.cls] || '' });
    board.setArrows(out.arrows);
    board.setMarks(out.marks || []);
    const w = after.terminal ? after.terminal[rv.userColor] : winPct(after.lines?.[0], rv.userColor);
    updateEval(w);
  } catch {
    if (token === rv.token) say([_t('m.9e73e3cf', m.san)], { kind: 'warn', speak: false });
  } finally {
    if (token === rv.token) setThinking(false);
  }
}

function renderReviewMoves() {
  const box = $('#moves');
  let html = '';
  for (let k = 0; k < rv.moves.length; k += 2) {
    const cell = (j) => {
      const mv = rv.moves[j];
      if (!mv) return '<span></span>';
      const tag = rv.tags[j] ? `<i class="tag ${rv.tags[j]}" title="${coach.CLS_LABEL[rv.tags[j]] || ''}"></i>` : '';
      return `<span class="rv-mv ${rv.idx === j + 1 ? 'cur' : ''}" data-rv="${j + 1}">${esc(mv.san)}${tag}</span>`;
    };
    html += `<div class="mv"><span class="no">${k / 2 + 1}.</span>${cell(k)}${cell(k + 1)}</div>`;
  }
  box.innerHTML = html;
  box.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

function endReview() {
  if (!rv.on) return;
  rv.on = false;
  rv.token++;
  setThinking(false);
  board.clearAnnotations();
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && (saved.mode === 'coach' || (saved.mode === 'lichessAi' && token()))) restoreGame(saved);
  else showIdle();
}

// 복기하던 국면에서 선생님과 이어 두기
function continueFromReview() {
  if (!rv.on) return;
  const c = new Chess(rv.fens[rv.idx]);
  if (c.isGameOver()) { toast(_t('m.567ed3c3')); return; }
  rv.on = false;
  rv.token++;
  if (isRemote()) { closeRemote(); remote.id = null; }
  state.animToken++;
  if (token()) { startAiGame(rv.userColor, 'auto', { fen: c.fen(), intro: [_t('m.8fc586c0')] }); return; }
  state.localAuto = true;
  startGame(c.turn(), autoLocalLevel().level, [_t('m.3705cc3c')], { mode: 'coach', fen: c.fen() });
}

function reviewCurrentGame() {
  const c = newGameChess();
  const fens = [c.fen()];
  const moves = [];
  for (const u of localUcis()) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); moves.push(m); fens.push(c.fen()); }
  startReview({ fens, moves, userColor: state.userColor, title: _t('m.458cb251') });
}

// ═════════════ 🧩 메인 보드 퍼즐 ═════════════
// 들어오면 바로 한 문제, 맞히면 2초 뒤 다음 문제. 주제별 퍼즐 결과는 리체스 퍼즐 레이팅에 반영.
const PZ_THEMES = [
  ['mix', _t('m.467a0406')], ['mateIn1', _t('m.43db329b')], ['mateIn2', _t('m.0eb5f56c')], ['mateIn3', _t('m.c88522a3')], ['fork', _t('m.307c6035')], ['pin', _t('m.1b7309fa')],
  ['skewer', _t('m.18ddb093')], ['hangingPiece', _t('m.3751ffe7')], ['discoveredAttack', _t('m.816f114f')], ['backRankMate', _t('m.1e14539b')],
  ['sacrifice', _t('m.86e748a9')], ['trappedPiece', _t('m.66ac4357')], ['opening', _t('m.463e644e')], ['middlegame', _t('m.298fe7ec')], ['endgame', _t('m.cfd0773f')],
  ['short', _t('m.ea090400')], ['long', _t('m.d01115e7')], ['defensiveMove', _t('m.e86a2438')], ['quietMove', _t('m.0c56486d')],
];
const PZ_THEME_KO = Object.fromEntries([...PZ_THEMES, ['crushing', _t('m.aa6b25a6')], ['advantage', _t('m.73b126ac')], ['equality', _t('m.52892b24')], ['deflection', _t('m.da5cc048')], ['attraction', _t('m.71243e73')], ['promotion', _t('m.2aa01451')], ['doubleCheck', _t('m.b53cdc4b')], ['kingsideAttack', _t('m.d8c20396')], ['exposedKing', _t('m.5fa3e8e4')], ['smotheredMate', _t('m.2a17f3f1')], ['intermezzo', _t('m.c9e16364')], ['zugzwang', _t('m.adaeccc5')], ['queenEndgame', _t('m.4b75cd62')], ['rookEndgame', _t('m.385290cd')], ['pawnEndgame', _t('m.3dd8f0b4')], ['mate', _t('m.9eb923bb')], ['oneMove', _t('m.f2a23c7a')], ['veryLong', _t('m.57863dfa')], ['discoveredCheck', _t('m.577701cf')], ['attackingF2F7', _t('m.50aea621')], ['xRayAttack', _t('m.2e1aca05')], ['clearance', _t('m.f1d6c415')], ['interference', _t('m.bb856036')], ['capturingDefender', _t('m.61f68e8d')]]);
const pz = { cur: null, queue: [], key: '', token: 0, tried: 0, solved: 0, streak: 0, timer: null, drill: null };
// 문제를 푼 뒤 주제별 한 줄 교훈
const PZ_TIP = {
  fork: _t('m.d8ffe163'),
  pin: _t('m.a011bad8'),
  skewer: _t('m.84023a0e'),
  discoveredAttack: _t('m.aacab722'),
  doubleCheck: _t('m.f25695ac'),
  hangingPiece: _t('m.58685a9a'),
  sacrifice: _t('m.15b03d45'),
  backRankMate: _t('m.bbe7457a'),
  smotheredMate: _t('m.1bef277f'),
  mateIn1: _t('m.b1b881eb'),
  mateIn2: _t('m.d5166f6f'),
  mateIn3: _t('m.f645bb87'),
  promotion: _t('m.c8b74d20'),
  quietMove: _t('m.fd947a20'),
  long: _t('m.a0eb89c1'),
};
const pzTip = (themes = []) => { const k = themes.find((t) => PZ_TIP[t]); return k ? `💡 ${PZ_TIP[k]}` : ''; };

function startPuzzles() {
  if (!token() && !LOCAL_COUNT) { pz.drill = null; needLogin(_t('m.cf69a135'), { k: 'puzzle' }).then((ok) => ok && startPuzzles()); return; }
  if (!pz.drill) pz.local = !token();
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.8bc571cf')); return; }
  if (['opp', 'thinking', 'review'].includes(state.phase)) { toast(_t('m.9c7b998a')); return; }
  if (state.phase === 'puzzle') return;
  if (isRemote() && !state.ended) { closeRemote(); } // 진행 중인 AI 대국은 퍼즐을 마치면 다시 이어서 둬요
  if (rv.on) { rv.on = false; rv.token++; }
  state.animToken++;
  voice.stop();
  bestToken++;
  hideBestExplain();
  $('#ana-panel').hidden = true;
  state.view = null;
  $('#view-note').hidden = true;
  setActions([]);
  state.phase = 'puzzle';
  $('#evalbar').hidden = true;
  $('#pz-theme').value = settings.get().pzTheme || 'mix';
  $('#pz-theme').hidden = !!pz.drill;
  $('#pz-end').textContent = pz.drill ? _t('m.9917d025') : _t('m.aa1dc409');
  $('#pz-diff').value = settings.get().pzDiff || 'normal';
  updateButtons();
  nextPuzzle();
}

async function nextPuzzle() {
  if (state.phase !== 'puzzle') return;
  clearTimeout(pz.timer);
  const tok = ++pz.token;
  const dr = pz.drill;
  if (dr && dr.tried >= dr.n) return drillSummary();
  let angle = dr ? dr.angles[dr.ai] : ($('#pz-theme').value || 'mix');
  const diff = $('#pz-diff').value || 'normal';
  // 오프라인 문제: 로그인 안 했을 때, 단원 평가, 강의 연습 주제가 앱에 충분할 때
  const useLocal = LOCAL_COUNT && (dr ? (dr.exam || hasLocal(dr.angles) || !token()) : pz.local);
  if (useLocal) {
    pz.recent = pz.recent || new Set();
    const near = dr?.ladder ? dr.ladder[Math.min(dr.tried, dr.ladder.length - 1)] : null;
    const j = pickLocal({ angles: dr ? dr.angles : [angle], diff: dr?.exam ? dr.diff || 'normal' : diff, seen: settings.get().localPz || {}, recent: pz.recent, near });
    if (!j) { say([_t('m.d42238a9')], { kind: 'warn', label: _t('m.cf69a135') }); return; }
    pz.recent.add(j.puzzle.id);
    if (pz.recent.size > 40) pz.recent.delete(pz.recent.values().next().value);
    loadPuzzle(j, 'local');
    return;
  }
  const key = `${angle}|${diff}`;
  if (key !== pz.key) { pz.queue = []; pz.key = key; }
  while (!pz.queue.length) {
    setThinking(true, _t('m.4743ac92'));
    const r = await lichess.api(`/api/puzzle/batch/${encodeURIComponent(angle)}`, { query: { nb: 10, difficulty: diff } });
    setThinking(false);
    if (tok !== pz.token || state.phase !== 'puzzle') return;
    pz.queue = r.ok ? (r.data?.puzzles || []) : [];
    if (pz.queue.length) break;
    // 강의 연습: 이 주제가 없으면 다음 대체 주제로
    if (dr && dr.ai < dr.angles.length - 1) { dr.ai++; angle = dr.angles[dr.ai]; pz.key = `${angle}|${diff}`; continue; }
    if (dr && angle !== 'mix') { dr.angles.push('mix'); dr.ai = dr.angles.length - 1; angle = 'mix'; pz.key = `${angle}|${diff}`; continue; }
    say([_t('m.e5842169', r.error || ''), _t('m.31a580f4')], { kind: 'warn', label: _t('m.cf69a135') }); return;
  }
  loadPuzzle(pz.queue.shift(), angle);
}

function loadPuzzle(j, angle) {
  const p = j.puzzle;
  let c;
  try { c = p.fen ? new Chess(p.fen) : null; } catch { c = null; }
  let last = null;
  if (!c) {
    const g = new Chess();
    try { g.loadPgn(j.game.pgn); } catch {}
    const h = g.history({ verbose: true });
    last = h[h.length - 1] || null;
    c = new Chess(g.fen());
  } else if (p.lastMove) {
    last = { from: p.lastMove.slice(0, 2), to: p.lastMove.slice(2, 4), san: String(j.game?.pgn || '').trim().split(/\s+/).pop() };
  }
  const color = c.turn();
  pz.cur = { ...p, angle, color, step: 0, failed: false, done: false, revealed: 0, wrong: 0, startFen: c.fen() };
  state.chess = c;
  state.userColor = color;
  state.tags = {};
  board.setOrientation(color);
  board.setPosition(c.fen());
  board.clearAnnotations();
  board.setLastMove(last);
  syncBoardDecor();
  if (last) board.setLastMove(last);
  renderMoves(true);
  const themes = (p.themes || []).map((t) => PZ_THEME_KO[t] || t).slice(0, 4).join(' · ');
  const stars = '★'.repeat(Math.max(1, Math.min(5, Math.round((p.rating - 600) / 350)))) ;
  $('#level-label').textContent = pz.drill ? `${pz.drill.exam ? '📝' : '📚'} ${pz.drill.title} ${pz.drill.exam ? '' : _t('m.0fb235cf')}${pz.drill.tried + 1}/${pz.drill.n} · ${p.local ? _t('m.bcc1f610', stars) : _t('m.12f00af6', p.rating)}` : p.local ? _t('m.c8ca3105', stars) : _t('m.a01ea521', p.id, p.rating);
  say([
    _t('m.5fcb8be1', colorKo(color)),
    ...(last?.san ? [_t('m.7a40723f', jSan(last.san, '을'))] : []),
    p.local ? (pz.drill?.exam ? _t('m.3c3fe1b0') : _t('m.9a70a6df', themes ? ` · ${themes}` : '')) : _t('m.095c54f2', p.rating, themes ? ` · ${themes}` : ''),
    pzScore(),
  ], { kind: 'info', label: _t('m.cf9196d4') });
  setActions([[_t('m.5fd78364'), revealPuzzle], [_t('m.6d72fdde'), nextPuzzle]]);
}
const pzScore = () => _t('m.0311d412', pz.tried, pz.solved, pz.streak);

async function puzzleMove(from, to) {
  const p = pz.cur;
  if (!p || p.done || state.chess.turn() !== p.color) return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  const want = lichess.normalizePv(state.chess.fen(), [p.solution[p.step]])[0];
  let m = legal.find((x) => x.from + x.to + (x.promotion || '') === want) || legal.find((x) => !x.promotion || x.promotion === 'q');
  const uci = m.from + m.to + (m.promotion || '');
  const t = new Chess(state.chess.fen());
  t.move({ from: m.from, to: m.to, promotion: m.promotion });
  const mateAlt = t.isCheckmate();
  if (uci !== want && !mateAlt) {
    p.failed = true;
    p.wrong++;
    board.render();
    say([_t('m.762e539c', m.san), p.wrong >= 2 ? _t('m.ced8b7d5') : _t('m.fe24d54b')], { kind: 'mistake', label: _t('m.cf69a135') });
    return;
  }
  const fenBefore = state.chess.fen();
  const mv = state.chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  await board.setPosition(state.chess.fen(), mv, 220);
  board.setArrows([]);
  syncBoardDecor();
  renderMoves(true);
  p.step++;
  // 이 수가 왜 좋은지 짧게
  const ft = moveFeatures(fenBefore, mv, 0);
  const why = ft.mate ? _t('m.7ab913fd') : ft.fork.length >= 2 ? _t('m.223b5320') : ft.check ? _t('m.5e527cd4') : ft.capture ? _t('m.9b9194a9', mv.san) : _t('m.58a8df77');
  if (p.step >= p.solution.length || mateAlt) return finishPuzzle(!p.failed);
  say([`✅ ${why}`, _t('m.a73365b0')], { kind: 'best', label: _t('m.cf69a135'), speak: false });
  await sleep(500);
  const reply = lichess.normalizePv(state.chess.fen(), [p.solution[p.step]])[0];
  const rm = state.chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
  await board.setPosition(state.chess.fen(), rm, 260);
  syncBoardDecor();
  renderMoves(true);
  p.step++;
  if (p.step >= p.solution.length) return finishPuzzle(!p.failed);
  say([_t('m.92a9b588', jSan(rm.san, '으로'))], { kind: 'info', label: _t('m.cf69a135') });
}

async function revealPuzzle() {
  const p = pz.cur;
  if (!p || p.done) return;
  p.failed = true;
  p.revealed++;
  const u = lichess.normalizePv(state.chess.fen(), [p.solution[p.step]])[0];
  if (p.revealed === 1 && u) {
    board.setArrows([[u.slice(0, 2), u.slice(2, 4), 'green', 22]]);
    say([_t('m.046d14ef'), _t('m.2e8a3f03')], { kind: 'hint', label: _t('m.66028d97') });
    return;
  }
  // 남은 정답 수순 재생
  for (let i = p.step; i < p.solution.length; i++) {
    const x = lichess.normalizePv(state.chess.fen(), [p.solution[i]])[0];
    if (!x) break;
    const mv = state.chess.move({ from: x.slice(0, 2), to: x.slice(2, 4), promotion: x[4] });
    await board.setPosition(state.chess.fen(), mv, 280);
    syncBoardDecor();
    renderMoves(true);
    await sleep(550);
  }
  p.step = p.solution.length;
  finishPuzzle(false);
}

async function finishPuzzle(win) {
  const p = pz.cur;
  if (p.done) return;
  p.done = true;
  pz.tried++;
  if (win) { pz.solved++; pz.streak++; } else pz.streak = 0;
  activity.touch('puzzle');
  if (pz.drill) { pz.drill.tried++; if (win) pz.drill.solved++; }
  let rating = '';
  if (p.local) {
    const lp = { ...(settings.get().localPz || {}) };
    lp[p.id] = win ? 1 : 0;
    settings.set({ localPz: lp });
  } else if (p.angle) {
    const r = await lichess.api(`/api/puzzle/batch/${p.angle}`, { method: 'POST', json: { solutions: [{ id: p.id, win, rated: true }] } });
    const rd = r.data?.rounds?.[0];
    if (r.ok && rd?.ratingDiff != null) rating = _t('m.5a78d4fe', rd.ratingDiff >= 0 ? '+' : '', rd.ratingDiff, r.data?.glicko ? ` → ${Math.round(r.data.glicko.rating)}` : '');
  }
  if (state.phase !== 'puzzle' || pz.cur !== p) return;
  const drillDone = pz.drill && pz.drill.tried >= pz.drill.n;
  setActions(drillDone ? [[_t('m.adf4169b'), drillSummary, 'primary']] : [[_t('m.a684abb7'), nextPuzzle, 'primary'], ...(pz.drill ? [[_t('m.46cc875f'), endPuzzles]] : []), ...(p.local ? [] : [[_t('m.64b21f35'), () => window.open(`https://lichess.org/training/${p.id}`, '_blank')]])]);
  if (win) {
    const tip = pzTip(p.themes);
    say([_t('m.1a1f3713'), ...(tip ? [tip] : []), ...(rating ? [rating] : []), pzScore(), tip ? _t('m.cfa55025') : _t('m.44cb21f0')], { kind: 'win', label: _t('m.cf69a135') });
    const id = p.id;
    pz.timer = setTimeout(() => { if (state.phase === 'puzzle' && pz.cur?.id === id) nextPuzzle(); }, drillDone ? 1200 : tip ? 3200 : 2000);
  } else {
    say([_t('m.86983250'), ...(pzTip(p.themes) ? [pzTip(p.themes)] : []), ...(rating ? [rating] : []), pzScore(), _t('m.cc0cebf3')], { kind: 'info', label: _t('m.cf69a135') });
  }
}

function drillSummary() {
  const d = pz.drill;
  if (!d) return;
  clearTimeout(pz.timer);
  const rate = d.tried ? Math.round((d.solved / d.tried) * 100) : 0;
  if (d.exam === 'placement') {
    const levels = [[_t('m.072032df'), 1, 'board', _t('m.11229938')], [_t('m.3f25ba4f'), 2, 'backrank', _t('m.838cd9f2')], [_t('m.77d05a0d'), 3, 'fork', _t('m.3fec12e2')], [_t('m.2fa89ae4'), 5, 'pawns', _t('m.6096f5d7')], [_t('m.5f6cf8e4'), 7, 'm-ladder', _t('m.977e50ee')]];
    const k = d.solved <= 3 ? 0 : d.solved <= 6 ? 1 : d.solved <= 8 ? 2 : d.solved <= 10 ? 3 : 4;
    const [name, lvl, lesson, where] = levels[k];
    settings.set({ placement: { level: name, score: d.solved, date: Date.now() }, startLesson: lesson, localAdapt: { ...(settings.get().localAdapt || {}), level: Math.max(lvl, 1), wins: 0, losses: 0 } });
    activity.touch('exam');
    say([_t('m.97b2b7e3', d.tried, d.solved), _t('m.e427f6f9', name, where), _t('m.b445ce19', Math.max(lvl, 1))], { kind: 'win', label: _t('m.260c3553') });
    setActions([[_t('m.c47057e8'), () => { pz.drill = null; startLesson(lesson); }, 'primary'], [_t('m.4051a04c'), () => { pz.drill = null; showIdle(); }]]);
    return;
  }
  if (d.exam) {
    const ex = { ...(settings.get().exams || {}) };
    const best = Math.max(ex[d.exam] || 0, rate);
    ex[d.exam] = best;
    settings.set({ exams: ex });
    activity.touch('exam');
    say([_t('m.18c4e711', d.title, d.tried, d.solved, rate), rate >= 70 ? _t('m.5e20d213') : _t('m.8e8c570c'), _t('m.0e0b0d25', best)], { kind: rate >= 70 ? 'win' : 'info', label: _t('m.3b379fad') });
    setActions([[_t('m.032119bb'), () => { endPuzzles(); }, 'primary'], [_t('m.1974a08d'), () => { d.tried = 0; d.solved = 0; nextPuzzle(); }]]);
    return;
  }
  say([_t('m.e38970c8', d.title, d.tried, d.solved, rate), rate >= 70 ? _t('m.292ab454') : _t('m.36cf56ac')], { kind: rate >= 70 ? 'win' : 'info', label: _t('m.18cd89b9') });
  setActions([[_t('m.46cc875f'), endPuzzles, 'primary'], [_t('m.07b5c0bf'), () => { d.n += d.n0; nextPuzzle(); }]]);
}

function endPuzzles() {
  clearTimeout(pz.timer);
  pz.token++;
  pz.cur = null;
  if (pz.drill?.exam) {
    pz.drill = null; pz.key = ''; pz.queue = [];
    showIdle();
    openLessons();
    return;
  }
  if (pz.drill) {
    const { back, tried } = pz.drill;
    pz.drill = null;
    pz.key = '';
    pz.queue = [];
    state.phase = 'idle';
    startLesson(back.id, back.i, { afterDrill: tried > 0 });
    return;
  }
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && (saved.mode === 'coach' || (saved.mode === 'lichessAi' && token()))) restoreGame(saved);
  else showIdle([_t('m.f23b3f11')]);
}

// ═════════════ 체스 강의 ═════════════
const ls = { L: null, steps: [], i: 0, k: 0, token: 0, wrong: 0, awaiting: false, solved: false };
const lsDone = () => settings.get().lessonsDone || {};

const LV_NAME = { l1: _t('m.072032df'), l2: _t('m.3f25ba4f'), l3: _t('m.77d05a0d'), l4: _t('m.2fa89ae4'), l5: _t('m.5f6cf8e4') };
const LESSON_LV = { basics: 'l1', mates: 'l1', tactics: 'l2', openings: 'l2', thinking: 'l2', strategy: 'l3', endgames: 'l3', games: 'l3', mates2: 'l3', tactics2: 'l4', endgames2: 'l4', strategy2: 'l4', openings2: 'l4', games2: 'l5', 'ocourse-e4w': 'l3', 'ocourse-e4b': 'l3', 'ocourse-d4w': 'l4', 'ocourse-d4b': 'l4', patterns: 'l2', practice: 'l3', games3: 'l5', practical: 'l3', xmates: 'l2', xpawns: 'l3', xrooks: 'l4', xqueens: 'l5', workbook: 'l3', games4: 'l5', xattack: 'l4', 'enc-sicilian': 'l4', 'enc-e4e5': 'l4', 'enc-e4other': 'l4', 'enc-qg': 'l4', 'enc-indian': 'l5', 'enc-flank': 'l5', structures: 'l4', yrepeat: 'l3', strategy3: 'l4', games5: 'l5' };
const LESSON_PATH = [
  { name: _t('m.072032df'), goal: _t('m.ee826004'), secs: ['basics', 'mates'] },
  { name: _t('m.324a3fc1'), goal: _t('m.04340588'), secs: ['xmates', 'yrepeat'] },
  { name: _t('m.3f25ba4f'), goal: _t('m.1da72204'), secs: ['tactics', 'openings', 'thinking', 'patterns'] },
  { name: _t('m.77d05a0d'), goal: _t('m.cf59d1b5'), secs: ['strategy', 'endgames', 'xpawns', 'practical', 'mates2', 'practice', 'workbook', 'games'] },
  { name: _t('m.2fa89ae4'), goal: _t('m.dcb767c7'), secs: ['tactics2', 'endgames2', 'strategy2', 'openings2', 'ocourse-e4w', 'ocourse-e4b', 'xrooks', 'xattack', 'structures', 'strategy3', 'enc-e4e5', 'enc-sicilian', 'enc-e4other'] },
  { name: _t('m.5f6cf8e4'), goal: _t('m.7112f929'), secs: ['ocourse-d4w', 'ocourse-d4b', 'games2', 'games3', 'games4', 'games5', 'xqueens', 'enc-qg', 'enc-indian', 'enc-flank'] },
];
function openLessons() {
  const dlg = $('#dlg-lessons');
  const done = lsDone();
  const total = ALL_LESSONS.length;
  const n = ALL_LESSONS.filter((l) => done[l.id]).length;
  const last = settings.get().lessonLast;
  const lastL = last && ALL_LESSONS.find((l) => l.id === last.id);
  $('#ls-progress').innerHTML = _t('m.36533bc8', Math.round((n / total) * 100), total, n, lastL ? _t('m.5c7fcdde', esc(lastL.t)) : '');
  $('#ls-openings').onclick = () => { dlg.close(); openOpenings(); };
  const exams = settings.get().exams || {};
  const LV = LESSON_LV;
  // 🗺️ 학습 경로: 단계별 순서대로 다음 강의를 추천
  const pathHtml = LESSON_PATH.map((st, k) => {
    const ls = st.secs.flatMap((id) => COURSE.find((c) => c.id === id)?.lessons || []);
    const d = ls.filter((l) => done[l.id]).length;
    const next = ls.find((l) => !done[l.id]);
    const cur = !next ? 'clear' : (LESSON_PATH.slice(0, k).every((p) => p.secs.flatMap((id) => COURSE.find((c) => c.id === id)?.lessons || []).every((l) => done[l.id])) ? 'now' : '');
    return `<div class="lp-step ${cur}"><span class="lp-dot">${cur === 'clear' ? '✓' : k + 1}</span><div><b>${st.name}</b> <small>${d}/${ls.length}</small><div class="ls-bar"><i style="width:${Math.round((d / Math.max(1, ls.length)) * 100)}%"></i></div><small class="muted">${st.goal}</small>${next ? `<button class="btn small${cur === 'now' ? ' primary' : ''}" data-ls="${next.id}">${cur === 'now' ? '▶ ' : ''}${esc(next.t)}</button>` : _t('m.212a709e')}</div></div>`;
  }).join('');
  const pct = (sec) => Math.round((sec.lessons.filter((l) => done[l.id]).length / sec.lessons.length) * 100);
  const chips = `<div class="ls-chips">${COURSE.map((sec) => `<button class="ls-chip lv-${LV[sec.id] || ''}" data-jump="${sec.id}"><b>${esc(sec.title.split('·')[0].trim())}</b> ${esc((sec.title.split('·')[1] || '').trim())}<i style="--p:${pct(sec)}"></i></button>`).join('')}</div>`;
  $('#ls-list').innerHTML = _t('m.b92d7370', n < total ? 'open' : '', pathHtml) + chips + COURSE.map((sec) => `<section class="ls-sec" id="sec-${sec.id}"><div class="ls-sec-head"><h3><span class="lv lv-${LV[sec.id] || ''}">${LV_NAME[LV[sec.id]] || ''}</span> ${esc(sec.title)}${exams[sec.id] >= 70 ? _t('m.24da85fc') : ''}</h3>${LOCAL_COUNT ? _t('m.a23ceb9b', sec.id, exams[sec.id] != null ? _t('m.c54f75d3', exams[sec.id]) : '') : ''}</div><p class="muted">${esc(sec.desc)}</p><div class="ls-grid">${
    sec.lessons.map((l, j) => `<button class="ls-card${done[l.id] ? ' done' : ''}" data-ls="${l.id}"><b>${j + 1}. ${esc(l.t)}</b><small>${esc(l.d)}</small><em>${done[l.id] ? _t('m.c07aba07') : _t('m.0606bc2f', l.s.length)}</em></button>`).join('')
  }</div></section>`).join('');
  $('#ls-list').onclick = (e) => {
    const ex = e.target.closest('[data-exam]')?.dataset.exam;
    if (ex) return startExam(ex);
    const j = e.target.closest('[data-jump]')?.dataset.jump;
    if (j) return document.getElementById(`sec-${j}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const id = e.target.closest('[data-ls]')?.dataset.ls;
    if (id) { dlg.close(); startLesson(id); }
  };
  if (lastL) $('#ls-resume').onclick = () => { dlg.close(); startLesson(last.id, last.i || 0); };
  dlg.showModal();
}

// 📖 오프닝 백과 (lichess chess-openings, CC0)
const OPEN_KO = [['Najdorf', _t('m.2a93db4f')], ['Dragon', _t('m.baad2ca9')], ['Sveshnikov', _t('m.35747d68')], ['Scheveningen', _t('m.3c63c75b')], ['Taimanov', _t('m.61d87ce1')], ['Alapin', _t('m.89bff1fe')], ['Winawer', _t('m.b75c1e1b')], ['Tarrasch', _t('m.5e672d12')], ['Berlin', _t('m.f7513a61')], ['Marshall', _t('m.e18ac58a')], ['Fried Liver', _t('m.8686c5c5')], ['Stonewall', _t('m.df9d9b71')], ['Exchange', _t('m.e152bfa1')], ['Sicilian', _t('m.03e25238')], ['French', _t('m.09300e51')], ['Caro-Kann', _t('m.ff9db809')], ['Ruy Lopez', _t('m.4a188b3d')], ['Italian', _t('m.d7f18e71')], ['Scotch', _t('m.0f3f55fe')], ['King\'s Gambit', _t('m.0de71861')], ['Queen\'s Gambit', _t('m.6c931f5a')], ['Slav', _t('m.74dc8f37')], ['Semi-Slav', _t('m.f4c07803')], ['Catalan', _t('m.c6f7e2e0')], ['Nimzo-Indian', _t('m.22cc683b')], ['Queen\'s Indian', _t('m.b97923a5')], ['King\'s Indian', _t('m.5bd39c9f')], ['Grünfeld', _t('m.4e4de474')], ['Benoni', _t('m.73e3c094')], ['Dutch', _t('m.d142b8b7')], ['English', _t('m.7416e964')], ['Pirc', _t('m.d8bb14de')], ['Modern', _t('m.b67a77bd')], ['Alekhine', _t('m.c99ee7f6')], ['Scandinavian', _t('m.662260fb')], ['Petrov', _t('m.becd0059')], ['Philidor', _t('m.396baceb')], ['Vienna', _t('m.78690a5a')], ['Two Knights', _t('m.5b66c3ff')], ['Four Knights', _t('m.84f5d20b')], ['Evans', _t('m.4a4901be')], ['London', _t('m.71f0c245')], ['Réti', _t('m.a80b8ad3')], ['Bird', _t('m.bbe85ad2')], ['Benko', _t('m.76c5aa6c')], ['Budapest', _t('m.79dbeef5')], ['Englund', _t('m.b54879eb')], ['Owen', _t('m.2b8c53dc')], ['Trompowsky', _t('m.c1323ba7')], ['Colle', _t('m.507ff762')], ['Danish', _t('m.5f29d17d')], ['Ponziani', _t('m.871ed9c5')], ['Bishop\'s Opening', _t('m.8acd6ce7')], ['Center Game', _t('m.1971f399')], ['Latvian', _t('m.e9bbd6b6')], ['Elephant', _t('m.67acbb80')]];
const koOpening = (name) => { const hit = OPEN_KO.find(([en]) => name.includes(en)); return hit ? hit[1] : ''; };
function openOpenings() {
  const dlg = $('#dlg-openings');
  const draw = () => {
    const q = $('#op-q').value.trim().toLowerCase();
    const eco = $('#op-eco').value;
    const list = OPENINGS.filter(([e, n, mv]) => (!eco || e[0] === eco) && (!q || n.toLowerCase().includes(q) || e.toLowerCase() === q || koOpening(n).includes(q) || mv.toLowerCase().startsWith(q)));
    $('#op-count').textContent = _t('m.b1166a37', list.length.toLocaleString());
    $('#op-list').innerHTML = list.slice(0, 150).map(([e, n, mv]) => { const ko = koOpening(n); const i = OPENINGS.findIndex((x) => x[1] === n && x[2] === mv); return `<button class="op-row" data-op="${i}"><b>${e}</b><span>${esc(n)}${ko ? ` <em>${ko}</em>` : ''}</span><small>${esc(mv.split(' ').slice(0, 12).map((x, k) => (k % 2 ? x : `${k / 2 + 1}.${x}`)).join(' '))}${mv.split(' ').length > 12 ? ' …' : ''}</small></button>`; }).join('') + (list.length > 150 ? _t('m.1a4ac929') : '');
  };
  if (!dlg.dataset.ready) {
    dlg.dataset.ready = '1';
    $('#op-q').oninput = draw;
    $('#op-eco').onchange = draw;
    $('#op-list').onclick = (e) => {
      const i = e.target.closest('[data-op]')?.dataset.op;
      if (i == null) return;
      const [eco, name, mv] = OPENINGS[+i];
      const c = new Chess(); const fens = [c.fen()]; const moves = [];
      for (const san of mv.split(' ')) { moves.push(c.move(san)); fens.push(c.fen()); }
      dlg.close();
      if (startReview({ fens, moves, userColor: 'w', title: `${eco} ${name}` })) {
        say([`📖 ${eco} ${name}${koOpening(name) ? ` (${koOpening(name)})` : ''}`, _t('m.be554875', moves.length)], { kind: 'info', label: _t('m.508983a9') });
      }
    };
  }
  draw();
  dlg.showModal();
  setTimeout(() => $('#op-q').focus(), 50);
}

// 🎯 좌표 훈련: 30초 동안 불러 주는 칸을 최대한 많이 누르기
const co = { target: null, score: 0, miss: 0, end: 0, timer: null, color: 'w', running: false };
const FILES = 'abcdefgh';
function startCoords() {
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.7d6fdda9')); return; }
  if (['opp', 'thinking', 'review'].includes(state.phase)) { toast(_t('m.40c599f2')); return; }
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  ls.token++; mr.token++; clearTimeout(pz.timer); pz.token++; pz.drill = null;
  if (rv.on) { rv.on = false; rv.token++; }
  if (isRemote() && !state.ended) closeRemote();
  state.animToken++;
  voice.stop();
  state.phase = 'coord';
  $('#evalbar').hidden = true;
  updateButtons();
  board.setOrientation(co.color);
  board.setPosition('8/8/8/8/8/8/8/8 w - - 0 1');
  board.clearAnnotations();
  board.setLastMove(null);
  renderMoves(true);
  $('#level-label').textContent = _t('m.32077dc0');
  say([_t('m.21c6d443'), _t('m.769365f0', settings.get().coordBest?.[co.color] || 0)], { kind: 'info', label: _t('m.32077dc0') });
  setActions([[_t('m.6c76204f'), coordGo, 'primary'], [_t('m.9f16d742', co.color === 'w' ? _t('m.394a2b7d') : _t('m.89d5348b')), () => { co.color = co.color === 'w' ? 'b' : 'w'; startCoords(); }]]);
  $('#coord-target').hidden = true;
}
function coordNext() {
  let t;
  do { t = FILES[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); } while (t === co.target);
  co.target = t;
  $('#coord-target').textContent = t;
}
function coordGo() {
  Object.assign(co, { score: 0, miss: 0, running: true, end: Date.now() + 30000 });
  $('#coord-target').hidden = false;
  coordNext();
  setActions([[_t('m.be74584d'), endCoords]]);
  clearInterval(co.timer);
  co.timer = setInterval(() => {
    const left = Math.max(0, co.end - Date.now());
    $('#level-label').textContent = _t('m.2e809780', Math.ceil(left / 1000), co.score);
    if (!left) coordStop();
  }, 200);
}
function coordClick(sq) {
  if (!co.running) return false;
  if (sq === co.target) { co.score++; board.setMarks([[sq, 'chance']]); clack('move'); coordNext(); }
  else { co.miss++; board.setMarks([[sq, 'danger'], [co.target, 'hint']]); }
  return false;
}
function coordStop() {
  clearInterval(co.timer);
  co.running = false;
  $('#coord-target').hidden = true;
  board.setMarks([]);
  const best = { ...(settings.get().coordBest || {}) };
  const isBest = co.score > (best[co.color] || 0);
  if (isBest) { best[co.color] = co.score; settings.set({ coordBest: best }); }
  activity.touch('coord');
  say([_t('m.43e8521d', co.score, co.miss ? _t('m.622c4351', co.miss) : ''), isBest ? _t('m.a01c9eb7') : _t('m.e3b3a351', best[co.color] || 0), co.score >= 20 ? _t('m.2de27cc1') : _t('m.20fbc2ab')], { kind: isBest ? 'win' : 'info', label: _t('m.32077dc0') });
  setActions([[_t('m.044fd9e3'), coordGo, 'primary'], [_t('m.1cefe9c6', co.color === 'w' ? _t('m.394a2b7d') : _t('m.89d5348b')), () => { co.color = co.color === 'w' ? 'b' : 'w'; startCoords(); }], [_t('m.4643521d'), endCoords]]);
}
function endCoords() {
  clearInterval(co.timer);
  co.running = false;
  $('#coord-target').hidden = true;
  showIdle();
}

// 📝 단원 평가: 그 부의 주제로 오프라인 문제 10개
const EXAM_THEMES = {
  basics: ['hangingPiece', 'mateIn1', 'oneMove'], mates: ['mateIn1', 'mateIn2', 'backRankMate', 'smotheredMate'],
  tactics: ['fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'hangingPiece', 'sacrifice'], openings: ['opening'],
  strategy: ['middlegame'], endgames: ['endgame'], thinking: ['mix'], games: ['long', 'sacrifice'], games3: ['long', 'sacrifice', 'mateIn2'], games4: ['long', 'sacrifice', 'mateIn2'], games5: ['long', 'sacrifice', 'mateIn2'], workbook: ['mix'], xattack: ['sacrifice', 'long'], xmates: ['mateIn1', 'mateIn2'], xpawns: ['endgame'], xrooks: ['endgame'], xqueens: ['endgame'], structures: ['middlegame'], strategy3: ['middlegame'], yrepeat: ['endgame'], 'enc-sicilian': ['opening'], 'enc-e4e5': ['opening'], 'enc-e4other': ['opening'], 'enc-qg': ['opening'], 'enc-indian': ['opening'], 'enc-flank': ['opening'], practical: ['mix', 'defensiveMove'],
  mates2: ['mateIn2', 'mateIn3', 'mateIn1'], tactics2: ['sacrifice', 'long', 'discoveredAttack', 'doubleCheck', 'fork'],
  endgames2: ['endgame'], strategy2: ['middlegame', 'long'], openings2: ['opening'], games2: ['long', 'sacrifice'],
};
const EXAM_DIFF = { basics: 'easiest', mates: 'easier', tactics: 'normal', openings: 'normal', strategy: 'normal', endgames: 'normal', thinking: 'normal', games: 'harder', mates2: 'normal', tactics2: 'harder', endgames2: 'harder', strategy2: 'harder', openings2: 'normal', games2: 'hardest' };
// 🧭 실력 진단: 쉬운 문제부터 점점 어려운 문제 12개
function startPlacement() {
  if (!LOCAL_COUNT) return;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  ls.token++;
  state.phase = 'idle';
  pz.drill = { angles: ['mix'], ai: 0, n: 12, n0: 12, tried: 0, solved: 0, back: null, exam: 'placement', title: _t('m.260c3553'), ladder: [700, 800, 950, 1050, 1200, 1300, 1450, 1550, 1700, 1850, 2000, 2200] };
  pz.queue = []; pz.key = '';
  startPuzzles();
}
function startExam(secId) {
  const sec = COURSE.find((x) => x.id === secId);
  if (!sec || !LOCAL_COUNT) return;
  $('#dlg-lessons').close();
  ls.token++;
  state.phase = 'idle';
  pz.drill = { angles: EXAM_THEMES[secId] || ['mix'], ai: 0, n: 10, n0: 10, tried: 0, solved: 0, back: null, exam: secId, diff: EXAM_DIFF[secId] || 'normal', title: _t('m.5cc089d9', sec.title.split('·')[1]?.trim() || sec.title) };
  pz.queue = []; pz.key = '';
  startPuzzles();
}

function startLesson(id, stepIdx = 0, { afterDrill = false } = {}) {
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.0871bd81')); return; }
  if (['opp', 'thinking', 'review'].includes(state.phase)) { toast(_t('m.654b27c9')); return; }
  const L = ALL_LESSONS.find((l) => l.id === id);
  if (!L) return;
  let steps;
  try { steps = buildLesson(L); } catch (e) { console.error(e); toast(_t('m.6b7c1bcb')); return; }
  if (state.phase === 'puzzle') { clearTimeout(pz.timer); pz.token++; pz.cur = null; }
  if (isRemote() && !state.ended) closeRemote();
  if (rv.on) { rv.on = false; rv.token++; }
  state.animToken++;
  voice.stop();
  bestToken++;
  hideBestExplain();
  $('#ana-panel').hidden = true;
  state.view = null;
  $('#view-note').hidden = true;
  state.phase = 'lesson';
  $('#evalbar').hidden = true;
  ls.L = L; ls.steps = steps;
  updateButtons();
  const i = Math.min(stepIdx, steps.length - 1);
  if (afterDrill && i >= steps.length - 1) { showStep(i).then(() => { say([_t('m.0db6231f')], { kind: 'win', label: `📚 ${L.t}` }); finishLesson(); }); return; }
  showStep(afterDrill ? i + 1 : i);
}

function startDrill(st) {
  if (!token() && !LOCAL_COUNT) { needLogin(_t('m.301556ee'), { k: 'lesson', id: ls.L.id, i: ls.i }); return; }
  const back = { id: ls.L.id, i: ls.i };
  ls.token++;
  state.phase = 'idle';
  pz.drill = { angles: st.drill.split('|'), ai: 0, n: st.n || 8, n0: st.n || 8, tried: 0, solved: 0, back, title: ls.L.t };
  pz.queue = []; pz.key = '';
  startPuzzles();
}

function goMarks(sq, fen) {
  const c = new Chess(fen);
  const p = c.get(sq);
  if (!p) return [];
  const f = fen.split(' '); f[1] = p.color; f[3] = '-';
  let t; try { t = new Chess(f.join(' ')); } catch { return []; }
  return [...new Set(t.moves({ square: sq, verbose: true }).map((m) => m.to))].map((to) => [to, t.get(to) ? 'capture-dot' : 'dot']);
}
const ARROW_COL = { g: 'green', r: 'red', b: 'blue', o: 'orange' };
function stepAnnot(st, fen) {
  const sp = (s) => (s || '').split(/\s+/).filter(Boolean);
  const marks = [...sp(st.h).map((q) => [q, 'chance']), ...sp(st.hr).map((q) => [q, 'danger']), ...sp(st.hb).map((q) => [q, 'hint'])];
  if (st.go) marks.push([st.go, 'selected'], ...goMarks(st.go, fen));
  let arrows = sp(st.a).map((t) => { const [c, u] = t.includes(':') ? t.split(':') : ['g', t]; return [u.slice(0, 2), u.slice(2, 4), ARROW_COL[c] || 'green']; });
  // 화살표는 그 국면에 출발 기물이 있을 때만(시연 전·후 국면에 맞는 것만) 그린다. 계획 화살표 연결(앞 화살표의 도착 칸에서 출발)은 유지
  if (st.demo?.length) {
    const c = new Chess(fen);
    const keep = (a, all) => c.get(a[0]) || all.some((b) => b !== a && b[1] === a[0] && keep(b, all.filter((x) => x !== a)));
    arrows = arrows.filter((a) => keep(a, arrows));
  }
  return { marks, arrows };
}

// 장면의 색 표시를 칸 이름과 함께 보여 주는 범례 (설명 속 칸과 판 위 색을 쉽게 맞춰 보도록)
function lessonLegend(st) {
  const sp = (x) => (x || '').split(/\s+/).filter(Boolean);
  const items = [];
  if (sp(st.h).length) items.push(`<i class="lg g"></i>${sp(st.h).join(' ')}`);
  if (sp(st.hr).length) items.push(`<i class="lg r"></i>${sp(st.hr).join(' ')}`);
  if (sp(st.hb).length) items.push(`<i class="lg b"></i>${sp(st.hb).join(' ')}`);
  const ar = sp(st.a).map((t) => (t.includes(':') ? t.split(':')[0] : 'g'));
  const AK = { g: _t('m.f1f780b0'), r: _t('m.cd7880e6'), b: _t('m.89f3e855'), o: _t('m.4306b385') };
  for (const c of [...new Set(ar)]) items.push(`<i class="la ${c}"></i>${AK[c] || ''}`);
  const el = $('#ls-legend');
  el.innerHTML = items.map((x) => `<span>${x}</span>`).join('');
  el.hidden = !items.length || state.phase !== 'lesson';
}
async function showStep(i) {
  const tok = ++ls.token;
  const L = ls.L, st = ls.steps[i];
  ls.i = i; ls.k = 0; ls.wrong = 0; ls.awaiting = false; ls.solved = false;
  settings.set({ lessonLast: { id: L.id, i } });
  state.chess = new Chess(st.start);
  state.tags = {};
  state.userColor = st.seq ? new Chess(st.askFen).turn() : st.orient;
  board.setOrientation(st.orient);
  board.setPosition(st.start);
  board.setLastMove(null);
  const an = stepAnnot(st, st.start);
  lessonLegend(st);
  board.setMarks(an.marks);
  board.setArrows(an.arrows);
  syncBoardDecor();
  renderMoves(true);
  $('#level-label').textContent = `📚 ${L.t} · ${i + 1}/${ls.steps.length}`;
  $('#ls-pos').textContent = `${i + 1} / ${ls.steps.length}`;
  $('#ls-prev').disabled = i === 0;
  const lines = [st.x];
  if (st.seq && (LANG !== 'ko' || !/(세요|봐요)[.!]?$/.test(st.x.trim()))) lines.push(_t('m.307fadc4', colorKo(state.userColor)));
  if (st.play) lines.push(_t('m.c0058dfd', playGoal(st)));
  say(lines.filter(Boolean), { kind: st.seq || st.play ? 'hint' : 'info', label: `📚 ${L.t}` });
  if (st.play) {
    state.userColor = new Chess(st.askFen).turn();
    ls.play = { moves: 0, busy: false, over: false };
    setActions([[_t('m.caf12363'), lessonHint], [_t('m.a79ee05c'), () => showStep(ls.i)], [_t('m.d715602e'), lessonNext]]);
    if (st.demo.length) { await sleep(1100); for (const m of st.demo) { if (tok !== ls.token) return; const mv = state.chess.move(m.san); await board.setPosition(state.chess.fen(), mv, 380); await sleep(700); } }
    if (tok !== ls.token) return;
    ls.awaiting = true;
    return;
  }
  if (st.drill) {
    const lastStep = i >= ls.steps.length - 1;
    setActions([[_t('m.8ce55466', st.n || 8), () => startDrill(st), 'primary'], [lastStep ? _t('m.9e1c5ca0') : _t('m.d715602e'), lessonNext]]);
    return;
  }
  setActions(st.seq ? [[_t('m.caf12363'), lessonHint], [_t('m.d715602e'), lessonNext]] : [[_t('m.17bc4fe4'), lessonNext, 'primary'], [_t('m.faaf6a88'), () => showStep(ls.i)]]);
  if (st.demo.length) {
    await sleep(1100);
    for (const m of st.demo) {
      if (tok !== ls.token || state.phase !== 'lesson') return;
      const mv = state.chess.move(m.san);
      board.setArrows([]);
      await board.setPosition(state.chess.fen(), mv, 380);
      syncBoardDecor();
      renderMoves(true);
      await sleep(750);
    }
    if (tok !== ls.token) return;
    const an2 = stepAnnot(st, state.chess.fen());
    board.setMarks(an2.marks);
    board.setArrows(an2.arrows);
  }
  if (st.seq) ls.awaiting = true;
}

const sanKey = (s) => s.replace(/[+#?!]/g, '');
async function lessonMove(from, to, promo) {
  const st = ls.steps[ls.i];
  if (st?.play) return playMove(from, to, promo);
  if (!st?.seq || !ls.awaiting || ls.solved) return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion;
  if (legal.some((m) => m.promotion)) { promotion = promo || await askPromotion(); if (!promotion) { board.render(); return; } }
  const tok = ls.token;
  const t = new Chess(state.chess.fen());
  const m = t.move({ from, to, promotion });
  const want = st.seq[ls.k].split('/');
  const isLast = ls.k >= st.seq.length - 1;
  const right = want.some((w) => sanKey(w) === sanKey(m.san)) || (st.mate && isLast && t.isCheckmate());
  if (!right) {
    ls.wrong++;
    board.render();
    const tips = [_t('m.af963019', jSan(m.san, '은'))];
    if (t.isStalemate()) tips[0] = _t('m.b2430b03', jSan(m.san, '은'));
    if (t.isStalemate()) {}
    else if (st.no) tips.push(st.no);
    else tips.push(t.isCheck() ? _t('m.6d623b2a') : _t('m.2250b2c3'));
    if (ls.wrong >= 2) tips.push(_t('m.bfb9c0f5'));
    say(tips, { kind: 'mistake', label: _t('m.8f1686d3') });
    return;
  }
  ls.awaiting = false;
  board.setArrows([]);
  board.setMarks([]);
  const mv = state.chess.move({ from, to, promotion });
  await board.setPosition(state.chess.fen(), mv, 240);
  syncBoardDecor();
  renderMoves(true);
  const myNote = st.notes?.[ls.k];
  ls.k++;
  if (ls.k >= st.seq.length || (st.mate && state.chess.isCheckmate())) return lessonSolved(myNote);
  say([`✅ ${myNote || _t('m.85f2b2e7')}`], { kind: 'best', label: `📚 ${ls.L.t}`, speak: !!myNote });
  if (myNote) await sleep(Math.min(3200, 900 + myNote.length * 25));
  await sleep(650);
  if (tok !== ls.token) return;
  const rm = state.chess.move(st.seq[ls.k].split('/')[0]);
  await board.setPosition(state.chess.fen(), rm, 300);
  syncBoardDecor();
  renderMoves(true);
  const oppNote = st.notes?.[ls.k];
  ls.k++;
  if (ls.k >= st.seq.length) return lessonSolved();
  ls.wrong = 0;
  ls.awaiting = true;
  say([_t('m.609e582a', jSan(rm.san, '으로'), oppNote ? ` ${oppNote}` : ''), _t('m.ba259926')], { kind: 'hint', label: `📚 ${ls.L.t}` });
}

function lessonHint() {
  const st = ls.steps[ls.i];
  if (st?.play) return playHint();
  if (!st?.seq || !ls.awaiting) return;
  const t = new Chess(state.chess.fen());
  const m = t.move(st.seq[ls.k].split('/')[0]);
  board.setArrows([[m.from, m.to, 'green', 20]]);
  ls.wrong = Math.max(ls.wrong, 1);
  say([_t('m.e025a756', jSan(m.san, '을'))], { kind: 'hint', label: _t('m.678ea22a') });
}

function lessonSolved(note) {
  ls.solved = true;
  const st = ls.steps[ls.i];
  const last = ls.i >= ls.steps.length - 1;
  say([...(note ? [note] : []), `${state.chess.isCheckmate() ? '🎉' : '✅'} ${st.ok || (st.play ? (note ? _t('m.0254540d') : _t('m.5fd8413e', ls.play?.moves || 0)) : _t('m.312f4074'))}`, ...(last ? [_t('m.85621ab6')] : [])], { kind: 'best', label: `📚 ${ls.L.t}` });
  if (last) finishLesson();
  else setActions([[_t('m.17bc4fe4'), lessonNext, 'primary'], [_t('m.766cd962'), () => showStep(ls.i)]]);
}

// ── 🎯 스톡피시 상대로 끝까지 두기 (리체스 연습 방식) ──
function playGoal(st) {
  const n = st.n ? _t('m.fcf44baf', st.n) : '';
  return { attack: _t('m.8f4fde52', Math.round((st.cp || 1500) / 100), n), mate: _t('m.1bce8416', n), promote: _t('m.26850464', n), win: _t('m.e36b2a22', n), draw: _t('m.32a213a9', st.n ? _t('m.b43f21e3', st.n) : '') }[st.play] || '';
}
const pScore = (line, me) => { if (!line) return 0; const w = line.whiteMate != null ? (line.whiteMate > 0 ? 100000 - line.whiteMate : -100000 - line.whiteMate) : line.whiteCp; return me === 'w' ? w : -w; };
function playFail(msg) {
  const p = ls.play; p.over = true; ls.awaiting = false;
  say([`❌ ${msg}`, _t('m.78b5b237')], { kind: 'mistake', label: `📚 ${ls.L.t}` });
  setActions([[_t('m.766cd962'), () => showStep(ls.i), 'primary'], [_t('m.d715602e'), lessonNext]]);
}
function playCheckDone(st) {
  const c = state.chess, me = state.userColor;
  const last = c.history({ verbose: true }).slice(-1)[0];
  if (st.play === 'draw') {
    if (c.isCheckmate()) return c.turn() === me ? (playFail(_t('m.dcb09c5f')), true) : (lessonSolved(), true);
    if (c.isDraw() || c.isStalemate()) { lessonSolved(_t('m.3860eed7')); return true; }
    if (st.n && ls.play.moves >= st.n) { lessonSolved(_t('m.77166d49', st.n)); return true; }
    return false;
  }
  if (c.isCheckmate()) { if (c.turn() !== me) lessonSolved(); else playFail(_t('m.dcb09c5f')); return true; }
  if (c.isStalemate()) { playFail(_t('m.de35c85c')); return true; }
  if (c.isDraw()) { playFail(c.isInsufficientMaterial() ? _t('m.6bf0b516') : _t('m.e1a02566')); return true; }
  if (st.n && ls.play.moves >= st.n && c.turn() === me) { playFail(_t('m.de792eed', st.n)); return true; }
  return false;
}
const PIECE_KO_M = { q: _t('m.1ff0faa4'), r: _t('m.662b20f4'), b: _t('m.f248d451'), n: _t('m.7e36edd6') };
async function playMove(from, to, promo) {
  const st = ls.steps[ls.i], p = ls.play;
  if (!p || p.over || p.busy || !ls.awaiting || ls.solved) return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion;
  if (legal.some((m) => m.promotion)) { promotion = promo || await askPromotion(); if (!promotion) { board.render(); return; } }
  const tok = ls.token;
  p.busy = true; ls.awaiting = false;
  board.setArrows([]); board.setMarks([]);
  const mv = state.chess.move({ from, to, promotion });
  p.moves++;
  await board.setPosition(state.chess.fen(), mv, 240);
  syncBoardDecor(); renderMoves(true);
  try {
    if (playCheckDone(st)) return;
    say([_t('m.eceb2547')], { kind: 'info', label: `📚 ${ls.L.t}`, speak: false });
    let a;
    try { a = await analyse(state.chess.fen(), 1); } catch { a = null; }
    if (tok !== ls.token) return;
    if (!a?.lines?.[0]?.pv?.length) { playFail(_t('m.df0f4418')); return; }
    const me = state.userColor, sc = pScore(a.lines[0], me);
    // 목표를 이룰 수 없게 된 수인지 확인
    if (st.play === 'attack') {
      if (sc >= (st.cp || 1500)) { lessonSolved(sc > 50000 ? _t('m.20f79a76') : _t('m.83c08a3e')); return; }
      if (sc < 150) { playFail(_t('m.1dfc1fd1')); return; }
    }
    if (st.play !== 'mate' && st.play !== 'draw' && mv.promotion) {
      if (sc >= 250) { lessonSolved(_t('m.b98febda', jSan(PIECE_KO_M[mv.promotion], '으로'))); return; }
      playFail(_t('m.8b736f3f')); return;
    }
    if (st.play === 'draw' && sc < -700) { playFail(_t('m.c1d1d8e6')); return; }
    if (st.play === 'promote' || st.play === 'win') if (sc < 250) { playFail(_t('m.a31f4442')); return; }
    if (st.play === 'mate' && sc < 5000 && (p.prev ?? 0) >= 5000) { playFail(_t('m.88c36589')); return; }
    p.prev = sc;
    const u = a.lines[0].pv[0];
    const rm = state.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    await sleep(250);
    await board.setPosition(state.chess.fen(), rm, 300);
    syncBoardDecor(); renderMoves(true);
    if (playCheckDone(st)) return;
    const left = st.n && st.play !== 'draw' ? _t('m.b32996fc', st.n - p.moves) : (st.n ? _t('m.79bcfff0', p.moves, st.n) : '');
    say([_t('m.609e582a', jSan(rm.san, '으로'), left)], { kind: 'hint', label: `📚 ${ls.L.t}`, speak: false });
    ls.awaiting = true;
  } finally { p.busy = false; }
}
async function playHint() {
  if (!ls.play || ls.play.over || !ls.awaiting) return;
  const fen = state.chess.fen();
  let a; try { a = await analyse(fen, 1); } catch { return; }
  if (state.chess.fen() !== fen || !a?.lines?.[0]) return;
  const u = a.lines[0].pv[0];
  const m = new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  board.setArrows([[m.from, m.to, 'green', 20]]);
  say([_t('m.e458c6c2', jSan(m.san, '을'))], { kind: 'hint', label: _t('m.678ea22a') });
}

function finishLesson() {
  activity.touch('lesson');
  const done = { ...lsDone(), [ls.L.id]: true };
  settings.set({ lessonsDone: done });
  const idx = ALL_LESSONS.findIndex((l) => l.id === ls.L.id);
  const next = ALL_LESSONS[idx + 1];
  setActions([...(next ? [[_t('m.1ec2ac66', next.t), () => startLesson(next.id), 'primary']] : []), [_t('m.032119bb'), openLessons], [_t('m.a79ee05c'), () => showStep(0)]]);
}

function lessonNext() {
  if (ls.i < ls.steps.length - 1) return showStep(ls.i + 1);
  ls.token++;
  say([_t('m.f58fab13')], { kind: 'win', label: `📚 ${ls.L.t}` });
  finishLesson();
}

function endLessons() {
  ls.token++;
  ls.L = null;
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && (saved.mode === 'coach' || (saved.mode === 'lichessAi' && token()))) restoreGame(saved);
  else showIdle([_t('m.f785f2d5')]);
}

// ═════════════ 🔁 내 실수 복습 (간격 반복) ═════════════
// 대국에서 큰 실수를 한 국면을 모아 두었다가, 날짜가 되면 다시 풀게 함
const mr = { queue: [], i: 0, cur: null, token: 0, busy: false, wrong: 0, graded: false, ok: 0, done: 0 };
const MR_HINT = {
  mate_threat: _t('m.a9d285b7'),
  hung_moved_piece: _t('m.9c4104fe'),
  hung_piece: _t('m.45d90b6d'),
  allowed_fork: _t('m.67463182'),
  missed_capture: _t('m.cd3505b5'),
  other: _t('m.35ab3347'),
};
const dayKo = (d) => (d <= 0 ? _t('m.5b0304a7') : d === 1 ? _t('m.ad95f2b6') : _t('m.07fb9e5b', d));

function startMistakes(ahead = false) {
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.ad1e670f')); return; }
  if (['opp', 'thinking', 'review'].includes(state.phase)) { toast(_t('m.40c599f2')); return; }
  let q = mistakeBank.due();
  if (!q.length) {
    const all = [...mistakeBank.all()].sort((a, b) => (a.due || 0) - (b.due || 0));
    if (!all.length) { toast(_t('m.21074a23')); return; }
    if (!ahead) {
      const next = Math.max(0, Math.ceil(((all[0].due || 0) - Date.now()) / 86400000));
      if (state.phase === 'idle') { toast(_t('m.780aad06', dayKo(next)), [[_t('m.3eb954c9'), () => startMistakes(true)]], 7000); return; }
      say([_t('m.780aad06', dayKo(next)), _t('m.0edb5827')], { kind: 'info', label: _t('m.8212d56e') });
      setActions([[_t('m.540c5a11'), () => startMistakes(true), 'primary'], [_t('m.a78039a0'), openRecords]]);
      return;
    }
    q = all;
  }
  if (state.phase === 'puzzle') { clearTimeout(pz.timer); pz.token++; pz.cur = null; pz.drill = null; }
  if (state.phase === 'lesson') { ls.token++; ls.L = null; }
  if (isRemote() && !state.ended) closeRemote();
  if (rv.on) { rv.on = false; rv.token++; }
  state.animToken++;
  voice.stop();
  bestToken++;
  hideBestExplain();
  $('#ana-panel').hidden = true;
  state.view = null;
  Object.assign(mr, { queue: q.slice(0, 10), i: 0, ok: 0, done: 0 });
  state.phase = 'mreview';
  $('#evalbar').hidden = true;
  updateButtons();
  mrLoad();
}

function mrLoad() {
  const tok = ++mr.token;
  const c = mr.queue[mr.i];
  mr.cur = c; mr.busy = false; mr.wrong = 0; mr.graded = false;
  state.chess = new Chess(c.fen);
  state.startFen = c.fen;
  state.tags = {};
  state.userColor = state.chess.turn();
  board.setOrientation(state.userColor);
  board.setPosition(c.fen);
  board.setLastMove(null);
  board.clearAnnotations();
  syncBoardDecor();
  renderMoves(true);
  $('#level-label').textContent = _t('m.516c7c27', mr.i + 1, mr.queue.length);
  $('#mr-pos').textContent = `${mr.i + 1} / ${mr.queue.length}`;
  const when = new Date(c.date).toLocaleDateString(LOCALE, { month: 'long', day: 'numeric' });
  say([_t('m.a79baf29', when, colorKo(state.userColor), jSan(c.played, '을')), _t('m.d3b9b8aa')], { kind: 'hint', label: _t('m.8212d56e') });
  setActions([[_t('m.caf12363'), mrHint], [_t('m.419763f0'), mrReveal], [_t('m.d715602e'), mrNext]]);
  return tok;
}

function mrHint() {
  const c = mr.cur;
  if (!c || mr.busy) return;
  if (mr.wrong < 1) mr.wrong = 1;
  const from = c.best.slice(0, 2);
  board.setMarks([[from, 'hint']]);
  say([MR_HINT[c.tag] || MR_HINT.other, _t('m.c1b1c7a1')], { kind: 'hint', label: _t('m.678ea22a') });
}

async function mrMove(from, to, promo) {
  const c = mr.cur;
  if (!c || mr.busy) return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion;
  if (legal.some((m) => m.promotion)) { promotion = promo || await askPromotion(); if (!promotion) { board.render(); return; } }
  mr.busy = true;
  const tok = mr.token;
  const t = new Chess(c.fen);
  const m = t.move({ from, to, promotion });
  const uci = m.from + m.to + (m.promotion || '');
  let ok = uci === c.best || t.isCheckmate();
  let lost = null;
  if (!ok) {
    setThinking(true, _t('m.2d9a908f'));
    try {
      const a = t.isGameOver() ? null : await analyse(t.fen(), 1);
      const w = a ? winPct(a.lines[0], state.userColor) : 50;
      ok = w >= (c.winBest ?? 50) - 4;
      lost = Math.max(0, Math.round((c.winBest ?? 50) - w));
    } catch { ok = false; }
    setThinking(false);
  }
  if (tok !== mr.token) return;
  const mv = state.chess.move({ from, to, promotion });
  await board.setPosition(state.chess.fen(), mv, 240);
  syncBoardDecor();
  if (ok) {
    const first = !mr.graded;
    const g = first ? mistakeBank.grade(c.id, mr.wrong === 0) : null;
    activity.touch('review');
    mr.graded = true;
    if (mr.wrong === 0) mr.ok++;
    mr.done++;
    const next = g ? dayKo(BOX_DAYS[g.box] || 0) : '';
    say([uci === c.best ? _t('m.e2852405', m.san) : _t('m.f5adb707', m.san, c.bestSan),
      mr.wrong === 0 ? _t('m.6d75f161', next) : _t('m.16d2af3e')], { kind: 'best', label: _t('m.8212d56e') });
    if (uci !== c.best) board.setArrows([[c.best.slice(0, 2), c.best.slice(2, 4), 'green']]);
    setActions([[mr.i < mr.queue.length - 1 ? _t('m.7ca2b7b4') : _t('m.8eeddc79'), mrNext, 'primary']]);
    return;
  }
  if (!mr.graded) { mistakeBank.grade(c.id, false); mr.graded = true; }
  mr.wrong++;
  say([_t('m.259bf167', m.san, lost ? _t('m.06682eba', lost) : ''), mr.wrong >= 2 ? _t('m.ae651c31') : MR_HINT[c.tag] || MR_HINT.other], { kind: 'mistake', label: _t('m.8f1686d3') });
  await sleep(900);
  if (tok !== mr.token) return;
  state.chess.undo();
  await board.setPosition(state.chess.fen());
  syncBoardDecor();
  mr.busy = false;
}

function mrReveal() {
  const c = mr.cur;
  if (!c || mr.busy) return;
  if (!mr.graded) { mistakeBank.grade(c.id, false); mr.graded = true; }
  mr.wrong = Math.max(mr.wrong, 2);
  board.setArrows([[c.best.slice(0, 2), c.best.slice(2, 4), 'green']]);
  say([_t('m.ba6394b9', c.bestSan), _t('m.430f5880', c.played)], { kind: 'hint', label: _t('m.66028d97') });
}

function mrNext() {
  if (mr.i < mr.queue.length - 1) { mr.i++; mrLoad(); return; }
  mr.token++;
  const left = mistakeBank.due().length;
  say([_t('m.5fc3d91b', mr.queue.length, mr.ok), left ? _t('m.e6e238d0', left) : _t('m.5bb81614')], { kind: 'win', label: _t('m.8212d56e') });
  setActions([...(left ? [[_t('m.b30329d5'), () => startMistakes(), 'primary']] : []), [_t('m.a78039a0'), openRecords], [_t('m.2834aa43'), endMistakes]]);
}

function endMistakes() {
  mr.token++;
  mr.cur = null;
  state.startFen = null;
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && (saved.mode === 'coach' || (saved.mode === 'lichessAi' && token()))) restoreGame(saved);
  else showIdle([_t('m.beb35d44')]);
}

// ═════════════ 📊 내 기록 ═════════════
const RESULT_KO = { win: _t('m.3b1908b7'), loss: _t('m.36260e2c'), draw: _t('m.56c5af5b') };
const TAG_KO = { mate_threat: _t('m.02ad53dd'), hung_moved_piece: _t('m.c297d57f'), hung_piece: _t('m.fd93299b'), allowed_fork: _t('m.356989a0'), missed_capture: _t('m.9f3a5850'), other: _t('m.44650a96') };

function gamePgn(g) {
  const c = g.startFen ? new Chess(g.startFen) : new Chess();
  for (const u of g.ucis || []) { try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; } }
  const me = settings.get().lichessUser || _t('m.811e0293');
  const oppName = g.mode === 'coach' ? _t('m.0cd7a3a5', g.level) : g.mode === 'lichessAi' ? _t('m.21ff717a', g.level) : g.opp || _t('m.0e33b0bd');
  const d = new Date(g.date);
  const res = g.result === 'draw' ? '1/2-1/2' : (g.result === 'win') === (g.userColor === 'w') ? '1-0' : '0-1';
  c.header('Event', _t('m.80b34f75'), 'Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
    'White', g.userColor === 'w' ? me : oppName, 'Black', g.userColor === 'b' ? me : oppName, 'Result', res);
  if (g.startFen) c.header('SetUp', '1', 'FEN', g.startFen);
  const out = c.pgn().trim();
  return (out.endsWith(res) ? out : `${out} ${res}`) + '\n';
}
function reviewRecord(g, ply = null) {
  const c = g.startFen ? new Chess(g.startFen) : new Chess();
  const fens = [c.fen()], moves = [];
  for (const u of g.ucis || []) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); moves.push(m); fens.push(c.fen()); }
  $('#dlg-records').close();
  $('#dlg-report').close();
  if (!startReview({ fens, moves, userColor: g.userColor, title: _t('m.c69e73bd', new Date(g.date).toLocaleDateString(LOCALE)) })) return;
  if (g.cls) { g.cls.forEach((k, i) => { if (k) rv.tags[i] = k; }); renderReviewMoves(); }
  if (ply != null) reviewGo(ply + 1);
}

// 📈 대국 리포트
let reportToken = 0;
async function openReport(g) {
  const dlg = $('#dlg-report');
  const tok = ++reportToken;
  const n = (g.ucis || []).length;
  if (!n) { toast(_t('m.588fae41')); return; }
  dlg.innerHTML = _t('m.3f387d3a', n + 1);
  $('#rp-cancel').onclick = () => { reportToken++; dlg.close(); };
  if (!dlg.open) dlg.showModal();
  const rep = await analyzeGame(g, (fen) => engine.analyse(fen, { multipv: 1, depth: 12, movetime: 1500 }), {
    onProgress: (i, tot) => { if (tok === reportToken) { $('#rp-prog').textContent = i; $('#rp-bar').style.width = `${Math.round((i / tot) * 100)}%`; } },
    isCancelled: () => tok !== reportToken,
  }).catch((e) => { console.error(e); return null; });
  if (tok !== reportToken) return;
  if (!rep) { dlg.close(); toast(_t('m.a34b5d1f')); return; }
  const me = g.userColor;
  // 내 실수·큰 실수를 실수 복습에 넣기 (이미 있는 장면은 그대로)
  let added = 0;
  for (const x of rep.moves) {
    if (x.color !== me || (x.cls !== 'mistake' && x.cls !== 'blunder') || !x.best || mistakeBank.has(x.fenBefore)) continue;
    mistakeBank.add({ fen: x.fenBefore, best: x.best, bestSan: x.bestSan, played: x.san, tag: 'other', winBest: x.winBefore, cls: x.cls });
    added++;
  }
  const mineAcc = me === 'w' ? rep.white.acc : rep.black.acc;
  const oppAcc = me === 'w' ? rep.black.acc : rep.white.acc;
  history.update(g.id, { acc: mineAcc, oppAcc, cls: rep.moves.map((x) => x.cls) });
  Object.assign(g, { acc: mineAcc, oppAcc, cls: rep.moves.map((x) => x.cls) });
  const who = g.mode === 'coach' ? _t('m.2f9c9ddc', g.level) : g.mode === 'lichessAi' ? _t('m.a268efdd', g.level) : g.opp || _t('m.0e33b0bd');
  renderReport(dlg, rep, {
    me, saved: added,
    title: `${new Date(g.date).toLocaleDateString(LOCALE)} · ${who} · ${colorKo(me)} · ${RESULT_KO[g.result] || ''}`,
    onPly: (ply) => reviewRecord(g, ply),
    onReview: () => reviewRecord(g),
  });
}

function openRecords() {
  const dlg = $('#dlg-records');
  const H = history.all();
  const st = stats.get();
  const cnt = (f) => H.filter(f).length;
  const by = (mode) => { const g = H.filter((x) => x.mode === mode); return { n: g.length, w: g.filter((x) => x.result === 'win').length, d: g.filter((x) => x.result === 'draw').length, l: g.filter((x) => x.result === 'loss').length }; };
  const sf = by('coach'), ai = by('lichessAi'), hu = by('lichessHuman');
  const done = settings.get().lessonsDone || {};
  const nDone = ALL_LESSONS.filter((l) => done[l.id]).length;
  const bank = mistakeBank.all();
  const due = mistakeBank.due().length;
  const mastered = bank.filter((m) => (m.box || 0) >= 3).length;
  const tags = Object.entries(st.mistakes || {}).sort((a, b) => b[1] - a[1]);
  const tagMax = Math.max(1, ...tags.map((t) => t[1]));
  const card = (t, v, sub = '') => `<div class="rc-card"><small>${t}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const wdl = (x) => x.n ? _t('m.e2b889ef', x.w, x.d, x.l) : _t('m.15accfa0');
  const lvl = settings.get().localAdapt?.level;
  $('#rc-body').innerHTML = _t('m.21a579e3', card(_t('m.19843cd4'), _t('m.efb73926', sf.n), wdl(sf) + (lvl ? _t('m.764acbfc', lvl) : '')), card(_t('m.6475cadd'), _t('m.efb73926', ai.n), wdl(ai)), hu.n ? card(_t('m.30e22628'), _t('m.efb73926', hu.n), wdl(hu)) : '', card(_t('m.dc01f332'), `${nDone} / ${ALL_LESSONS.length}`, `<i class="rc-bar"><i style="width:${Math.round((nDone / ALL_LESSONS.length) * 100)}%"></i></i>`), card(_t('m.8212d56e'), _t('m.0606bc2f', bank.length), _t('m.750611ce', due, mastered)), card(_t('m.51bbb84f'), _t('m.942c1d78', st.hintUses || 0), _t('m.d264e9b4', st.retries || 0, st.radarUses || 0)), bank.length ? '' : 'disabled', due ? ` (${due})` : '', tags.length ? _t('m.4e66f020', tags.map(([t, n]) => `<div><span>${TAG_KO[t] || t}</span><i style="width:${Math.round((n / tagMax) * 100)}%"></i><b>${n}</b></div>`).join('')) : '', H.length, H.length ? `<div class="rc-games">${[...H].reverse().map((g) => {
      const who = g.mode === 'coach' ? _t('m.2f9c9ddc', g.level) : g.mode === 'lichessAi' ? _t('m.a268efdd', g.level) : `👥 ${esc(g.opp || _t('m.0e33b0bd'))}`;
      const d = new Date(g.date);
      return _t('m.9c19d7de', g.result, g.id, RESULT_KO[g.result] || '-', who, d.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' }), d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }), colorKo(g.userColor), Math.ceil((g.ucis?.length || 0) / 2), esc(g.reason || ''), g.acc != null ? ` ${g.acc}%` : '', g.lichessId ? _t('m.ae1ccdf1') : '');
    }).join('')}</div>` : _t('m.d7f7d449'));
  $('#rc-mr').onclick = () => { dlg.close(); startMistakes(true); };
  $('#rc-lessons').onclick = () => { dlg.close(); openLessons(); };
  $('#rc-body').querySelector('.rc-games')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const g = H.find((x) => x.id === b.closest('[data-g]').dataset.g);
    if (!g) return;
    const act = b.dataset.act;
    if (act === 'review') reviewRecord(g);
    if (act === 'report') { dlg.close(); openReport(g); }
    if (act === 'pgn') { try { await navigator.clipboard.writeText(gamePgn(g)); toast(_t('m.80a08280')); } catch { toast(_t('m.0352cd00')); } }
    if (act === 'dl') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gamePgn(g)], { type: 'application/x-chess-pgn' })); a.download = `chess-${new Date(g.date).toISOString().slice(0, 10)}-${g.id}.pgn`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    if (act === 'li') window.open(lichess.gameUrl(g.lichessId), '_blank');
  });
  dlg.showModal();
}

// ═════════════ 🏠 홈 ═════════════
function homeModel() {
  const done = settings.get().lessonsDone || {};
  const lessonsDone = ALL_LESSONS.filter((l) => done[l.id]).length;
  const last = settings.get().lessonLast;
  const lastL = last && ALL_LESSONS.find((l) => l.id === last.id);
  const startAt = Math.max(0, ALL_LESSONS.findIndex((l) => l.id === settings.get().startLesson));
  const next = [...ALL_LESSONS.slice(startAt), ...ALL_LESSONS.slice(0, startAt)].find((l) => !done[l.id]);
  const g = gameStore.get();
  const H = history.all();
  const canResume = g && g.moves?.length && !g.over && (g.mode === 'coach' || (g.mode === 'lichessAi' && token()));
  return {
    user: settings.get().lichessUser || '', loggedIn: !!token(),
    streak: activity.streak(), last7: activity.last7(),
    lessonsDone, lessonsTotal: ALL_LESSONS.length,
    lessonLast: lastL && !done[lastL.id] ? _t('m.4e2f9af4', lastL.t, Math.min((last.i || 0) + 1, lastL.s.length), lastL.s.length) : null,
    nextLesson: next && next.id !== lastL?.id ? { id: next.id, t: next.t, sec: next.secTitle } : null,
    saved: canResume ? _t('m.1700d55a', g.mode === 'coach' ? _t('m.2f9c9ddc', g.level) : _t('m.a268efdd', g.aiLevel), Math.ceil(g.moves.length / 2), colorKo(g.userColor)) : null,
    mistakesDue: mistakeBank.due().length, mistakesTotal: mistakeBank.all().length,
    localPuzzles: LOCAL_COUNT, placement: settings.get().placement || null, coordBest: settings.get().coordBest?.w || 0, openings: OPENINGS.length,
    exams: Object.values(settings.get().exams || {}).filter((v) => v >= 70).length, sections: COURSE.length,
    localLevel: autoLocalLevel().level, games: H.length, wins: H.filter((x) => x.result === 'win').length,
  };
}
const APP_VERSION = '2.0';
function openInfo(tab = 'help') {
  const dlg = $('#dlg-info');
  renderInfo(dlg, tab, {
    version: APP_VERSION,
    close: () => dlg.close(),
    export: () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([backup.export()], { type: 'application/json' }));
      a.download = `chess-teacher-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(_t('m.0f16e086'));
    },
    import: async (file) => {
      try {
        const text = await file.text();
        if (!confirm(_t('m.6cce5324'))) return;
        backup.import(text);
        toast(_t('m.0069702a'));
        setTimeout(() => location.reload(), 900);
      } catch (e) { toast(_t('m.95b91ddf', e.message)); }
    },
    reset: () => {
      if (!confirm(_t('m.b380ea12'))) return;
      if (!confirm(_t('m.92c2ec4b'))) return;
      backup.reset();
      location.reload();
    },
  });
  if (!dlg.open) dlg.showModal();
}
function drawHome() {
  const m = homeModel();
  renderHome($('#home'), m, {
    play: openNewGame,
    lessons: openLessons,
    mistakes: () => startMistakes(),
    puzzles: startPuzzles,
    records: openRecords,
    hub: () => $('#btn-hub').click(),
    resume: () => { const g = gameStore.get(); if (g) restoreGame(g); },
    continueLesson: () => { const l = settings.get().lessonLast; if (l) startLesson(l.id, l.i || 0); },
    nextLesson: () => { if (m.nextLesson) startLesson(m.nextLesson.id); },
    help: () => openInfo('help'),
    openings: openOpenings,
    placement: startPlacement,
    coords: startCoords,
    about: () => openInfo('about'),
  });
}
function goHome() {
  if (isHuman() && !state.ended && !remoteOver()) { toast(_t('m.603549e9')); return; }
  clearInterval(co.timer); co.running = false; $('#coord-target').hidden = true;
  if (state.mode === 'coach' && !state.ended && lc.on) { lcStop(); saveGame(); }
  state.animToken++;
  voice.stop();
  ls.token++; ls.L = null;
  mr.token++; mr.cur = null;
  clearTimeout(pz.timer); pz.token++; pz.cur = null; pz.drill = null;
  if (rv.on) { rv.on = false; rv.token++; }
  if (isRemote()) closeRemote();
  setThinking(false);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  showIdle();
}


// ═════════════ 대국 전 대기 화면 ═════════════
function showIdle(intro = []) {
  if (intro.length && intro !== coach.GREETING) toast(intro.join(' '), [], 4500);
  state.mode = 'coach';
  state.ended = true;
  state.startFen = null;
  state.chess = new Chess();
  state.tags = {};
  state.phase = 'idle';
  board.setOrientation(state.userColor || 'w');
  board.setPosition(state.chess.fen());
  board.clearAnnotations();
  syncBoardDecor();
  renderMoves();
  updateButtons();
  updateEval(50);
  drawHome();
  $('#level-label').textContent = '';
}

// ═════════════ 리체스 AI 레벨 자동 선택 ═════════════
// 리체스는 AI 레벨을 자동으로 바꿔 주지 않으므로, 내 레이팅과 최근 승패로 앱이 고른다.
// 레벨별 대략적인 실력(커뮤니티 추정치): 1≈800 2≈1100 3≈1400 4≈1700 5≈2000 6≈2300 7≈2600 8≈3000
let myPerfs = null;
function ratingToLevel(r) {
  if (r < 950) return 1;
  if (r < 1250) return 2;
  if (r < 1550) return 3;
  if (r < 1850) return 4;
  if (r < 2150) return 5;
  if (r < 2450) return 6;
  if (r < 2750) return 7;
  return 8;
}
function autoLevel() {
  const ad = settings.get().aiAdapt;
  if (ad?.level) {
    return { level: ad.level, why: ad.wins || ad.losses ? _t('m.c4721b95', ad.wins || 0, ad.losses || 0) : _t('m.5a7b9af5') };
  }
  const p = myPerfs || {};
  const cands = ['rapid', 'classical', 'blitz', 'correspondence'].map((k) => p[k]).filter((x) => x && x.games >= 5 && x.rating);
  if (cands.length) {
    const r = Math.max(...cands.map((x) => x.rating));
    return { level: ratingToLevel(r), why: _t('m.397b9c1d', r) };
  }
  return { level: 1, why: _t('m.b931812a') };
}
// AI 대국 결과로 레벨 조정: 2연승이면 한 단계 위, 2연패면 한 단계 아래
function adaptAfterGame(result) {
  const cur = autoLevel().level;
  const ad = { level: cur, wins: 0, losses: 0, ...(settings.get().aiAdapt || {}) };
  ad.level = ad.level || cur;
  let msg = '';
  if (state.aiLevel !== ad.level) return ''; // 직접 고른 레벨로 둔 판은 자동 조정에 넣지 않음
  if (result === 'win') { ad.wins = (ad.wins || 0) + 1; ad.losses = 0; }
  else if (result === 'loss') { ad.losses = (ad.losses || 0) + 1; ad.wins = 0; }
  else { ad.wins = 0; ad.losses = 0; }
  if (ad.wins >= 2 && ad.level < 8) { ad.level++; ad.wins = 0; msg = _t('m.457eca06', ad.level); }
  if (ad.losses >= 2 && ad.level > 1) { ad.level--; ad.losses = 0; msg = _t('m.7769b982', ad.level); }
  settings.set({ aiAdapt: ad });
  return msg;
}

// 스톡피시 대국 레벨 자동 조정 (1~8)
function autoLocalLevel() {
  const ad = settings.get().localAdapt;
  if (ad?.level) return { level: ad.level, why: ad.wins || ad.losses ? _t('m.c4721b95', ad.wins || 0, ad.losses || 0) : _t('m.5a7b9af5') };
  const p = myPerfs || {};
  const cands = ['rapid', 'classical', 'blitz'].map((k) => p[k]).filter((x) => x && x.games >= 5 && x.rating);
  if (cands.length) { const r = Math.max(...cands.map((x) => x.rating)); return { level: Math.min(8, ratingToLevel(r) + 1), why: _t('m.397b9c1d', r) }; }
  return { level: 2, why: _t('m.09b2b3f5') };
}
function adaptLocal(result) {
  if (state.localAuto === false) return '';
  const ad = { level: autoLocalLevel().level, wins: 0, losses: 0, ...(settings.get().localAdapt || {}) };
  if (state.level !== ad.level) return '';
  let msg = '';
  if (result === 'win') { ad.wins = (ad.wins || 0) + 1; ad.losses = 0; }
  else if (result === 'loss') { ad.losses = (ad.losses || 0) + 1; ad.wins = 0; }
  else { ad.wins = 0; ad.losses = 0; }
  if (ad.wins >= 2 && ad.level < 8) { ad.level++; ad.wins = 0; msg = _t('m.e2db0029', ad.level); }
  if (ad.losses >= 2 && ad.level > 1) { ad.level--; ad.losses = 0; msg = _t('m.d1b7f08e', ad.level); }
  settings.set({ localAdapt: ad });
  return msg;
}
function startLocalGame(color, lv, { real = false, clock = null } = {}) {
  const auto = lv === 'auto' || !lv;
  const level = auto ? autoLocalLevel().level : +lv;
  if (isRemote() && !state.ended) closeRemote();
  state.localAuto = auto;
  startGame(color, level, [], { mode: 'coach', real, clock });
}

// ═════════════ 메인 화면 리체스 패널 ═════════════
async function renderLichessPanel() {
  $('#lp-user').textContent = settings.get().lichessUser || '';
  $('#lp-ratings').textContent = '';
  if (!token()) {
    $('#lp-user').innerHTML = _t('m.fb6c27af');
    $('#lp-login').onclick = () => showGate('');
  }
  const r = token() ? await lichess.api('/api/account') : { ok: false };
  if (r.ok && r.data) {
    const p = r.data.perfs || {};
    myPerfs = p;
    if (state.phase === 'idle') $('#level-label').textContent = _t('m.d789d337', autoLevel().level);
    const pick = [['blitz', _t('m.51f4fc33')], ['rapid', _t('m.d041db3c')], ['puzzle', _t('m.cf69a135')]].filter(([k]) => p[k]?.rating);
    $('#lp-ratings').textContent = pick.map(([k, n]) => `${n} ${p[k].rating}${p[k].prov ? '?' : ''}`).join(' · ');
  }
  // 오늘의 퍼즐 바로 풀기
  const d = await lichess.api('/api/puzzle/daily');
  if (d.ok && d.data?.puzzle) {
    const box = $('#lp-daily');
    box.innerHTML = _t('m.1baf2b52', d.data.puzzle.rating);
    $('#lp-daily-btn').onclick = () => { openHub('puzzle'); setTimeout(() => document.querySelector('#pz-daily')?.click(), 50); };
  }
}

// ═════════════ 알림 토스트 ═════════════
function toast(text, buttons = [], ms = 5000) {
  const box = $('#toasts');
  const d = document.createElement('div');
  d.className = 'toast';
  d.innerHTML = `<span>${esc(text)}</span>`;
  for (const [label, fn] of buttons) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = label; b.onclick = () => { fn(); d.remove(); }; d.appendChild(b); }
  const x = document.createElement('button'); x.className = 'toast-x'; x.textContent = '✕'; x.onclick = () => d.remove(); d.appendChild(x);
  box.appendChild(d);
  if (ms) setTimeout(() => d.remove(), ms);
}

// ═════════════ 리체스 로그인 안내 (필요할 때만) ═════════════
function showGate(msg = '', allowContinue = true) {
  const g = $('#gate');
  g.hidden = false;
  $('#gate-msg').textContent = msg;
  $('#gate-continue').hidden = !allowContinue;
  return new Promise((resolve) => { $('#gate-continue').onclick = () => { g.hidden = true; resolve(); }; gateResolve = resolve; });
}
let gateResolve = null;
// 로그인이 필요한 기능 앞에서만 물어봄. 로그인돼 있으면 true
let afterLogin = null; // 로그인하고 돌아오면 이어서 할 일
async function needLogin(what, after = null) {
  if (token()) return true;
  afterLogin = after;
  await showGate(_t('m.fdb2ea1c', what));
  afterLogin = null;
  return !!token();
}
// 로그인 뒤 돌아와서 원래 누른 기능 이어가기. 했으면 true
function resumeAfterLogin() {
  let a = null;
  try { a = JSON.parse(sessionStorage.getItem('ct.afterLogin') || 'null'); sessionStorage.removeItem('ct.afterLogin'); } catch {}
  if (!a || !token() || Date.now() - (a.t || 0) > 15 * 60000) return false;
  const x = a.a;
  if (x.k === 'ai') { startAiGame(x.color, x.lv); return true; }
  if (x.k === 'puzzle') { startPuzzles(); return true; }
  if (x.k === 'lesson') { startLesson(x.id, x.i); const st = ls.steps[x.i]; if (st?.drill) startDrill(st); return true; }
  if (x.k === 'hub') { showIdle(coach.GREETING); openHub(x.tab); return true; }
  return false;
}

// ── 보드 ──
const board = new Board($('#board'), {
  canSelect: (sq) => (state.phase === 'user' || (state.phase === 'lesson' && ls.awaiting && state.chess.turn() === state.userColor) || (state.phase === 'coord' && coordClick(sq)) || (state.phase === 'mreview' && mr.cur && !mr.busy && state.chess.turn() === state.userColor) || (state.phase === 'puzzle' && pz.cur && !pz.cur.done && state.chess.turn() === pz.cur.color)) && state.view == null && state.chess.get(sq)?.color === state.userColor,
  targets: (sq) => [...new Set(state.chess.moves({ square: sq, verbose: true }).map((m) => m.to))],
  onMove: (from, to, dragged) => handleUserMove(from, to, dragged),
  onInteract: () => { voice.stop(); state.animToken++; if (state.view != null && !rv.on) navTo(state.chess.history().length); },
});

function syncBoardDecor() {
  const h = state.chess.history({ verbose: true });
  board.setLastMove(h[h.length - 1] || null);
  if (state.chess.inCheck()) {
    const k = state.chess.board().flat().find((p) => p && p.type === 'k' && p.color === state.chess.turn());
    board.setCheck(k.square);
  } else board.setCheck(null);
}

// ── 선생님 말풍선 ──
const CLS_ICON = { best: '⭐', excellent: '👍', good: '👍', inaccuracy: '🤔', mistake: '❗', blunder: '‼️', warn: '⚠️', info: '💬', hint: '💡', win: '🎉' };

function say(lines, { kind = 'info', label = '', interrupt = true, speak = true } = {}) {
  if (!lines || !lines.length) return;
  const bubble = $('#bubble');
  bubble.className = 'bubble ' + kind;
  bubble.innerHTML = `${label ? `<span class="badge ${kind}">${CLS_ICON[kind] || ''} ${label}</span>` : ''}<p>${lines.map(esc).join('</p><p>')}</p>`;
  const log = $('#log');
  const item = document.createElement('div');
  item.className = 'log-item ' + kind;
  item.textContent = (label ? `[${label}] ` : '') + lines.join(' ');
  log.prepend(item);
  while (log.children.length > 60) log.lastChild.remove();
  if (speak) voice.speak(lines, { interrupt });
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function setActions(buttons) {
  const box = $('#actions');
  box.innerHTML = '';
  for (const [label, fn, cls = ''] of buttons) {
    const b = document.createElement('button');
    b.className = 'btn ' + cls;
    b.textContent = label;
    b.onclick = fn;
    box.appendChild(b);
  }
}

function setThinking(on, text = _t('m.1a00ca0b')) {
  $('#thinking').hidden = !on;
  $('#thinking-text').textContent = text;
  updateButtons();
}

function updateButtons() {
  const p = state.phase;
  const atHome = p === 'idle';
  $('#home').hidden = !atHome;
  $('main.layout').hidden = atHome;
  document.querySelectorAll('.tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === (atHome ? 'home' : p === 'lesson' ? 'lessons' : p === 'mreview' ? 'mistakes' : p === 'puzzle' ? 'puzzles' : 'play')));
  const puzzling = p === 'puzzle';
  $('#puzzle-ctrl').hidden = !puzzling;
  $('#lesson-ctrl').hidden = p !== 'lesson';
  if (p !== 'lesson') $('#ls-legend').hidden = true;
  $('#mr-ctrl').hidden = p !== 'mreview';
  if (puzzling || p === 'lesson' || p === 'mreview' || p === 'coord') {
    for (const id of ['#btn-new', '#btn-undo', '#btn-hint', '#btn-radar', '#btn-best', '#btn-ana', '#nav-ctrl', '#review-ctrl', '#human-ctrl']) $(id).hidden = true;
    $('#chat').hidden = true; $('#clocks').hidden = true;
    return;
  }
  $('#btn-best').hidden = false;
  $('#btn-ana').hidden = false;
  const reviewing = p === 'reviewing';
  $('#review-ctrl').hidden = !reviewing;
  $('#nav-ctrl').hidden = reviewing;
  $('#btn-ana').hidden = isHuman() && p !== 'over';
  for (const id of ['#btn-new', '#btn-undo', '#btn-hint', '#btn-radar', '#btn-best']) $(id).hidden = reviewing;
  if (reviewing) { $('#human-ctrl').hidden = true; $('#chat').hidden = true; $('#clocks').hidden = true; return; }
  $('#btn-new').hidden = false;
  $('#btn-undo').hidden = false;
  $('#btn-hint').disabled = p !== 'user';
  $('#btn-undo').disabled = !(p === 'user' || p === 'review' || (p === 'over' && !isRemote())) || state.chess.history().length === 0;
  // 사람과의 대국: 공정 플레이를 위해 도움 기능 끔
  const h = (isHuman() || (state.realMode && state.mode === 'coach')) && p !== 'over';
  $('#btn-hint').hidden = h;
  $('#btn-radar').hidden = h;
  $('#btn-best').hidden = h;
  const local = state.mode === 'coach';
  $('#human-ctrl').hidden = !(isRemote() || local) || state.ended || p === 'over' || p === 'idle';
  $('#btn-draw').hidden = !(isHuman() || local);
  $('#btn-resign').textContent = isAi() && remote.moves.length < 2 ? _t('m.66d28493') : local ? _t('m.e24ccb82') : _t('m.a9532df6');
  $('#chat').hidden = !isHuman();
  $('#clocks').hidden = !(isHuman() || (state.mode === 'coach' && lc.on && p !== 'idle'));
  if (state.realMode && state.mode === 'coach' && p !== 'over') $('#btn-undo').disabled = true;
  if (h && state.radar) { state.radar = false; $('#btn-radar').classList.remove('on'); }
}

function updateEval(userWin) {
  const show = settings.get().showEvalBar && !((isHuman() || (state.realMode && state.mode === 'coach')) && state.phase !== 'over') && !['puzzle', 'lesson', 'mreview', 'coord'].includes(state.phase);
  $('#evalbar').hidden = !show;
  if (userWin == null) return;
  $('#eval-fill').style.height = Math.max(2, Math.min(98, userWin)) + '%';
  $('#eval-label').textContent = _t('m.ea879228', Math.round(userWin));
}

// ── 기보 표시 ──
function renderMoves(keepView = false) {
  if (!keepView && state.view != null) { state.view = null; $('#view-note').hidden = true; }
  const h = state.chess.history();
  const box = $('#moves');
  let html = '';
  const cur = state.view == null ? h.length : state.view;
  // 흑 차례에서 시작한 국면(퍼즐 등)은 첫 칸을 비움
  const off = state.chess.history({ verbose: true })[0]?.color === 'b' ? 1 : 0;
  for (let i = -off; i < h.length; i += 2) {
    const tag = (k) => (state.tags[k] ? `<i class="tag ${state.tags[k]}" title="${coach.CLS_LABEL[state.tags[k]]}"></i>` : '');
    const cell = (k) => (k >= 0 && h[k] ? `<span class="nav-mv ${cur === k + 1 ? 'cur' : ''}" data-ply="${k + 1}">${h[k]}${tag(k)}</span>` : '<span></span>');
    html += `<div class="mv"><span class="no">${(i + off) / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`;
  }
  box.innerHTML = html;
  if (state.view == null) box.scrollTop = box.scrollHeight;
  else box.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  if (!keepView) refreshAnalysis();
}

function saveGame(extra = {}) {
  const h = state.chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  gameStore.set({ userColor: state.userColor, level: state.level, moves: h, tags: state.tags, startFen: state.startFen, mode: state.mode, aiLevel: state.aiLevel, lichessGameId: state.mode === 'lichessAi' ? remote.id : null, realMode: !!state.realMode, clock: state.mode === 'coach' ? lcSnapshot() : null, ...extra });
}

// ── 위협 레이더 ──
function radarMarks() {
  if (!state.radar) return [];
  const mine = hangingPieces(state.chess, state.userColor).map((h) => [h.square, 'danger']);
  const theirs = hangingPieces(state.chess, opp(state.userColor)).map((h) => [h.square, 'chance']);
  return [...mine, ...theirs];
}
function refreshMarks(extra = []) {
  board.setMarks([...extra, ...radarMarks()]);
}

// ── 사용자 수 ──
async function handleUserMove(from, to, dragged) {
  if (state.phase === 'puzzle') return puzzleMove(from, to, dragged);
  if (state.phase === 'lesson') return lessonMove(from, to);
  if (state.phase === 'mreview') return mrMove(from, to);
  if (state.phase !== 'user') return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion;
  if (legal.some((m) => m.promotion)) {
    promotion = await askPromotion();
    if (!promotion) { board.render(); return; }
  }
  state.phase = 'thinking';
  bestToken++;
  hideBestExplain();
  voice.stop();
  state.hintStage = 0;
  board.clearAnnotations();
  setActions([]);

  const fenBefore = state.chess.fen();
  if (state.realMode && state.mode === 'coach') {
    // 실전 모드: 코칭 없이 바로 두고, 끝난 뒤 리포트로 배움
    lcPress(state.userColor);
    const mv = state.chess.move({ from, to, promotion });
    await board.setPosition(state.chess.fen(), mv);
    syncBoardDecor();
    renderMoves();
    saveGame();
    if (state.chess.isGameOver()) return endGame();
    return opponentTurn();
  }
  if (isHuman()) {
    // 사람과의 대국: 분석·코칭 없이 바로 리체스로 보냄
    const mv = state.chess.move({ from, to, promotion });
    await board.setPosition(state.chess.fen(), mv);
    syncBoardDecor();
    renderMoves();
    saveGame();
    if (!(await pushUserMove())) {
      if (remoteOver()) return endGame();
      state.chess.undo();
      board.setPosition(state.chess.fen());
      syncBoardDecor();
      renderMoves();
      state.phase = 'user';
      updateButtons();
      say([_t('m.43f32ab3')], { kind: 'warn', label: _t('m.52b7ec5f') });
      return;
    }
    if (state.chess.isGameOver()) return endGame();
    return opponentTurn();
  }
  const beforeP = analyse(fenBefore, 1);
  const mv = state.chess.move({ from, to, promotion });
  const plyIndex = state.chess.history().length - 1;
  await board.setPosition(state.chess.fen(), mv);
  syncBoardDecor();
  renderMoves();
  saveGame();
  setThinking(true);

  let after;
  const over = state.chess.isGameOver();
  if (over) {
    const me = state.userColor;
    const v = state.chess.isCheckmate() ? 100 : 50;
    after = { terminal: { [me]: v, [opp(me)]: 100 - v }, lines: [] };
  } else {
    after = await analyse(state.chess.fen(), LEVELS[state.level].multipv);
  }
  const before = await beforeP;
  setThinking(false);

  const f = analyzeUserMove({ fenBefore, move: mv, before, after, plyIndex, mode: settings.get().strictness });
  state.lastFacts = f;
  state.tags[plyIndex] = f.cls;
  renderMoves();
  saveGame();
  updateEval(f.winAfter);

  if (over) return endGame();

  const out = coach.commentUserMove(f, { mode: settings.get().coachMode });
  state.lastOut = out;
  const kind = f.cls;
  if (out.speak || out.stop) say(out.lines, { kind, label: coach.CLS_LABEL[f.cls] });
  else say(out.lines, { kind, label: coach.CLS_LABEL[f.cls], speak: false });
  board.setArrows(out.arrows);
  refreshMarks(out.marks);

  if (out.stop) {
    stats.mistake(mistakeTag(f));
    if (f.missed?.move) {
      const bm = f.missed.move;
      mistakeBank.add({ fen: fenBefore, best: bm.from + bm.to + (bm.promotion || ''), bestSan: bm.san, played: mv.san, tag: mistakeTag(f), winBest: f.winBefore, cls: f.cls });
    }
    state.phase = 'review';
    updateButtons();
    if (settings.get().showPunish && f.punishLine.length) {
      await sleep(900);
      await playPunish(f.punishLine);
    }
    if (state.phase !== 'review') return;
    say(coach.retryPrompt(f), { kind: 'info', interrupt: false });
    setActions([
      [_t('m.58aeb65e'), retry, 'primary'],
      [_t('m.5fd78364'), showAnswer],
      [_t('m.a6945347'), proceed],
    ]);
    return;
  }
  await sleep(450);
  opponentTurn();
}

function mistakeTag(f) {
  if (f.oppMate) return 'mate_threat';
  if (f.movedHanging) return 'hung_moved_piece';
  if (f.newlyHanging.length || f.leftHanging.length) return 'hung_piece';
  if (f.oppBestFork.length) return 'allowed_fork';
  if (f.missed?.freeCapture) return 'missed_capture';
  return 'other';
}

// 응징 수순 재생 후 원래 국면으로 되감기
async function playPunish(pv) {
  const token = ++state.animToken;
  $('#replay-note').hidden = false;
  const tmp = new Chess(state.chess.fen());
  const savedArrows = board.arrows;
  for (const uci of pv.slice(0, 3)) {
    if (token !== state.animToken) break;
    let m;
    try { m = tmp.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    board.setArrows([[m.from, m.to, m.color === state.userColor ? 'blue' : 'red']]);
    await board.setPosition(tmp.fen(), m, 420);
    board.setLastMove(m);
    await sleep(token === state.animToken ? 900 : 0);
  }
  if (token === state.animToken) await sleep(500);
  $('#replay-note').hidden = true;
  await board.setPosition(state.chess.fen());
  syncBoardDecor();
  board.setArrows(savedArrows);
}

function refreshEval() {
  if (isHuman()) return;
  const fen = state.chess.fen();
  if (state.chess.isGameOver()) return;
  analyse(fen, 1).then((a) => { if (state.chess.fen() === fen) updateEval(winPct(a.lines[0], state.userColor)); }).catch(() => {});
}

function retry() {
  if (state.phase !== 'review') return;
  state.animToken++;
  const ply = state.chess.history().length - 1;
  delete state.tags[ply];
  state.chess.undo();
  stats.bump('retries');
  state.phase = 'user';
  board.setPosition(state.chess.fen());
  syncBoardDecor();
  board.clearAnnotations();
  refreshMarks();
  renderMoves();
  saveGame();
  setActions([]);
  updateButtons();
  showBest();
  say([_t('m.979b40f8'), _t('m.b47dc5a7')], { kind: 'info' });
  refreshEval();
}

function showAnswer() {
  const f = state.lastFacts;
  if (!f?.missed) return;
  board.setArrows([[f.missed.move.from, f.missed.move.to, 'green'], ...(f.oppBest ? [[f.oppBest.from, f.oppBest.to, 'red']] : [])]);
  say([coach.answerText(f), _t('m.3ce76adc')], { kind: 'hint', label: _t('m.66028d97') });
  setActions([
    [_t('m.58aeb65e'), retry, 'primary'],
    [_t('m.a6945347'), proceed],
  ]);
}

function proceed() {
  if (state.phase !== 'review') return;
  state.animToken++;
  setActions([]);
  board.clearAnnotations();
  opponentTurn();
}

// ── 상대 수 ──
async function opponentTurn() {
  state.phase = 'opp';
  updateButtons();
  if (state.mode === 'coach') lcRun(opp(state.userColor));
  setThinking(true, _t('m.14aafe7b'));
  const fenBefore = state.chess.fen();
  let uci = null;
  if (isRemote()) {
    setThinking(true, isAi() ? _t('m.cc472455') : _t('m.14aafe7b'));
    if (!(await pushUserMove())) {
      setThinking(false);
      if (remoteOver()) return endGame();
      state.phase = 'review';
      updateButtons();
      say([_t('m.37adca13')], { kind: 'warn', label: _t('m.52b7ec5f') });
      setActions([[_t('m.be972e9a'), proceed, 'primary']]);
      return;
    }
    const n = state.chess.history().length;
    const gid = remote.id;
    const gen = remote.gen;
    await waitRemote(() => remoteUcis().length > n || remoteOver() || !isRemote() || remote.id !== gid || remote.gen !== gen);
    if (!isRemote() || remote.id !== gid || remote.gen !== gen) return;
    if (remoteUcis().length < n) { setThinking(false); rebuildFromRemote(); state.phase = 'user'; updateButtons(); return; } // 무르기 수락됨
    if (remoteUcis().length <= n) { setThinking(false); return endGame(); }
    uci = remoteUcis()[n];
    setSource('');
  } else {
    // 오프닝: 같은 실력대 사람들이 리체스에서 실제로 둔 수 (토큰이 있을 때)
    uci = await bookMove(fenBefore);
  }
  if (!uci) {
    const L = LEVELS[state.level] || LEVELS[3];
    let analysis;
    // 스톡피시 대국: 항상 내 기기 엔진, 레벨이 높을수록 더 깊이 계산
    try { analysis = await engine.analyseLocal(fenBefore, { multipv: L.multipv, depth: L.depth || 12, movetime: L.movetime || 2500 }); }
    catch { analysis = await analyse(fenBefore, L.multipv); }
    uci = pickOpponentMove(analysis, state.chess.turn(), state.level);
  }
  if (state.ended || state.chess.fen() !== fenBefore) { setThinking(false); return; } // 그사이 기권·무승부·새 게임
  if (state.mode === 'coach') lcPress(opp(state.userColor));
  await sleep(250);
  setThinking(false);
  const mv = state.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const plyIndex = state.chess.history().length - 1;
  await board.setPosition(state.chess.fen(), mv, 320);
  syncBoardDecor();
  renderMoves();
  saveGame();

  if (state.chess.isGameOver()) return endGame();

  if (state.realMode && state.mode === 'coach') {
    board.setArrows([]);
    state.phase = 'user';
    updateButtons();
    lcRun(state.userColor);
    return;
  }
  if (isHuman()) {
    board.setArrows([]);
    refreshMarks();
    state.phase = 'user';
    updateButtons();
    return;
  }
  const o = analyzeOpponentMove({ fenBefore, move: mv, plyIndex });
  const oc = coach.commentOpponentMove(o, { checkWarn: settings.get().checkWarn });
  if (oc.lines.length) say(oc.lines, { kind: oc.warn ? 'warn' : 'info', label: oc.warn ? _t('m.33f3118c') : '', interrupt: false });
  board.setArrows([]);
  refreshMarks(settings.get().checkWarn ? oc.marks : []);

  state.phase = 'user';
  updateButtons();
  showBest();
  if (settings.get().oppAnalysis !== false) explainOppMove(fenBefore, mv, plyIndex, oc);
  // 사용자가 생각하는 동안 미리 분석
  analyse(state.chess.fen(), 1).then((a) => {
    if (state.phase === 'user' || state.phase === 'thinking') updateEval(winPct(a.lines[0], state.userColor));
  }).catch(() => {});
}

const REMOTE_END = {
  resign: (win) => (win ? [_t('m.e75a10b6')] : [_t('m.01daa288')]),
  outoftime: (win) => (win ? [_t('m.90a1bb1c')] : [_t('m.771d13b9')]),
  timeout: (win) => (win ? [_t('m.f34d3c95')] : [_t('m.5237c7f4')]),
  aborted: () => [_t('m.ff995a62')],
  draw: () => [_t('m.80b0933a')],
};
// 상대 수 분석: 좋은 수였는지, 무엇을 했고 무엇을 노리는지
async function explainOppMove(fenBefore, mv, plyIndex, oc) {
  const fenAfter = state.chess.fen();
  let before, after;
  try {
    before = await analyse(fenBefore, 1);
    after = await analyse(fenAfter, 1);
  } catch { return; }
  if (state.chess.fen() !== fenAfter || state.phase !== 'user') return; // 그새 내가 수를 뒀으면 생략
  const f = analyzeUserMove({ fenBefore, move: mv, before, after, plyIndex, mode: settings.get().strictness });
  f.threat = threatAfter(fenAfter, mv.color, mv.to);
  state.tags[plyIndex] = f.cls;
  renderMoves(true);
  saveGame();
  const lines = coach.commentOppAnalysis(f);
  const warn = oc?.warn ? oc.lines : [];
  const bad = ['mistake', 'blunder'].includes(f.cls);
  say([_t('m.5899ff1d', mv.san), ...lines, ...warn], { kind: bad ? 'hint' : warn.length ? 'warn' : 'info', label: _t('m.425c865c', coach.CLS_LABEL[f.cls] || ''), interrupt: false });
  if (f.threat && !f.features.mate) {
    const t = f.threat.move;
    board.setArrows([...board.arrows.filter((a) => a[2] !== 'red'), [t.from, t.to, 'red', 12]]);
  }
}

async function endGame() {
  if (state.ended) return;
  lcStop();
  state.ended = true;
  state.phase = 'over';
  updateButtons();
  const c = state.chess;
  if (isRemote() && c.isGameOver()) await pushUserMove(); // 마지막 내 수(체크메이트 등)를 리체스에 보냄
  if (isRemote() && !c.isGameOver()) await waitRemote(remoteOver, 3000);
  let result = 'draw';
  let lines;
  if (c.isGameOver()) {
    lines = coach.gameOverText(c, state.userColor);
    if (c.isCheckmate()) result = c.turn() === state.userColor ? 'loss' : 'win';
    else if (isRemote() && remote.winner) { result = remote.winner[0] === state.userColor ? 'win' : 'loss'; lines = (REMOTE_END[remote.status] || (() => [_t('m.423cfc22')]))(result === 'win'); }
  } else if (state.localEnd) {
    ({ result, lines } = state.localEnd);
  } else {
    // 리체스 쪽 사유(기권·시간 등)로 끝남
    result = remote.winner ? (remote.winner[0] === state.userColor ? 'win' : 'loss') : 'draw';
    lines = (REMOTE_END[remote.status] || (() => [_t('m.423cfc22')]))(result === 'win');
  }
  if (remote.status !== 'aborted' || !isRemote()) {
    stats.bump('games');
    stats.bump(result === 'win' ? 'wins' : result === 'loss' ? 'losses' : 'draws');
  }
  if (isAi() && remote.status !== 'aborted' && !state.abandoned) { const m = adaptAfterGame(result); if (m) lines.push(m); }
  if (state.mode === 'coach') { const m = adaptLocal(result); if (m) lines.push(m); }
  say(lines, { kind: result === 'win' ? 'win' : 'info', label: _t('m.c67ed36b'), interrupt: false });
  if (result === 'win') updateEval(100);
  if (result === 'loss') updateEval(0);
  const rec = (localUcis().length && !(isRemote() && remote.status === 'aborted'))
    ? { mode: state.mode, level: state.mode === 'coach' ? state.level : state.aiLevel, userColor: state.userColor, result, reason: (lines[0] || '').slice(0, 80), ucis: localUcis(), startFen: state.startFen, lichessId: isRemote() ? remote.id : null, opp: isHuman() ? (state.userColor === 'w' ? remote.full?.black?.name : remote.full?.white?.name) || '' : '' }
    : null;
  const due = mistakeBank.due().length;
  const actions = [[_t('m.5b4d0867'), openNewGame, 'primary'], [_t('m.ef6094aa'), () => reviewCurrentGame()], ...(due ? [[_t('m.f2412b2d', due), startMistakes]] : [])];
  if (isRemote() && remote.id) {
    const id = remote.id;
    clearInterval(clockTimer);
    actions.push([_t('m.e2c02ea8'), () => openHub('game', id)]);
    actions.push([_t('m.422011c4'), () => window.open(lichess.gameUrl(id), '_blank')]);
    saveGame({ over: true });
    closeRemote();
    updateButtons();
  } else {
    saveGame({ over: true });
    const imp = await importToLichess().catch(() => null);
    if (imp) {
      if (rec) rec.lichessId = imp.id;
      saveGame({ over: true, importedId: imp.id });
      actions.push([_t('m.e2c02ea8'), () => openHub('game', imp.id)]);
      actions.push([_t('m.422011c4'), () => window.open(imp.url, '_blank')]);
      say([_t('m.97ff28c8')], { kind: 'info', interrupt: false, speak: false });
    } else if (settings.get().lichessToken && settings.get().autoImport) {
      say([_t('m.7ed8adb3')], { kind: 'warn', interrupt: false, speak: false });
    }
  }
  let saved = null;
  if (rec) { saved = history.add(rec); activity.touch('game'); }
  if (saved) actions.splice(1, 0, [_t('m.43390c65'), () => openReport(saved)]);
  state.localEnd = null;
  if (saved && state.realMode && state.phase === 'over') { setActions(actions); setTimeout(() => openReport(saved), 600); return; }
  if (state.phase === 'over') setActions(actions);
}

// 스톡피시 대국 무승부 제안: 엔진이 자기가 유리하지 않다고 보면 받아들임
async function offerLocalDraw() {
  const ply = state.chess.history().length;
  if (ply < 20) { toast(_t('m.770f7bc9')); return; }
  if (!confirm(_t('m.a1e31563'))) return;
  const fen = state.chess.fen();
  setThinking(true, _t('m.b0b18dfd'));
  let a;
  try { a = await engine.analyseLocal(fen, { multipv: 1, depth: 14, movetime: 2000 }); } catch { a = await analyse(fen, 1); }
  setThinking(false);
  if (state.ended || state.chess.fen() !== fen) return;
  const oppWin = winPct(a.lines[0], opp(state.userColor));
  if (oppWin <= 56) {
    state.localEnd = { result: 'draw', lines: [_t('m.5826432e')] };
    state.animToken++; setActions([]);
    return endGame();
  }
  toast(_t('m.f857717a', Math.round(oppWin)));
}

// ── 힌트 ──
async function hint() {
  if (state.phase !== 'user' || isHuman()) return;
  const fen = state.chess.fen();
  setThinking(true, _t('m.5ccd1d09'));
  const a = await analyse(fen, 1);
  setThinking(false);
  if (state.chess.fen() !== fen) return;
  const bm = uciToMove(fen, a.lines[0]?.pv[0]);
  state.hintStage = Math.min(2, state.hintStage + 1);
  const h = coach.hintText(bm, bm ? moveFeatures(fen, bm, state.chess.history().length) : null, state.hintStage);
  stats.bump('hintUses');
  board.setArrows(h.arrows);
  refreshMarks(h.marks);
  say(h.lines, { kind: 'hint', label: state.hintStage === 1 ? _t('m.3bd6f58c') : _t('m.37483a87') });
}

// ── ⏮ ◀ ▶ ⏭ 지난 수 둘러보기 (게임은 그대로) ──
function gameFens() {
  const c = newGameChess();
  const fens = [c.fen()];
  const moves = [];
  for (const m of state.chess.history({ verbose: true })) { const x = c.move({ from: m.from, to: m.to, promotion: m.promotion }); fens.push(c.fen()); moves.push(x); }
  return { fens, moves };
}
async function navTo(i) {
  if (rv.on) return reviewGo(i);
  const { fens, moves } = gameFens();
  const n = fens.length - 1;
  i = Math.max(0, Math.min(n, i));
  const prev = state.view == null ? n : state.view;
  if (i === n) {
    // 현재 국면으로 돌아옴
    if (state.view == null) return;
    state.view = null;
    $('#view-note').hidden = true;
    await board.setPosition(state.chess.fen());
    syncBoardDecor();
    refreshMarks();
    renderMoves(true);
    refreshEval();
    showBest();
    refreshAnalysis();
    return;
  }
  state.view = i;
  bestToken++;
  hideBestExplain();
  const m = moves[i - 1] || null;
  await board.setPosition(fens[i], i === prev + 1 ? m : null, i === prev + 1 ? 220 : 0);
  board.setLastMove(m);
  const ch = new Chess(fens[i]);
  if (ch.inCheck()) { const k = ch.board().flat().find((p) => p && p.type === 'k' && p.color === ch.turn()); board.setCheck(k.square); } else board.setCheck(null);
  board.setArrows([]);
  board.setMarks([]);
  $('#view-note').hidden = false;
  $('#view-note').textContent = _t('m.4c51ef2b', i === 0 ? _t('m.9fadfba9') : _t('m.e18c7d6b', Math.floor((i - 1) / 2) + 1, i % 2 ? '.' : '...', moves[i - 1].san));
  renderMoves(true);
  if (!isHuman()) analyse(fens[i], 1).then((a) => { if (state.view === i) updateEval(winPct(a.lines[0], state.userColor)); }).catch(() => {});
  refreshAnalysis();
}
const viewIdx = () => (state.view == null ? state.chess.history().length : state.view);

// ── 🔬 분석 패널 (메인 화면) ──
let anaTimer = null;
let anaToken = 0;
function analysisFen() {
  if (rv.on) return rv.fens[rv.idx];
  if (state.view != null) return gameFens().fens[state.view];
  return state.chess.fen();
}
function refreshAnalysis() {
  const box = $('#ana-panel');
  const on = settings.get().showAnalysis && !(isHuman() && !state.ended);
  box.hidden = !on;
  if (!on) return;
  const tok = ++anaToken;
  clearTimeout(anaTimer);
  const body = $('#ana-body');
  body.innerHTML = _t('m.43656f45');
  anaTimer = setTimeout(() => {
    const fen = analysisFen();
    renderAnalysis(body, fen, {
      compact: true,
      stillValid: () => tok === anaToken && analysisFen() === fen,
      onMastersGame: (pgn) => toast(_t('m.44da3754')),
    });
  }, 300);
}
function toggleAnalysis() {
  if (isHuman() && !state.ended) return;
  const on = !settings.get().showAnalysis;
  settings.set({ showAnalysis: on });
  $('#btn-ana').classList.toggle('on', on);
  refreshAnalysis();
  if (on) $('#ana-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── 🎯 추천 수 화살표: 좋은 수일수록 굵게 (최대 3개) ──
const BEST_STYLE = [['green', 24], ['blue', 15], ['orange', 9]];
let bestToken = 0;
async function showBest() {
  const tok = ++bestToken;
  hideBestExplain();
  if (!settings.get().showBest || isHuman() || state.realMode || state.phase !== 'user' || state.view != null) return;
  const fen = state.chess.fen();
  let a;
  try { a = await analyse(fen, 3); } catch { return; }
  if (tok !== bestToken || state.phase !== 'user' || state.chess.fen() !== fen || !settings.get().showBest) return;
  const lines = (a.lines || []).filter((l) => l.pv?.length);
  if (!lines.length) return;
  const bestW = winPct(lines[0], state.userColor);
  const arrows = [];
  const picks = [];
  lines.slice(0, 3).forEach((l, i) => {
    if (i > 0 && bestW - winPct(l, state.userColor) > 15) return; // 많이 나쁜 수는 추천하지 않음
    const u = l.pv[0];
    const [color, w] = BEST_STYLE[i];
    arrows.push([u.slice(0, 2), u.slice(2, 4), color, w]);
    picks.push({ l, i, color });
  });
  board.setArrows([...board.arrows.filter((x) => x[2] === 'red'), ...[...arrows].reverse()]); // 상대 위협(빨강)은 유지, 굵은 화살표가 맨 위
  renderBestExplain(fen, a, picks);
}

// 추천 수마다 '왜 이 순위인지' 해설
const BEST_DOT = { green: '🟢', blue: '🔵', orange: '🟠' };
const BEST_RANK = [_t('m.2b071ee8'), _t('m.0bc25064'), _t('m.a99c9f42')];
function renderBestExplain(fen, a, picks) {
  const box = $('#best-panel');
  const ply = state.chess.history().length;
  const facts = picks.map(({ l }) => {
    const m = uciToMove(fen, l.pv[0]);
    if (!m) return null;
    const after = { lines: [{ ...l, pv: l.pv.slice(1) }] }; // 이 수를 둔 뒤의 예상 수순
    const f = analyzeUserMove({ fenBefore: fen, move: m, before: a, after, plyIndex: ply, mode: settings.get().strictness });
    f.threat = threatAfter(f.features.afterFen, m.color, m.to);
    return f;
  });
  const bestW = facts[0]?.winAfter ?? 50;
  const sanLine = (pv) => { const c = new Chess(fen); const out = []; for (const u of pv.slice(0, 5)) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } } return out.join(' '); };
  const rows = picks.map(({ l, i, color }, k) => {
    const f = facts[k];
    if (!f) return '';
    const lines = coach.explainCandidate(f, i, bestW - f.winAfter, facts[0]);
    return _t('m.b8213b00', color, k, BEST_DOT[color], BEST_RANK[i], esc(f.move.san), esc(moveNounKo(f.move)), Math.round(f.winAfter), lines.map((x) => `<li>${esc(x)}</li>`).join(''), esc(sanLine(l.pv)));
  }).join('');
  box.innerHTML = _t('m.95420269', rows);
  box.hidden = false;
  // 줄에 마우스를 올리면 그 화살표만 강조
  box.querySelectorAll('[data-bx]').forEach((row) => {
    row.onmouseenter = () => { const p = picks[+row.dataset.bx]; const u = p.l.pv[0]; board.setArrows([[u.slice(0, 2), u.slice(2, 4), p.color, 24]]); };
    row.onmouseleave = () => board.setArrows(picks.map((p) => [p.l.pv[0].slice(0, 2), p.l.pv[0].slice(2, 4), p.color, BEST_STYLE[p.i][1]]).reverse());
  });
  $('#bx-say').onclick = () => {
    const speech = picks.map(({ i }, k) => (facts[k] ? [`${BEST_RANK[i]}, ${moveNounKo(facts[k].move)}.`, ...coach.explainCandidate(facts[k], i, bestW - facts[k].winAfter, facts[0])] : [])).flat();
    const was = settings.get().textOnly;
    settings.set({ textOnly: false });
    voice.speak(speech);
    settings.set({ textOnly: was });
  };
}
function hideBestExplain() { const b = $('#best-panel'); if (b) { b.hidden = true; b.innerHTML = ''; } }
function toggleBest() {
  if (isHuman()) return;
  const on = !settings.get().showBest;
  settings.set({ showBest: on });
  $('#btn-best').classList.toggle('on', on);
  bestToken++;
  if (on) {
    say([_t('m.c613c3c5'), _t('m.c6a5f7cf')], { kind: 'info', label: _t('m.db3b5b35') });
    showBest();
  } else { hideBestExplain(); if (state.phase === 'user') board.setArrows([]); }
}

function toggleRadar() {
  if (isHuman()) return;
  state.radar = !state.radar;
  $('#btn-radar').classList.toggle('on', state.radar);
  refreshMarks();
  if (state.radar) {
    stats.bump('radarUses');
    const n = stats.get().radarUses;
    const lines = [_t('m.50e701af')];
    if (n % 10 === 0) lines.push(_t('m.cfa5941b'));
    say(lines, { kind: 'info', label: _t('m.f59ec9eb') });
  }
}

// 무르기 대체: 내 마지막 수 직전 장면부터 리체스 AI 새 대국을 만든다 (기존 대국은 기권 처리)
// 🧪 리체스 AI 무르기 자동 시험: 레벨 1 AI 대국을 만들어 한 수 두고 무르기를 요청해 본 뒤 대국을 취소한다
async function testTakeback(out) {
  const t = token();
  const log = (m) => { out.textContent = m; };
  if (isRemote() && !state.ended && !remoteOver()) { log(_t('m.3ce23a46')); return; }
  log(_t('m.86385992'));
  const g = await lichess.challengeAi(t, { level: 1, color: 'w' });
  if (g.error) { log(_t('m.b4dd87c0', g.status || g.error)); return; }
  let moves = [];
  let full = false;
  let ok = false;
  const waitFor = (pred, ms) => new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (pred()) { clearInterval(iv); res(true); } else if (Date.now() - t0 > ms) { clearInterval(iv); res(false); } }, 150); });
  let done = false;
  let cur = null;
  const open = () => {
    cur = lichess.streamGame(t, g.id, (ev) => {
      const s2 = ev.type === 'gameFull' ? ev.state : ev.type === 'gameState' ? ev : null;
      if (ev.type === 'gameFull') full = true;
      if (s2) moves = s2.moves ? s2.moves.trim().split(/\s+/) : [];
    }, () => { if (!done) setTimeout(() => { if (!done) open(); }, 500); });
  };
  open();
  const st = { close: () => { done = true; cur?.close(); } };
  try {
    if (!(await waitFor(() => full, 8000))) { log(_t('m.8503824a')); return; }
    log(_t('m.b162e4ba'));
    await lichess.boardMove(t, g.id, 'e2e4');
    if (!(await waitFor(() => moves.length >= 2, 15000))) { log(_t('m.20935618')); return; }
    log(_t('m.adf1e983'));
    const r = await lichess.boardTakeback(t, g.id);
    ok = r.ok && (await waitFor(() => moves.length < 2, 8000));
    settings.set({ takebackWorks: ok });
    log(ok
      ? _t('m.9eead6fb')
      : _t('m.f00554dd', r.status));
  } finally {
    st.close();
    // 시험 대국 정리: 2수 미만이면 취소(기록 안 남음), 아니면 기권
    const a = await lichess.boardAbort(t, g.id);
    if (!a.ok) await lichess.boardResign(t, g.id);
    out.textContent += a.ok ? _t('m.04c90dbd') : _t('m.f9fdc766');
  }
}

async function undoByNewGame() {
  const c = new Chess(state.chess.fen());
  const hist = state.chess.history({ verbose: true });
  const back = hist.length && hist[hist.length - 1].color !== state.userColor ? 2 : 1;
  const all = gameFens();
  const target = all.fens[Math.max(0, all.fens.length - 1 - back)];
  void c;
  const oldId = remote.id;
  state.abandoned = true;
  closeRemote();
  remote.id = null;
  if (oldId) lichess.boardResign(token(), oldId).catch?.(() => {});
  state.abandoned = false;
  await startAiGame(state.userColor, state.aiLevel, { fen: target, intro: [_t('m.4c01c654')] });
}

async function undo() {
  if (state.phase === 'review') return retry();
  if (isRemote()) {
    if (state.phase !== 'user' && !(isHuman() && state.phase === 'opp')) return;
    voice.stop();
    if (isAi() && settings.get().takebackWorks === false && state.phase === 'user') return undoByNewGame();
    setThinking(true, isAi() ? _t('m.129d38f7') : _t('m.26117aaf'));
    state.phase = 'thinking';
    const before = remoteUcis().length;
    const r = await lichess.boardTakeback(token(), remote.id);
    const ok = r.ok && (await waitRemote(() => remoteUcis().length < before || remoteOver(), isHuman() ? 20000 : 6000)) && !remoteOver();
    setThinking(false);
    state.phase = 'user';
    if (!ok && isAi() && !remoteOver()) return undoByNewGame(); // 리체스 AI가 안 받아주면 그 장면부터 새 대국으로
    if (!ok) { if (state.chess.turn() !== state.userColor && isHuman()) state.phase = 'opp'; updateButtons(); say([_t('m.fa50b1e2'), _t('m.8bb8be79')], { kind: 'info' }); return; }
    rebuildFromRemote();
    setActions([]);
    say([_t('m.e973670c')], { kind: 'info' });
    if (state.chess.turn() !== state.userColor) return opponentTurn();
    updateButtons();
    refreshEval();
    return;
  }
  if (!['user', 'over'].includes(state.phase)) return;
  state.ended = false;
  state.animToken++;
  voice.stop();
  // 상대 수 + 내 수를 함께 무르기
  let n = 0;
  while (state.chess.history().length && n < 2) {
    const last = state.chess.undo();
    delete state.tags[state.chess.history().length];
    n++;
    if (last.color === state.userColor) break;
  }
  if (state.chess.turn() !== state.userColor && state.chess.history().length === 0) {
    // 흑으로 시작했는데 다 물린 경우 상대가 다시 둔다
    board.setPosition(state.chess.fen());
    return opponentTurn();
  }
  state.phase = 'user';
  board.setPosition(state.chess.fen());
  syncBoardDecor();
  board.clearAnnotations();
  refreshMarks();
  renderMoves();
  saveGame();
  setActions([]);
  updateButtons();
  say([_t('m.e973670c')], { kind: 'info' });
  refreshEval();
  showBest();
}

// ── 새 게임 ──
async function openNewGame() {
  const dlg = $('#dlg-new');
  const a = autoLevel();
  $('#new-ailevel').options[0].textContent = _t('m.c545b85c', a.level, a.why);
  const la = autoLocalLevel();
  $('#new-locallevel').options[0].textContent = _t('m.c545b85c', la.level, la.why);
  $('#new-locallevel').value = settings.get().localLevelChoice || 'auto';
  const pref = settings.get().oppChoice;
  const opp = pref === 'lichess' || pref === 'stockfish' ? pref : (token() ? 'lichess' : 'stockfish');
  dlg.querySelector(`[name=opp][value=${opp}]`).checked = true;
  dlg.querySelector(`[name=style][value=${settings.get().playStyle === 'real' ? 'real' : 'practice'}]`).checked = true;
  $('#new-tc').value = settings.get().timeControl || '10+5';
  syncNewDlg();
  if (isHuman() && !state.ended && !remoteOver()) { say([_t('m.7ff705f0')], { kind: 'warn', label: _t('m.80fe8872') }); return; }
  $('#new-ailevel').value = settings.get().aiLevelChoice || 'auto';
  dlg.showModal();
}
async function startAiGame(color, aiLevel, { fen = null, intro = [] } = {}) {
  if (aiLevel === 'auto' || !aiLevel) aiLevel = autoLevel().level;
  if (!token()) {
    say([_t('m.6781e224')], { kind: 'warn', label: _t('m.1a283db7') });
    return;
  }
  setThinking(true, _t('m.75be4e7f'));
  await leaveRemoteGame();
  const r = await lichess.challengeAi(token(), { level: aiLevel, color, fen });
  setThinking(false);
  if (r.error) {
    console.warn('challengeAi', r);
    say([r.error === 'auth'
      ? _t('m.d7e0566e')
      : _t('m.3d5c2813')], { kind: 'warn', label: _t('m.e29d147e') });
    return;
  }
  startGame(color, state.level, intro, { mode: 'lichessAi', aiLevel, gameId: r.id, fen });
}

function syncNewDlg() {
  const sf = document.querySelector('#form-new [name=opp]:checked')?.value === 'stockfish';
  $('#fs-ailevel').hidden = sf;
  $('#fs-locallevel').hidden = !sf;
  $('#fs-style').hidden = !sf;
  $('#tc-row').hidden = !(sf && document.querySelector('#form-new [name=style]:checked')?.value === 'real');
}

function startGame(color, level, intro = [], opts = {}) {
  state.animToken++;
  voice.stop();
  if (opts.mode !== 'lichessAi' && opts.mode !== 'lichessHuman') { if (isRemote()) leaveRemoteGame(); }
  state.mode = opts.mode || 'coach';
  state.realMode = state.mode === 'coach' && !!opts.real;
  lcSetup(state.mode === 'coach' ? opts.clock : null);
  state.aiLevel = opts.aiLevel || state.aiLevel || 2;
  state.ended = false;
  state.abandoned = false;
  state.startFen = opts.fen || null;
  state.chess = newGameChess();
  state.userColor = color;
  state.level = level;
  if (isAi()) connectRemote(opts.gameId);
  state.tags = {};
  state.hintStage = 0;
  board.setOrientation(color);
  board.setPosition(state.chess.fen());
  board.clearAnnotations();
  syncBoardDecor();
  renderMoves();
  saveGame();
  setActions([]);
  updateEval(50);
  levelLabel();
  const first = state.chess.history().length === 0 && !state.startFen;
  say([...intro, isAi() ? (opts.fen ? _t('m.1e492ce2', state.aiLevel) : _t('m.23cd821f', state.aiLevel)) : _t('m.d8078ce6', colorKo(color), level, LEVELS[level].name), ...(first ? [color === 'w' ? _t('m.ceff08eb') : _t('m.b42b591c')] : [])], { kind: 'info' });
  if (state.realMode) say([_t('m.8e08cb1f', lc.on ? _t('m.7ef0003d', lc.base / 60, lc.inc ? _t('m.fd1b4518', lc.inc / 1000) : '') : '')], { kind: 'info', interrupt: false });
  if (state.chess.turn() !== color) opponentTurn();
  else { state.phase = 'user'; updateButtons(); lcRun(color); if (!state.realMode) { analyse(state.chess.fen(), 1); showBest(); } }
}

function restoreGame(g) {
  state.mode = g.mode || 'coach';
  state.realMode = state.mode === 'coach' && !!g.realMode;
  lcSetup(state.mode === 'coach' ? g.clock : null);
  state.aiLevel = g.aiLevel || 2;
  state.ended = false;
  state.startFen = g.startFen || null;
  if ((g.mode === 'lichessAi' || g.mode === 'lichessHuman') && !g.over) {
    state.userColor = g.userColor;
    state.level = g.level;
    state.tags = g.tags || {};
    state.chess = newGameChess();
    board.setOrientation(g.userColor);
    levelLabel();
    if (!token() || !g.lichessGameId) {
      state.mode = 'coach';
      return showIdle([_t('m.325612e5')]);
    }
    state.phase = 'opp';
    updateButtons();
    setThinking(true, _t('m.ca6fe5b4'));
    connectRemote(g.lichessGameId, () => {
      setThinking(false);
      rebuildFromRemote();
      if (remoteOver()) return endGame();
      say([_t('m.fd554bf6')], { kind: 'info' });
      if (isHuman()) { levelLabel(); startClocks(); loadChat(); }
      if (state.chess.turn() === state.userColor) { state.phase = 'user'; updateButtons(); if (!isHuman()) refreshEval(); }
      else opponentTurn();
    });
    return;
  }
  if (isRemote()) remote.id = g.lichessGameId;
  state.chess = newGameChess();
  state.userColor = g.userColor;
  state.level = g.level;
  state.tags = g.tags || {};
  for (const u of g.moves) {
    try { state.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
  }
  board.setOrientation(g.userColor);
  board.setPosition(state.chess.fen());
  syncBoardDecor();
  renderMoves();
  levelLabel();
  if (state.chess.isGameOver() || g.over) {
    state.phase = 'over'; state.ended = true; updateButtons();
    const acts = [[_t('m.5b4d0867'), openNewGame, 'primary']];
    const id = g.lichessGameId || g.importedId;
    if (id) acts.push([_t('m.422011c4'), () => window.open(lichess.gameUrl(id), '_blank')]);
    setActions(acts);
    return;
  }
  say([state.realMode ? _t('m.cb7e4b48') : _t('m.57907f3a')], { kind: 'info' });
  if (state.chess.turn() === state.userColor) {
    state.phase = 'user'; updateButtons(); lcRun(state.userColor);
    if (state.realMode) return;
    analyse(state.chess.fen(), 1).then((a) => updateEval(winPct(a.lines[0], state.userColor)));
    showBest();
  } else opponentTurn();
}

// ── 승급 선택 ──
function askPromotion() {
  return new Promise((resolve) => {
    const dlg = $('#dlg-promo');
    const box = dlg.querySelector('.promo-choices');
    box.innerHTML = '';
    for (const p of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.className = 'promo-btn';
      b.innerHTML = board.pieceHtml(state.userColor + p);
      b.onclick = () => { dlg.close(); resolve(p); };
      box.appendChild(b);
    }
    dlg.onclose = () => resolve(null);
    dlg.showModal();
  });
}

// ── 설정 ──
function openSettings() {
  const s = settings.get();
  const dlg = $('#dlg-settings');
  dlg.querySelector(`[name=gender][value=${s.voiceGender}]`).checked = true;
  const sel = $('#set-voice');
  sel.innerHTML = _t('m.46444f08') + voice.voices.map((v) => `<option value="${esc(v.name)}">${esc(v.name)}</option>`).join('');
  sel.value = s.voiceName || '';
  $('#set-rate').value = s.rate;
  $('#rate-val').textContent = s.rate.toFixed(1) + _t('m.61569786');
  $('#set-textonly').checked = s.textOnly;
  $('#set-coachmode').value = s.coachMode;
  $('#set-strict').value = s.strictness;
  $('#set-evalbar').checked = s.showEvalBar;
  $('#set-checkwarn').checked = s.checkWarn;
  $('#set-punish').checked = s.showPunish;
  $('#set-pieces').value = s.pieceStyle || '3d';
  $('#set-boardskin').value = s.boardSkin || 'wood';
  $('#set-theme').value = s.theme || 'auto';
  { let cur = 'auto'; try { cur = localStorage.getItem('ct-lang') || 'auto'; } catch {}
    $('#set-lang').innerHTML = `<option value="auto">${_t('m.langauto')}</option>` + LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
    $('#set-lang').value = cur; }
  $('#set-sound').checked = s.boardSound !== false;
  $('#set-motion').checked = s.boardMotion !== false;
  $('#set-oppana').checked = s.oppAnalysis !== false;
  $('#set-enginemode').value = s.engineMode;
  $('#set-enginesize').value = s.engineSize || 'auto';
  $('#enginesize-now').textContent = _t('m.ab4a1176', pickEngineSize(s.engineSize) === 'full' ? _t('m.f6ae0e64') : _t('m.e54376e1'));
  $('#set-token').value = s.lichessToken;
  $('#set-autoimport').checked = s.autoImport;
  renderAccount();
  $('#set-usebook').checked = s.useBook;
  $('#token-status').textContent = '';
  const u = lichess.usage;
  $('#usage-note').textContent = _t('m.df5089a7', u.cloud, u.tablebase, u.explorer, u.local);
  $('#voice-note').hidden = voice.hasNaturalVoice();
  if (!voice.voices.length) $('#voice-note').textContent = _t('m.d7f96b0f');
  dlg.showModal();
}

function readSettings() {
  const dlg = $('#dlg-settings');
  const prevSize = pickEngineSize(settings.get().engineSize);
  settings.set({
    voiceGender: dlg.querySelector('[name=gender]:checked').value,
    voiceName: $('#set-voice').value,
    rate: parseFloat($('#set-rate').value),
    textOnly: $('#set-textonly').checked,
    coachMode: $('#set-coachmode').value,
    strictness: $('#set-strict').value,
    showEvalBar: $('#set-evalbar').checked,
    checkWarn: $('#set-checkwarn').checked,
    showPunish: $('#set-punish').checked,
    pieceStyle: $('#set-pieces').value,
    boardSkin: $('#set-boardskin').value,
    theme: $('#set-theme').value,
    boardSound: $('#set-sound').checked,
    boardMotion: $('#set-motion').checked,
    oppAnalysis: $('#set-oppana').checked,
    engineMode: $('#set-enginemode').value,
    engineSize: $('#set-enginesize').value,
    useBook: $('#set-usebook').checked,
    autoImport: $('#set-autoimport').checked,
  });
  tokenWarned = false;
  { let cur = 'auto'; try { cur = localStorage.getItem('ct-lang') || 'auto'; } catch {}
    const want = $('#set-lang').value;
    if (want !== cur) { if (want === 'auto') { try { localStorage.removeItem('ct-lang'); } catch {} location.reload(); } else setLang(want); return; } }
  if (engine && pickEngineSize(settings.get().engineSize) !== prevSize) { engine.reset(); cache.clear(); }
  updateAvatar();
  updateEval(null);
  applyBoardStyle();
  applyTheme();
}
// 🌙 화면 테마
const darkMq = window.matchMedia?.('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = settings.get().theme || 'auto';
  const dark = t === 'dark' || (t === 'auto' && darkMq?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d1311' : '#1f3a2e');
}
darkMq?.addEventListener?.('change', applyTheme);
applyTheme();

function applyBoardStyle() {
  const s = settings.get();
  setBoardStyle({ pieces: s.pieceStyle || '3d', board: s.boardSkin || 'wood', sound: s.boardSound !== false, motion: s.boardMotion !== false });
  syncBoardDecor?.();
}

function renderAccount() {
  const s = settings.get();
  $('#account-status').textContent = s.lichessToken ? _t('m.a5950161', s.lichessUser || _t('m.36bbdc1c')) : _t('m.9da59d28');
  $('#btn-login').textContent = s.lichessToken ? _t('m.3879f078') : _t('m.16c3bcc1');
}

function updateAvatar() {
  $('#avatar').textContent = settings.get().voiceGender === 'male' ? '👨‍🏫' : '👩‍🏫';
}

// ── 이벤트 연결 ──
function wire() {
  applyBoardStyle();
  $('#btn-new').onclick = openNewGame;
  $('#btn-hint').onclick = hint;
  $('#btn-undo').onclick = undo;
  $('#btn-radar').onclick = toggleRadar;
  $('#btn-best').onclick = toggleBest;
  $('#btn-ana').onclick = toggleAnalysis;
  $('#ana-close').onclick = toggleAnalysis;
  $('#btn-ana').classList.toggle('on', !!settings.get().showAnalysis);
  $('#nav-first').onclick = () => navTo(0);
  $('#nav-prev').onclick = () => navTo(viewIdx() - 1);
  $('#nav-next').onclick = () => navTo(viewIdx() + 1);
  $('#nav-last').onclick = () => navTo(state.chess.history().length);
  $('#moves').addEventListener('click', (e) => { const j = e.target.closest('[data-ply]')?.dataset.ply; if (!rv.on && j != null) navTo(+j); });
  $('#btn-best').classList.toggle('on', !!settings.get().showBest);
  $('#btn-settings').onclick = openSettings;
  $('#btn-mute').onclick = () => {
    const t = !settings.get().textOnly;
    settings.set({ textOnly: t });
    if (t) voice.stop();
    $('#btn-mute').textContent = t ? '🔇' : '🔊';
  };
  $('#btn-mute').textContent = settings.get().textOnly ? '🔇' : '🔊';
  $('#btn-flip').onclick = () => board.setOrientation(board.orientation === 'w' ? 'b' : 'w');

  $('#form-new').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    let color = fd.get('color');
    if (color === 'r') color = Math.random() < 0.5 ? 'w' : 'b';
    $('#dlg-new').close();
    const opp = fd.get('opp');
    settings.set({ oppChoice: opp });
    if (opp === 'stockfish') {
      const lv = $('#new-locallevel').value;
      const real = fd.get('style') === 'real';
      const tc = $('#new-tc').value;
      settings.set({ localLevelChoice: lv, playStyle: real ? 'real' : 'practice', timeControl: tc });
      const [base, inc] = tc === 'none' ? [0, 0] : tc.split('+').map(Number);
      return startLocalGame(color, lv, { real, clock: real && base ? { base: base * 60, inc } : null });
    }
    const lv = $('#new-ailevel').value;
    settings.set({ aiLevelChoice: lv });
    const alv = lv === 'auto' ? 'auto' : +lv;
    needLogin(_t('m.12934ee6'), { k: 'ai', color, lv: alv }).then((ok) => ok && startAiGame(color, alv));
  };
  document.querySelectorAll('#form-new [name=opp], #form-new [name=style]').forEach((r) => (r.onchange = syncNewDlg));
  $('#btn-new-cancel').onclick = () => $('#dlg-new').close();

  $('#set-rate').oninput = (e) => ($('#rate-val').textContent = parseFloat(e.target.value).toFixed(1) + _t('m.61569786'));
  $('#btn-voice-test').onclick = () => {
    readSettings();
    const was = settings.get().textOnly;
    settings.set({ textOnly: false });
    voice.speak([_t('m.3c03dd55')]);
    settings.set({ textOnly: was });
  };
  $('#btn-hub').onclick = () => { if (token()) openHub('me'); else { openHub('watch'); toast(_t('m.e728b624')); } };
  $('#rv-first').onclick = () => reviewGo(0);
  $('#rv-prev').onclick = () => reviewGo(rv.idx - 1);
  $('#rv-next').onclick = () => reviewGo(rv.idx + 1);
  $('#rv-last').onclick = () => reviewGo(rv.fens.length - 1);
  $('#rv-cont').onclick = continueFromReview;
  $('#rv-exit').onclick = endReview;
  $('#moves').addEventListener('click', (e) => { const j = e.target.closest('[data-rv]')?.dataset.rv; if (rv.on && j) reviewGo(+j); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
    if (state.phase === 'mreview') return;
    if (state.phase === 'lesson') {
      if (e.key === 'ArrowRight') { e.preventDefault(); lessonNext(); }
      if (e.key === 'ArrowLeft' && ls.i > 0) { e.preventDefault(); showStep(ls.i - 1); }
      return;
    }
    if (rv.on) {
      if (e.key === 'ArrowRight') { e.preventDefault(); reviewGo(rv.idx + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); reviewGo(rv.idx - 1); }
      if (e.key === 'Home') reviewGo(0);
      if (e.key === 'End') reviewGo(rv.fens.length - 1);
      return;
    }
    if (e.key === 'ArrowRight') { e.preventDefault(); navTo(viewIdx() + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); navTo(viewIdx() - 1); }
    if (e.key === 'Home') navTo(0);
    if (e.key === 'End') navTo(state.chess.history().length);
  });
  const NEED_LOGIN = { play: _t('m.781a0765'), games: _t('m.0c31c4d7'), me: _t('m.ab6f9da7'), study: _t('m.18d88695') };
  document.querySelectorAll('[data-hub]').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.hub;
    if (k === 'puzzle') return startPuzzles();
    if (NEED_LOGIN[k] && !(await needLogin(NEED_LOGIN[k], { k: 'hub', tab: k }))) return;
    openHub(k);
  }));
  $('#pz-theme').innerHTML = PZ_THEMES.map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('#pz-theme').onchange = () => { settings.set({ pzTheme: $('#pz-theme').value }); nextPuzzle(); };
  $('#pz-diff').onchange = () => { settings.set({ pzDiff: $('#pz-diff').value }); nextPuzzle(); };
  $('#pz-end').onclick = endPuzzles;
  $('#btn-lessons').onclick = openLessons;
  $('#btn-records').onclick = openRecords;
  $('#btn-home').onclick = goHome;
  $('#btn-info').onclick = () => openInfo('help');
  $('#btn-install').onclick = async () => { if (!installEvt) return openInfo('help'); installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('#btn-install').hidden = true; };
  document.querySelectorAll('.tabbar [data-tab]').forEach((b) => (b.onclick = () => ({ home: goHome, play: openNewGame, lessons: openLessons, mistakes: () => startMistakes(), records: openRecords }[b.dataset.tab]())));
  $('#mr-end').onclick = endMistakes;
  $('#mr-skip').onclick = mrNext;
  $('#ls-prev').onclick = () => { if (ls.i > 0) showStep(ls.i - 1); };
  $('#ls-next').onclick = lessonNext;
  $('#ls-replay').onclick = () => showStep(ls.i);
  $('#ls-open').onclick = openLessons;
  $('#ls-end').onclick = endLessons;
  $('#gate-login').onclick = async () => {
    // 예전 토큰(권한이 넓을 수 있음)은 먼저 폐기
    const old = settings.get().lichessToken;
    if (old) { await lichess.logout(old); settings.set({ lichessToken: '', lichessUser: '', lichessScopes: [] }); }
    if (afterLogin) { try { sessionStorage.setItem('ct.afterLogin', JSON.stringify({ a: afterLogin, t: Date.now() })); } catch {} }
    lichess.startLogin();
  };
  $('#gate-token-go').onclick = async () => {
    const t = $('#gate-token').value.trim();
    if (!t) return;
    $('#gate-msg').textContent = _t('m.33c1f78f');
    const info = await lichess.tokenInfo(t);
    if (!info) { $('#gate-msg').textContent = info === null ? _t('m.40cbde9b') : _t('m.0a4ccd7e'); return; }
    settings.set({ lichessToken: t, lichessUser: info.userId || '', lichessScopes: info.scopes });
    location.reload();
  };
  $('#btn-draw').onclick = async () => {
    if (state.mode === 'coach' && !state.ended) return offerLocalDraw();
    if (!isHuman() || !confirm(_t('m.7c0ecb02'))) return;
    const r = await lichess.api(`/api/board/game/${remote.id}/draw/yes`, { method: 'POST' });
    toast(r.ok ? _t('m.f1d7524b') : `⚠️ ${r.error}`);
  };
  $('#btn-resign').onclick = async () => {
    if (state.mode === 'coach' && !state.ended) {
      if (!confirm(_t('m.084d766f'))) return;
      state.localEnd = { result: 'loss', lines: [_t('m.ff822dec')] };
      state.animToken++; setThinking(false); setActions([]);
      return endGame();
    }
    if (!isRemote() || state.ended || remoteOver()) return;
    const early = remote.moves.length < 2;
    const msg = early
      ? _t('m.09c62de0')
      : isAi() ? _t('m.f6cae7c2') : _t('m.1459caf7');
    if (!confirm(msg)) return;
    if (isAi()) state.abandoned = true;
    const r = await lichess.api(`/api/board/game/${remote.id}/${early ? 'abort' : 'resign'}`, { method: 'POST' });
    if (!r.ok) { state.abandoned = false; toast(`⚠️ ${r.error}`); return; }
    // 내 차례가 아니거나 실수 검토 중이어도 확실히 끝내기
    await waitRemote(remoteOver, 5000);
    if (!state.ended) { setThinking(false); setActions([]); endGame(); }
  };
  $('#chat-form').onsubmit = async (e) => {
    e.preventDefault();
    const t = $('#chat-input').value.trim();
    if (!t || !isHuman()) return;
    $('#chat-input').value = '';
    const r = await lichess.api(`/api/board/game/${remote.id}/chat`, { method: 'POST', form: { room: 'player', text: t } });
    if (!r.ok) toast(`⚠️ ${r.error}`);
  };
  $('#btn-login').onclick = async () => {
    const s = settings.get();
    if (s.lichessToken) {
      if (isRemote() && !state.ended) { $('#token-status').textContent = _t('m.9fa29241'); return; }
      await lichess.logout(s.lichessToken);
      settings.set({ lichessToken: '', lichessUser: '' });
      $('#set-token').value = '';
      renderAccount();
      eventStream?.close();
      $('#dlg-settings').close();
      $('#hub-user').textContent = '';
      renderLichessPanel();
      toast(_t('m.111cd3c5'));
      if (state.phase === 'idle') showIdle();
    } else {
      readSettings();
      await lichess.startLogin();
    }
  };
  $('#btn-tb-test').onclick = async (e) => {
    e.target.disabled = true;
    try { await testTakeback($('#tb-test-out')); } finally { e.target.disabled = false; }
  };
  $('#btn-token-check').onclick = async () => {
    const t = $('#set-token').value.trim();
    const st = $('#token-status');
    if (!t) { st.textContent = _t('m.b724026d'); return; }
    st.textContent = _t('m.33c1f78f');
    const r = await lichess.checkToken(t);
    if (r === 'ok') {
      const me = await lichess.account(t);
      settings.set({ lichessToken: t, lichessUser: me?.username || '' });
      renderAccount();
    }
    st.textContent = r === 'ok' ? _t('m.da0333a7') : r === 'invalid' ? _t('m.e996f004') : _t('m.1679581e');
  };
  $('#form-settings').onsubmit = (e) => { e.preventDefault(); readSettings(); $('#dlg-settings').close(); };
  $('#bubble').onclick = () => voice.stop();
}

async function main() {
  const login = await lichess.finishLogin();
  wire();
  if (login?.token) settings.set({ lichessToken: login.token, lichessUser: login.username });
  // 로그인은 선택: 필요한 기능을 쓸 때만 물어봄
  if (settings.get().lichessToken) {
    const info = await lichess.tokenInfo(settings.get().lichessToken);
    if (info === null) { settings.set({ lichessToken: '', lichessUser: '', lichessScopes: [] }); setTimeout(() => toast(_t('m.87e08038')), 800); }
    else if (info) {
      if (!settings.get().lichessUser && info.userId) settings.set({ lichessUser: info.userId });
      settings.set({ lichessScopes: info.scopes });
      const missing = lichess.SCOPES.filter((x) => !info.scopes.includes(x));
      const extra = info.scopes.filter((x) => !lichess.SCOPES.includes(x));
      const relog = [[_t('m.47d09f4f'), () => $('#gate-login').click()]];
      if (missing.length) setTimeout(() => toast(_t('m.8364ad44', missing.length), relog, 9000), 800);
      else if (extra.length) setTimeout(() => toast(_t('m.724f25bf', extra.join(', ')), relog, 9000), 800);
    }
  }
  $('#hub-user').textContent = settings.get().lichessUser || '';
  initHub({
    me: () => settings.get().lichessUser || '',
    can: (scope) => (settings.get().lichessScopes || []).includes(scope),
    onPlayGame: (id) => startHumanGame(id),
    onReview: (data) => startReview(data),
    onPuzzles: () => startPuzzles(),
    getMainPgn: () => { const c = new Chess(); for (const u of localUcis()) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c.history().length ? c.pgn() : ''; },
    getMainFen: () => state.chess.fen(),
    toast,
  });
  if (token()) startEventStream();
  renderLichessPanel();
  updateAvatar();
  updateEval(50);
  updateButtons();
  setThinking(true, _t('m.a62694ad'));
  try {
    if (settings.get().engineMode === 'lichess' && !settings.get().engineMigrated) settings.set({ engineMode: 'localFirst' });
    settings.set({ engineMigrated: true });
    engine = new HybridEngine({ mode: () => settings.get().engineMode, size: () => pickEngineSize(settings.get().engineSize) });
    engine.onSource = setSource;
    await engine.init();
  } catch (e) {
    setThinking(false);
    say([_t('m.36f93451')], { kind: 'warn', label: _t('m.3efa8afd') });
    console.error(e);
    return;
  }
  setThinking(false);
  if (login?.token) toast(_t('m.3d1c07ce', login.username || ''), [], 6000);
  else if (login?.error) toast(login.error, [], 8000);
  if (login?.token && resumeAfterLogin()) return;
  showIdle(coach.GREETING);
  maybeOnboard();
  // 홈 화면 바로가기(앱 아이콘 길게 누르기)
  const go = new URLSearchParams(location.search).get('go');
  if (go && settings.get().onboarded) {
    window.history.replaceState?.(null, '', location.pathname);
    ({ play: openNewGame, lessons: openLessons, review: () => startMistakes() }[go] || (() => {}))();
  }
}

// 📲 앱 설치
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#btn-install').hidden = false; });
window.addEventListener('appinstalled', () => { installEvt = null; $('#btn-install').hidden = true; toast(_t('m.6b91b549')); });

function maybeOnboard() {
  if (settings.get().onboarded) return;
  const used = history.all().length || Object.keys(settings.get().lessonsDone || {}).length || stats.get().games || gameStore.get();
  if (used) { settings.set({ onboarded: true }); return; }
  showOnboarding($('#dlg-onboard'), {
    onDone: ({ skill, voice: v, go }) => {
      settings.set({ onboarded: true, textOnly: !v });
      $('#btn-mute').textContent = v ? '🔊' : '🔇';
      if (skill) settings.set({ localAdapt: { level: skill.level, wins: 0, losses: 0 }, startLesson: skill.lesson });
      drawHome();
      if (go === 'lesson' && skill) startLesson(skill.lesson);
      if (go === 'play') openNewGame();
      if (go === 'placement') startPlacement();
    },
  });
}

main();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // 새 버전이 배포되면 새 서비스워커가 자리를 잡는 순간 한 번 새로고침해서 예전 파일과 섞이지 않게 함
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
}

// 테스트/디버그용
window.__ct = { pzFinish: (w) => pz.cur && finishPuzzle(w), pzNext: () => nextPuzzle(), pzCur: () => pz.cur, startPlacement, startCoords, coordClick, co, openOpenings, startExam, rv, openReport, goHome, drawHome, startGame, resumeAfterLogin, mr, startMistakes, mrMove, openRecords, history, mistakeBank, eng: () => engine, pzd: () => pz.drill && { tried: pz.drill.tried, n: pz.drill.n }, ls, startLesson, showStep, lessonMove, state, board, analyse, lichess, startHumanGame, remote, startReview, rv, showBest, Chess };

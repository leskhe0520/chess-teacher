import { Chess } from './lib/chess.js?v=20261204185143';
import { Board } from './board.js?v=20261204185143';
import { HybridEngine } from './engine.js?v=20261204185143';
import * as lichess from './lichess.js?v=20261204185143';
import { initHub, openHub, loadChallenges, renderAnalysis } from './hub.js?v=20261204185143';
import { analyzeUserMove, analyzeOpponentMove, uciToMove, moveFeatures, winPct, hangingPieces, threatAfter } from './facts.js?v=20261204185143';
import * as coach from './coach.js?v=20261204185143';
import { pickOpponentMove, LEVELS } from './opponent.js?v=20261204185143';
import { Voice } from './speech.js?v=20261204185143';
import { settings, gameStore, stats } from './store.js?v=20261204185143';
import { colorKo, moveNoun as moveNounKo } from './korean.js?v=20261204185143';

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
    if (!tokenWarned) { tokenWarned = true; say(['리체스 토큰이 맞지 않아서 오프닝 탐색기를 쓰지 못했어요. 설정에서 토큰을 확인해 주세요.'], { kind: 'warn', label: '알림', interrupt: false }); }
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
  cloud: '☁️ 리체스 클라우드 분석',
  tablebase: '🎯 리체스 엔드게임 정답표',
  explorer: '📖 리체스 오프닝 탐색기',
  local: '💻 내 컴퓨터 엔진',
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
  const who = isAi() ? `리체스 AI 레벨 ${state.aiLevel}` : isHuman() ? `${opp?.title ? opp.title + ' ' : ''}${opp?.name || '상대'} (${opp?.rating || '?'}) · ${remote.full?.speed ? remote.full.speed : ''}` : `${LEVELS[state.level].name} (레벨 ${state.level})`;
  $('#level-label').textContent = `상대: ${who} · 나: ${colorKo(state.userColor)}`;
}

// ── 끝난 게임을 리체스로 가져오기 ──
async function importToLichess() {
  const s = settings.get();
  if (!s.lichessToken || !s.autoImport) return null;
  const c = new Chess();
  for (const u of localUcis()) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const me = s.lichessUser || '나';
  const teacher = `체스 선생님 Lv${state.level}`;
  const d = new Date();
  let result = '1/2-1/2';
  if (state.chess.isCheckmate()) result = state.chess.turn() === 'w' ? '0-1' : '1-0';
  c.setHeader('Event', '체스 선생님 연습 대국');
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
    mineEl.textContent = `나 ${fmtClock(t[me])}`;
    oppEl.textContent = `상대 ${fmtClock(t[op])}`;
    mineEl.classList.toggle('run', running && turn === me);
    oppEl.classList.toggle('run', running && turn === op);
    mineEl.classList.toggle('low', t[me] < 20000);
  };
  render();
  clockTimer = setInterval(render, 200);
}
// 상대의 무승부·무르기 제안, 접속 끊김 표시
function humanUpdate() {
  if (!isHuman() || state.ended) return;
  const st = remote.state || {};
  const op = state.userColor === 'w' ? 'b' : 'w';
  const box = $('#human-offers');
  const parts = [];
  if (st[`${op}draw`]) parts.push(['상대가 무승부를 제안했어요.', [['수락', () => lichess.api(`/api/board/game/${remote.id}/draw/yes`, { method: 'POST' })], ['거절', () => lichess.api(`/api/board/game/${remote.id}/draw/no`, { method: 'POST' })]]]);
  if (st[`${op}takeback`]) parts.push(['상대가 무르기를 요청했어요.', [['수락', () => lichess.api(`/api/board/game/${remote.id}/takeback/yes`, { method: 'POST' })], ['거절', () => lichess.api(`/api/board/game/${remote.id}/takeback/no`, { method: 'POST' })]]]);
  if (remote.gone?.gone) parts.push([remote.gone.claimWinInSeconds > 0 ? `상대 접속이 끊겼어요. ${remote.gone.claimWinInSeconds}초 뒤 승리를 요청할 수 있어요.` : '상대 접속이 끊겼어요.', remote.gone.claimWinInSeconds === 0 ? [['승리 요청', () => lichess.api(`/api/board/game/${remote.id}/claim-victory`, { method: 'POST' })], ['무승부 요청', () => lichess.api(`/api/board/game/${remote.id}/claim-draw`, { method: 'POST' })]] : []]);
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
    say(['무르기가 받아들여졌어요.'], { kind: 'info', speak: false });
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
  if (isHuman() && !state.ended && !remoteOver()) { toast('이미 다른 대국을 두고 있어요.'); return; }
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
  setThinking(true, '리체스 대국에 연결하는 중…');
  connectRemote(gameId, () => {
    setThinking(false);
    const f = remote.full;
    const myId = (settings.get().lichessUser || '').toLowerCase();
    state.userColor = f.black?.id === myId ? 'b' : 'w';
    if (f.variant?.key && f.variant.key !== 'standard') {
      say(['이 앱은 일반 체스만 둘 수 있어요. 이 게임은 리체스 사이트에서 둬 주세요.'], { kind: 'warn', label: '알림' });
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
    say([`리체스 대국이 시작됐어요! 상대는 ${(state.userColor === 'w' ? f.black : f.white)?.name || '상대'}님이에요.`, '공정한 대국을 위해 선생님은 조용히 지켜볼게요. 게임이 끝나면 함께 복기해요.'], { kind: 'info', label: '실전 대국' });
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
      if (!g.compat?.board) { toast(`리체스 게임이 시작됐어요. 이 게임은 리체스 사이트에서 둬야 해요.`, [['열기', () => window.open(lichess.gameUrl(g.gameId || g.id), '_blank')]]); return; }
      toast(`⚔️ ${g.opponent?.username || '상대'}님과의 대국이 시작됐어요!`, [['여기서 두기', () => { $('#dlg-hub').open && $('#dlg-hub').close(); startHumanGame(g.gameId || g.id); }], ['리체스에서', () => window.open(lichess.gameUrl(g.gameId || g.id), '_blank')]], 0);
      if (!isRemote() || state.ended) { $('#dlg-hub').open && $('#dlg-hub').close(); startHumanGame(g.gameId || g.id); }
    } else if (ev.type === 'challenge') {
      const c = ev.challenge;
      const me = (settings.get().lichessUser || '').toLowerCase();
      if (!c || c.challenger?.id === me) return;
      toast(`📩 ${c.challenger?.name} (${c.challenger?.rating || '?'})님의 도전 · ${c.timeControl?.show || '무제한'} · ${c.rated ? '레이팅' : '친선'}`, [
        ['수락', async () => { const r = await lichess.api(`/api/challenge/${c.id}/accept`, { method: 'POST' }); if (!r.ok) toast(`⚠️ ${r.error}`); }],
        ['거절', () => lichess.api(`/api/challenge/${c.id}/decline`, { method: 'POST', form: { reason: 'generic' } })],
      ], 0);
      loadChallenges();
    } else if (ev.type === 'challengeDeclined') {
      toast(`${ev.challenge?.destUser?.name || '상대'}님이 도전을 거절했어요.`);
      loadChallenges();
    }
  }, { onEnd: () => setTimeout(() => { if (settings.get().lichessToken) startEventStream(); }, 5000) });
}

// ═════════════ 메인 보드 복기 (선생님 해설) ═════════════
const rv = { on: false, fens: [], moves: [], idx: 0, userColor: 'w', title: '', tags: {}, token: 0 };
const START_POS = new Chess().fen();

function startReview({ fens, moves, userColor = 'w', title = '' }) {
  if (isRemote() && !state.ended && !remoteOver()) {
    toast(isHuman() ? '사람과 대국 중에는 복기할 수 없어요. 대국이 끝난 뒤에 해 주세요.' : '리체스 AI 대국 중이에요. 대국을 끝낸 뒤에 복기해 주세요.');
    return false;
  }
  const real = moves.filter((m) => m && m.from && m.to && m.san);
  if (!real.length) { toast('복기할 수순이 없어요.'); return false; }
  state.animToken++;
  voice.stop();
  Object.assign(rv, { on: true, fens: fens.slice(0, real.length + 1), moves: real, idx: 0, userColor, title, tags: {} });
  state.phase = 'reviewing';
  setActions([]);
  board.clearAnnotations();
  board.setOrientation(userColor);
  $('#level-label').textContent = `📖 복기 중 · ${title || ''}`;
  updateButtons();
  say([`복기를 시작할게요. ▶ 버튼이나 키보드 → 키로 한 수씩 넘기면 제가 수마다 설명해 드려요.`, `당신은 ${colorKo(userColor)}이에요.`], { kind: 'info', label: '복기' });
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
  setThinking(true, '선생님이 이 수를 살펴보는 중…');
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
    const head = `${no}${mover === 'w' ? '.' : '...'} ${m.san} — ${mine ? '내 수' : '상대 수'}`;
    const lines = mine ? out.lines : [`(상대가 둔 수예요) ${out.lines[0] || ''}`, ...out.lines.slice(1)];
    say([head, ...lines], { kind: f.cls, label: coach.CLS_LABEL[f.cls] || '' });
    board.setArrows(out.arrows);
    board.setMarks(out.marks || []);
    const w = after.terminal ? after.terminal[rv.userColor] : winPct(after.lines?.[0], rv.userColor);
    updateEval(w);
  } catch {
    if (token === rv.token) say([`${m.san}: 분석을 불러오지 못했어요.`], { kind: 'warn', speak: false });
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
  if (saved && saved.moves && saved.moves.length && !saved.over && saved.mode === 'lichessAi') restoreGame(saved);
  else showIdle();
}

// 복기하던 국면에서 선생님과 이어 두기
function continueFromReview() {
  if (!rv.on) return;
  const c = new Chess(rv.fens[rv.idx]);
  if (c.isGameOver()) { toast('이미 끝난 국면이에요.'); return; }
  rv.on = false;
  rv.token++;
  if (isRemote()) { closeRemote(); remote.id = null; }
  state.animToken++;
  startAiGame(rv.userColor, 'auto', { fen: c.fen(), intro: ['좋아요, 이 장면부터 리체스 AI와 이어서 둬 볼게요. 아까와 다른 수를 시도해 보세요!'] });
}

function reviewCurrentGame() {
  const c = newGameChess();
  const fens = [c.fen()];
  const moves = [];
  for (const u of localUcis()) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); moves.push(m); fens.push(c.fen()); }
  startReview({ fens, moves, userColor: state.userColor, title: '방금 둔 게임' });
}

// ═════════════ 🧩 메인 보드 퍼즐 ═════════════
// 들어오면 바로 한 문제, 맞히면 2초 뒤 다음 문제. 주제별 퍼즐 결과는 리체스 퍼즐 레이팅에 반영.
const PZ_THEMES = [
  ['mix', '골고루'], ['mateIn1', '1수 메이트'], ['mateIn2', '2수 메이트'], ['mateIn3', '3수 메이트'], ['fork', '포크'], ['pin', '핀'],
  ['skewer', '스큐어'], ['hangingPiece', '공짜 기물'], ['discoveredAttack', '디스커버드 어택'], ['backRankMate', '백랭크 메이트'],
  ['sacrifice', '희생'], ['trappedPiece', '갇힌 기물'], ['opening', '오프닝'], ['middlegame', '미들게임'], ['endgame', '엔드게임'],
  ['short', '짧은 퍼즐'], ['long', '긴 퍼즐'], ['defensiveMove', '수비 수'], ['quietMove', '조용한 수'],
];
const PZ_THEME_KO = Object.fromEntries([...PZ_THEMES, ['crushing', '압도'], ['advantage', '우세 만들기'], ['equality', '동점 만들기'], ['deflection', '굴절'], ['attraction', '유인'], ['promotion', '승진'], ['doubleCheck', '더블 체크'], ['kingsideAttack', '킹사이드 공격'], ['exposedKing', '드러난 킹'], ['smotheredMate', '스머더드 메이트'], ['intermezzo', '중간 수'], ['zugzwang', '추크추방'], ['queenEndgame', '퀸 엔드게임'], ['rookEndgame', '룩 엔드게임'], ['pawnEndgame', '폰 엔드게임'], ['mate', '메이트'], ['oneMove', '한 수'], ['veryLong', '아주 긴 퍼즐'], ['discoveredCheck', '디스커버드 체크'], ['attackingF2F7', 'f2/f7 공격'], ['xRayAttack', 'X-레이'], ['clearance', '길 비키기'], ['interference', '차단'], ['capturingDefender', '수비수 잡기']]);
const pz = { cur: null, queue: [], key: '', token: 0, tried: 0, solved: 0, streak: 0, timer: null };

function startPuzzles() {
  if (isHuman() && !state.ended && !remoteOver()) { toast('사람과 대국 중에는 퍼즐을 풀 수 없어요.'); return; }
  if (['opp', 'thinking', 'review'].includes(state.phase)) { toast('지금 대국에서 수를 마무리한 뒤에 퍼즐을 열어 주세요.'); return; }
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
  $('#pz-diff').value = settings.get().pzDiff || 'normal';
  updateButtons();
  nextPuzzle();
}

async function nextPuzzle() {
  if (state.phase !== 'puzzle') return;
  clearTimeout(pz.timer);
  const tok = ++pz.token;
  const angle = $('#pz-theme').value || 'mix';
  const diff = $('#pz-diff').value || 'normal';
  const key = `${angle}|${diff}`;
  if (key !== pz.key) { pz.queue = []; pz.key = key; }
  if (!pz.queue.length) {
    setThinking(true, '퍼즐을 가져오는 중…');
    const r = await lichess.api(`/api/puzzle/batch/${angle}`, { query: { nb: 10, difficulty: diff } });
    setThinking(false);
    if (tok !== pz.token || state.phase !== 'puzzle') return;
    pz.queue = r.ok ? (r.data?.puzzles || []) : [];
    if (!pz.queue.length) { say([`퍼즐을 가져오지 못했어요. ${r.error || ''}`, '잠시 뒤 다시 눌러 주세요.'], { kind: 'warn', label: '퍼즐' }); return; }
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
  $('#level-label').textContent = `🧩 퍼즐 #${p.id} · 레이팅 ${p.rating}`;
  say([
    `${colorKo(color)} 차례예요. 가장 좋은 수를 찾아보세요!`,
    ...(last?.san ? [`상대가 방금 ${last.san}을(를) 뒀어요.`] : []),
    `퍼즐 레이팅 ${p.rating}${themes ? ` · ${themes}` : ''}`,
    pzScore(),
  ], { kind: 'info', label: '🧩 퍼즐' });
  setActions([['💡 정답 보기', revealPuzzle], ['▶ 다른 퍼즐', nextPuzzle]]);
}
const pzScore = () => `이번에 ${pz.tried}문제 중 ${pz.solved}개 정답 · 연속 ${pz.streak}개`;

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
    say([`❌ ${m.san}은(는) 아니에요. 다시 생각해 보세요.`, p.wrong >= 2 ? '막히면 💡 정답 보기를 눌러도 돼요. 첫 수만 화살표로 알려 드려요.' : '상대가 어떤 수로 받아칠지 먼저 생각해 봐요.'], { kind: 'mistake', label: '퍼즐' });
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
  const why = ft.mate ? '체크메이트!' : ft.fork.length >= 2 ? '포크예요! 두 기물을 동시에 노려요.' : ft.check ? '체크로 상대를 몰아붙였어요.' : ft.capture ? `${mv.san}로 기물을 잡았어요.` : '좋은 수예요.';
  if (p.step >= p.solution.length || mateAlt) return finishPuzzle(!p.failed);
  say([`✅ ${why}`, '계속해요! 상대가 응수해요…'], { kind: 'best', label: '퍼즐', speak: false });
  await sleep(500);
  const reply = lichess.normalizePv(state.chess.fen(), [p.solution[p.step]])[0];
  const rm = state.chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
  await board.setPosition(state.chess.fen(), rm, 260);
  syncBoardDecor();
  renderMoves(true);
  p.step++;
  if (p.step >= p.solution.length) return finishPuzzle(!p.failed);
  say([`상대가 ${rm.san}(으)로 받았어요. 다음 수를 찾아보세요!`], { kind: 'info', label: '퍼즐' });
}

async function revealPuzzle() {
  const p = pz.cur;
  if (!p || p.done) return;
  p.failed = true;
  p.revealed++;
  const u = lichess.normalizePv(state.chess.fen(), [p.solution[p.step]])[0];
  if (p.revealed === 1 && u) {
    board.setArrows([[u.slice(0, 2), u.slice(2, 4), 'green', 22]]);
    say(['초록 화살표가 정답이에요. 직접 둬 보세요!', '한 번 더 누르면 정답 수순을 끝까지 보여 드려요.'], { kind: 'hint', label: '정답' });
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
  let rating = '';
  if (p.angle) {
    const r = await lichess.api(`/api/puzzle/batch/${p.angle}`, { method: 'POST', json: { solutions: [{ id: p.id, win, rated: true }] } });
    const rd = r.data?.rounds?.[0];
    if (r.ok && rd?.ratingDiff != null) rating = `퍼즐 레이팅 ${rd.ratingDiff >= 0 ? '+' : ''}${rd.ratingDiff}${r.data?.glicko ? ` → ${Math.round(r.data.glicko.rating)}` : ''}`;
  }
  if (state.phase !== 'puzzle' || pz.cur !== p) return;
  setActions([['▶ 다음 퍼즐', nextPuzzle, 'primary'], ['↗ 리체스에서 보기', () => window.open(`https://lichess.org/training/${p.id}`, '_blank')]]);
  if (win) {
    say(['🎉 정답이에요!', ...(rating ? [rating] : []), pzScore(), '2초 뒤 다음 퍼즐이 나와요.'], { kind: 'win', label: '퍼즐' });
    const id = p.id;
    pz.timer = setTimeout(() => { if (state.phase === 'puzzle' && pz.cur?.id === id) nextPuzzle(); }, 2000);
  } else {
    say(['이번엔 놓쳤어요. 정답 수순을 보드와 기보에서 확인해 보세요.', ...(rating ? [rating] : []), pzScore(), '준비되면 ▶ 다음 퍼즐을 눌러요.'], { kind: 'info', label: '퍼즐' });
  }
}

function endPuzzles() {
  clearTimeout(pz.timer);
  pz.token++;
  pz.cur = null;
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && saved.mode === 'lichessAi') restoreGame(saved);
  else showIdle(['퍼즐 연습을 마쳤어요. 수고했어요!']);
}

// ═════════════ 대국 전 대기 화면 ═════════════
function showIdle(intro = []) {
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
  const a = autoLevel();
  $('#level-label').textContent = `리체스 AI 추천 레벨 ${a.level}`;
  say([...intro, `준비되면 리체스 AI와 대국을 시작해요. 지금 추천 레벨은 ${a.level}이에요. (${a.why})`], { kind: 'info' });
  setActions([['♞ 리체스 AI와 대국 시작', openNewGame, 'primary'], ['🧩 퍼즐 풀기', startPuzzles]]);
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
    return { level: ad.level, why: ad.wins || ad.losses ? `최근 결과 반영 · 연승 ${ad.wins || 0} / 연패 ${ad.losses || 0}` : '최근 결과 반영' };
  }
  const p = myPerfs || {};
  const cands = ['rapid', 'classical', 'blitz', 'correspondence'].map((k) => p[k]).filter((x) => x && x.games >= 5 && x.rating);
  if (cands.length) {
    const r = Math.max(...cands.map((x) => x.rating));
    return { level: ratingToLevel(r), why: `리체스 레이팅 ${r} 기준` };
  }
  return { level: 1, why: '리체스 기록이 적어서 가장 쉬운 레벨부터' };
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
  if (ad.wins >= 2 && ad.level < 8) { ad.level++; ad.wins = 0; msg = `2연승이에요! 다음 판부터 레벨 ${ad.level}로 올릴게요.`; }
  if (ad.losses >= 2 && ad.level > 1) { ad.level--; ad.losses = 0; msg = `조금 어려웠나 봐요. 다음 판은 레벨 ${ad.level}로 낮춰서 감을 잡아 봐요.`; }
  settings.set({ aiAdapt: ad });
  return msg;
}

// ═════════════ 메인 화면 리체스 패널 ═════════════
async function renderLichessPanel() {
  $('#lp-user').textContent = settings.get().lichessUser || '';
  const r = await lichess.api('/api/account');
  if (r.ok && r.data) {
    const p = r.data.perfs || {};
    myPerfs = p;
    if (state.phase === 'idle') $('#level-label').textContent = `리체스 AI 추천 레벨 ${autoLevel().level}`;
    const pick = [['blitz', '블리츠'], ['rapid', '래피드'], ['puzzle', '퍼즐']].filter(([k]) => p[k]?.rating);
    $('#lp-ratings').textContent = pick.map(([k, n]) => `${n} ${p[k].rating}${p[k].prov ? '?' : ''}`).join(' · ');
  }
  // 오늘의 퍼즐 바로 풀기
  const d = await lichess.api('/api/puzzle/daily');
  if (d.ok && d.data?.puzzle) {
    const box = $('#lp-daily');
    box.innerHTML = `<button class="btn small" id="lp-daily-btn">📅 오늘의 퍼즐 풀기 (레이팅 ${d.data.puzzle.rating})</button>`;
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

// ═════════════ 로그인 필수 화면 ═════════════
function showGate(msg = '', allowContinue = false) {
  const g = $('#gate');
  g.hidden = false;
  $('#gate-msg').textContent = msg;
  $('#gate-continue').hidden = !allowContinue;
  return new Promise((resolve) => { $('#gate-continue').onclick = () => { g.hidden = true; resolve(); }; gateResolve = resolve; });
}
let gateResolve = null;

// ── 보드 ──
const board = new Board($('#board'), {
  canSelect: (sq) => (state.phase === 'user' || (state.phase === 'puzzle' && pz.cur && !pz.cur.done && state.chess.turn() === pz.cur.color)) && state.view == null && state.chess.get(sq)?.color === state.userColor,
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

function setThinking(on, text = '선생님이 보고 있어요…') {
  $('#thinking').hidden = !on;
  $('#thinking-text').textContent = text;
  updateButtons();
}

function updateButtons() {
  const p = state.phase;
  const puzzling = p === 'puzzle';
  $('#puzzle-ctrl').hidden = !puzzling;
  if (puzzling) {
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
  const h = isHuman() && p !== 'over';
  $('#btn-hint').hidden = h;
  $('#btn-radar').hidden = h;
  $('#btn-best').hidden = h;
  $('#human-ctrl').hidden = !isRemote() || state.ended || p === 'over' || p === 'idle';
  $('#btn-draw').hidden = !isHuman();
  $('#btn-resign').textContent = isAi() && remote.moves.length < 2 ? '✋ 대국 취소' : '🏳 그만두기(기권)';
  $('#chat').hidden = !isHuman();
  $('#clocks').hidden = !isHuman();
  if (h && state.radar) { state.radar = false; $('#btn-radar').classList.remove('on'); }
}

function updateEval(userWin) {
  const show = settings.get().showEvalBar && !(isHuman() && state.phase !== 'over') && state.phase !== 'puzzle';
  $('#evalbar').hidden = !show;
  if (userWin == null) return;
  $('#eval-fill').style.height = Math.max(2, Math.min(98, userWin)) + '%';
  $('#eval-label').textContent = `내 승률 ${Math.round(userWin)}%`;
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
  gameStore.set({ userColor: state.userColor, level: state.level, moves: h, tags: state.tags, startFen: state.startFen, mode: state.mode, aiLevel: state.aiLevel, lichessGameId: state.mode === 'lichessAi' ? remote.id : null, ...extra });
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
  if (isHuman()) {
    // 사람과의 대국: 분석·코칭 없이 바로 리체스로 보냄
    const mv = state.chess.move({ from, to, promotion });
    await board.setPosition(state.chess.fen(), dragged ? null : mv);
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
      say(['리체스에 수를 보내지 못했어요. 다시 둬 주세요.'], { kind: 'warn', label: '연결' });
      return;
    }
    if (state.chess.isGameOver()) return endGame();
    return opponentTurn();
  }
  const beforeP = analyse(fenBefore, 1);
  const mv = state.chess.move({ from, to, promotion });
  const plyIndex = state.chess.history().length - 1;
  await board.setPosition(state.chess.fen(), dragged ? null : mv);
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
    state.phase = 'review';
    updateButtons();
    if (settings.get().showPunish && f.punishLine.length) {
      await sleep(900);
      await playPunish(f.punishLine);
    }
    if (state.phase !== 'review') return;
    say(coach.retryPrompt(f), { kind: 'info', interrupt: false });
    setActions([
      ['↩ 다시 두기', retry, 'primary'],
      ['💡 정답 보기', showAnswer],
      ['그대로 진행 ▶', proceed],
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
  say(['좋아요, 다시 생각해 봐요.', '어떤 기물이 공격받고 있는지, 상대가 무엇을 노리는지 먼저 살펴보세요. 막히면 힌트 버튼을 눌러도 돼요.'], { kind: 'info' });
  refreshEval();
}

function showAnswer() {
  const f = state.lastFacts;
  if (!f?.missed) return;
  board.setArrows([[f.missed.move.from, f.missed.move.to, 'green'], ...(f.oppBest ? [[f.oppBest.from, f.oppBest.to, 'red']] : [])]);
  say([coach.answerText(f), '초록 화살표가 더 좋은 수예요. 다시 두기를 눌러서 직접 둬 보세요.'], { kind: 'hint', label: '정답' });
  setActions([
    ['↩ 다시 두기', retry, 'primary'],
    ['그대로 진행 ▶', proceed],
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
  setThinking(true, '상대가 생각 중…');
  const fenBefore = state.chess.fen();
  let uci = null;
  if (isRemote()) {
    setThinking(true, isAi() ? '리체스 AI가 생각 중…' : '상대가 생각 중…');
    if (!(await pushUserMove())) {
      setThinking(false);
      if (remoteOver()) return endGame();
      state.phase = 'review';
      updateButtons();
      say(['리체스에 수를 보내지 못했어요. 인터넷 연결을 확인하고 다시 보내 주세요.'], { kind: 'warn', label: '연결' });
      setActions([['다시 보내기 ▶', proceed, 'primary']]);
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
    const analysis = await analyse(fenBefore, LEVELS[state.level].multipv);
    uci = pickOpponentMove(analysis, state.chess.turn(), state.level);
  }
  await sleep(250);
  setThinking(false);
  const mv = state.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const plyIndex = state.chess.history().length - 1;
  await board.setPosition(state.chess.fen(), mv, 320);
  syncBoardDecor();
  renderMoves();
  saveGame();

  if (state.chess.isGameOver()) return endGame();

  if (isHuman()) {
    board.setArrows([]);
    refreshMarks();
    state.phase = 'user';
    updateButtons();
    return;
  }
  const o = analyzeOpponentMove({ fenBefore, move: mv, plyIndex });
  const oc = coach.commentOpponentMove(o, { checkWarn: settings.get().checkWarn });
  if (oc.lines.length) say(oc.lines, { kind: oc.warn ? 'warn' : 'info', label: oc.warn ? '주의' : '', interrupt: false });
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
  resign: (win) => (win ? ['상대가 기권했어요. 이겼어요!'] : ['기권으로 게임이 끝났어요.']),
  outoftime: (win) => (win ? ['상대 시간이 다 됐어요. 이겼어요!'] : ['시간이 다 돼서 졌어요.']),
  timeout: (win) => (win ? ['상대가 나가서 이겼어요.'] : ['연결이 끊겨 게임이 끝났어요.']),
  aborted: () => ['게임이 취소됐어요.'],
  draw: () => ['무승부로 끝났어요.'],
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
  say([`상대 수 ${mv.san}`, ...lines, ...warn], { kind: bad ? 'hint' : warn.length ? 'warn' : 'info', label: `상대 수 · ${coach.CLS_LABEL[f.cls] || ''}`, interrupt: false });
  if (f.threat && !f.features.mate) {
    const t = f.threat.move;
    board.setArrows([...board.arrows.filter((a) => a[2] !== 'red'), [t.from, t.to, 'red', 12]]);
  }
}

async function endGame() {
  if (state.ended) return;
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
    else if (isRemote() && remote.winner) { result = remote.winner[0] === state.userColor ? 'win' : 'loss'; lines = (REMOTE_END[remote.status] || (() => ['게임이 끝났어요.']))(result === 'win'); }
  } else {
    // 리체스 쪽 사유(기권·시간 등)로 끝남
    result = remote.winner ? (remote.winner[0] === state.userColor ? 'win' : 'loss') : 'draw';
    lines = (REMOTE_END[remote.status] || (() => ['게임이 끝났어요.']))(result === 'win');
  }
  if (remote.status !== 'aborted' || !isRemote()) {
    stats.bump('games');
    stats.bump(result === 'win' ? 'wins' : result === 'loss' ? 'losses' : 'draws');
  }
  if (isAi() && remote.status !== 'aborted' && !state.abandoned) { const m = adaptAfterGame(result); if (m) lines.push(m); }
  say(lines, { kind: result === 'win' ? 'win' : 'info', label: '게임 종료', interrupt: false });
  if (result === 'win') updateEval(100);
  if (result === 'loss') updateEval(0);
  const actions = [['새 게임', openNewGame, 'primary'], ['🎓 선생님과 복기', () => reviewCurrentGame()]];
  if (isRemote() && remote.id) {
    const id = remote.id;
    clearInterval(clockTimer);
    actions.push(['🔬 복기하기', () => openHub('game', id)]);
    actions.push(['리체스에서 보기 ↗', () => window.open(lichess.gameUrl(id), '_blank')]);
    saveGame({ over: true });
    closeRemote();
    updateButtons();
  } else {
    saveGame({ over: true });
    const imp = await importToLichess().catch(() => null);
    if (imp) {
      saveGame({ over: true, importedId: imp.id });
      actions.push(['🔬 복기하기', () => openHub('game', imp.id)]);
      actions.push(['리체스에서 보기 ↗', () => window.open(imp.url, '_blank')]);
      say(['이 게임을 리체스에 올려 두었어요. 리체스에서 컴퓨터 분석도 받아 볼 수 있어요.'], { kind: 'info', interrupt: false, speak: false });
    } else if (settings.get().lichessToken && settings.get().autoImport) {
      say(['리체스에 게임을 올리지 못했어요. 나중에 다시 시도해 주세요.'], { kind: 'warn', interrupt: false, speak: false });
    }
  }
  if (state.phase === 'over') setActions(actions);
}

// ── 힌트 ──
async function hint() {
  if (state.phase !== 'user' || isHuman()) return;
  const fen = state.chess.fen();
  setThinking(true, '힌트를 찾는 중…');
  const a = await analyse(fen, 1);
  setThinking(false);
  if (state.chess.fen() !== fen) return;
  const bm = uciToMove(fen, a.lines[0]?.pv[0]);
  state.hintStage = Math.min(2, state.hintStage + 1);
  const h = coach.hintText(bm, bm ? moveFeatures(fen, bm, state.chess.history().length) : null, state.hintStage);
  stats.bump('hintUses');
  board.setArrows(h.arrows);
  refreshMarks(h.marks);
  say(h.lines, { kind: 'hint', label: state.hintStage === 1 ? '힌트 1' : '힌트 2' });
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
  $('#view-note').textContent = `${i === 0 ? '처음 국면' : `${Math.floor((i - 1) / 2) + 1}${i % 2 ? '.' : '...'} ${moves[i - 1].san} 뒤`}을 보는 중 · ⏭ 또는 → 키로 현재로`;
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
  body.innerHTML = '<p class="muted small">분석 중…</p>';
  anaTimer = setTimeout(() => {
    const fen = analysisFen();
    renderAnalysis(body, fen, {
      compact: true,
      stillValid: () => tok === anaToken && analysisFen() === fen,
      onMastersGame: (pgn) => toast('마스터 대국은 리체스 센터 → 🔬 분석에서 볼 수 있어요.'),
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
  if (!settings.get().showBest || isHuman() || state.phase !== 'user' || state.view != null) return;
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
const BEST_RANK = ['최선', '2순위', '3순위'];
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
    return `<div class="bx-row ${color}" data-bx="${k}">
      <div class="bx-head">${BEST_DOT[color]} <b>${BEST_RANK[i]}: ${esc(f.move.san)}</b> <span class="muted small">${esc(moveNounKo(f.move))} · 승률 ${Math.round(f.winAfter)}%</span></div>
      <ul>${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="muted small">예상 수순: ${esc(sanLine(l.pv))}</div></div>`;
  }).join('');
  box.innerHTML = `<div class="bx-title"><b>🎯 추천 수 해설</b><button class="btn small" id="bx-say">🔊 듣기</button></div>${rows}`;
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
    say(['추천 수를 화살표로 보여드릴게요.', '초록(가장 굵게)이 최선, 파랑이 두 번째, 주황(가장 얇게)이 세 번째로 좋은 수예요. 먼저 스스로 생각해 보고 확인하는 습관이 좋아요!'], { kind: 'info', label: '추천 수' });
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
    const lines = ['빨간 표시는 내가 위험한 기물, 초록 표시는 상대의 약한 기물이에요.'];
    if (n % 10 === 0) lines.push('레이더를 켜기 전에 먼저 스스로 찾아보는 연습도 해 봐요. 그게 진짜 실력이 돼요.');
    say(lines, { kind: 'info', label: '위협 레이더' });
  }
}

// 무르기 대체: 내 마지막 수 직전 장면부터 리체스 AI 새 대국을 만든다 (기존 대국은 기권 처리)
// 🧪 리체스 AI 무르기 자동 시험: 레벨 1 AI 대국을 만들어 한 수 두고 무르기를 요청해 본 뒤 대국을 취소한다
async function testTakeback(out) {
  const t = token();
  const log = (m) => { out.textContent = m; };
  if (isRemote() && !state.ended && !remoteOver()) { log('진행 중인 리체스 대국이 있어요. 끝낸 뒤에 시험해 주세요.'); return; }
  log('① 시험용 AI 대국을 만드는 중…');
  const g = await lichess.challengeAi(t, { level: 1, color: 'w' });
  if (g.error) { log(`대국을 만들지 못했어요 (${g.status || g.error}).`); return; }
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
    if (!(await waitFor(() => full, 8000))) { log('대국 연결에 실패했어요.'); return; }
    log('② e4를 두고 AI의 응수를 기다리는 중…');
    await lichess.boardMove(t, g.id, 'e2e4');
    if (!(await waitFor(() => moves.length >= 2, 15000))) { log('AI가 응수하지 않았어요.'); return; }
    log('③ 무르기를 요청하는 중…');
    const r = await lichess.boardTakeback(t, g.id);
    ok = r.ok && (await waitFor(() => moves.length < 2, 8000));
    settings.set({ takebackWorks: ok });
    log(ok
      ? '✅ 리체스 AI가 무르기를 받아줬어요! 대국 중 ↩ 무르기가 바로 돼요.'
      : `❌ 리체스 AI가 무르기를 받아주지 않았어요 (응답 ${r.status}). 앞으로 ↩ 무르기는 그 장면부터 새 AI 대국을 만들어 이어가는 방식으로 바로 처리할게요.`);
  } finally {
    st.close();
    // 시험 대국 정리: 2수 미만이면 취소(기록 안 남음), 아니면 기권
    const a = await lichess.boardAbort(t, g.id);
    if (!a.ok) await lichess.boardResign(t, g.id);
    out.textContent += a.ok ? ' (시험 대국은 취소해서 기록에 남지 않아요)' : ' (시험 대국은 기권 처리했어요)';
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
  await startAiGame(state.userColor, state.aiLevel, { fen: target, intro: ['한 수 물렀어요. (리체스에서는 이 장면부터 새 대국으로 이어져요)'] });
}

async function undo() {
  if (state.phase === 'review') return retry();
  if (isRemote()) {
    if (state.phase !== 'user' && !(isHuman() && state.phase === 'opp')) return;
    voice.stop();
    if (isAi() && settings.get().takebackWorks === false && state.phase === 'user') return undoByNewGame();
    setThinking(true, isAi() ? '리체스 AI에게 무르기를 부탁하는 중…' : '상대에게 무르기를 요청하는 중… (상대가 수락해야 해요)');
    state.phase = 'thinking';
    const before = remoteUcis().length;
    const r = await lichess.boardTakeback(token(), remote.id);
    const ok = r.ok && (await waitRemote(() => remoteUcis().length < before || remoteOver(), isHuman() ? 20000 : 6000)) && !remoteOver();
    setThinking(false);
    state.phase = 'user';
    if (!ok && isAi() && !remoteOver()) return undoByNewGame(); // 리체스 AI가 안 받아주면 그 장면부터 새 대국으로
    if (!ok) { if (state.chess.turn() !== state.userColor && isHuman()) state.phase = 'opp'; updateButtons(); say(['상대가 무르기를 받아주지 않았어요.', '대신 다음 수를 더 신중하게 둬 봐요.'], { kind: 'info' }); return; }
    rebuildFromRemote();
    setActions([]);
    say(['한 수 물렀어요. 천천히 다시 생각해 봐요.'], { kind: 'info' });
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
  say(['한 수 물렀어요. 천천히 다시 생각해 봐요.'], { kind: 'info' });
  refreshEval();
  showBest();
}

// ── 새 게임 ──
function openNewGame() {
  const dlg = $('#dlg-new');
  const a = autoLevel();
  $('#new-ailevel').options[0].textContent = `자동 — 레벨 ${a.level} (${a.why})`;
  if (isHuman() && !state.ended && !remoteOver()) { say(['지금 사람과 대국 중이에요. 새 게임을 하려면 먼저 이 대국을 끝내 주세요 (기권 또는 무승부).'], { kind: 'warn', label: '대국 중' }); return; }
  $('#new-ailevel').value = settings.get().aiLevelChoice || 'auto';
  dlg.showModal();
}
async function startAiGame(color, aiLevel, { fen = null, intro = [] } = {}) {
  if (aiLevel === 'auto' || !aiLevel) aiLevel = autoLevel().level;
  if (!token()) {
    say(['리체스 AI와 두려면 먼저 설정(⚙️)에서 리체스에 로그인해 주세요.'], { kind: 'warn', label: '로그인 필요' });
    return;
  }
  setThinking(true, '리체스에 대국을 만드는 중…');
  await leaveRemoteGame();
  const r = await lichess.challengeAi(token(), { level: aiLevel, color, fen });
  setThinking(false);
  if (r.error) {
    console.warn('challengeAi', r);
    say([r.error === 'auth'
      ? '리체스 대국 권한이 없어요. 설정에서 로그아웃한 뒤 "리체스로 로그인"으로 다시 로그인해 주세요.'
      : '리체스 AI 대국을 만들지 못했어요. 잠시 뒤 다시 해 주세요.'], { kind: 'warn', label: '알림' });
    return;
  }
  startGame(color, state.level, intro, { mode: 'lichessAi', aiLevel, gameId: r.id, fen });
}

function startGame(color, level, intro = [], opts = {}) {
  state.animToken++;
  voice.stop();
  if (opts.mode !== 'lichessAi' && opts.mode !== 'lichessHuman') { if (isRemote()) leaveRemoteGame(); }
  state.mode = opts.mode || 'coach';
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
  say([...intro, isAi() ? (opts.fen ? `리체스 AI 레벨 ${state.aiLevel}과 이 장면부터 이어서 둬요.` : `리체스 AI 레벨 ${state.aiLevel}과 대국을 시작해요. 제가 옆에서 매 수 설명해 드릴게요.`) : `새 게임이에요. 당신은 ${colorKo(color)}이고, 상대는 ${LEVELS[level].name} 레벨이에요.`, ...(first ? [color === 'w' ? '먼저 두세요. 중앙을 차지하는 수로 시작해 볼까요?' : '상대가 먼저 둬요. 상대의 첫 수를 잘 보세요.'] : [])], { kind: 'info' });
  if (state.chess.turn() !== color) opponentTurn();
  else { state.phase = 'user'; updateButtons(); analyse(state.chess.fen(), 1); showBest(); }
}

function restoreGame(g) {
  state.mode = g.mode || 'coach';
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
      return showIdle(['리체스 로그인이 풀려서 지난 리체스 대국을 이어갈 수 없어요.']);
    }
    state.phase = 'opp';
    updateButtons();
    setThinking(true, '리체스 대국에 다시 연결하는 중…');
    connectRemote(g.lichessGameId, () => {
      setThinking(false);
      rebuildFromRemote();
      if (remoteOver()) return endGame();
      say(['리체스 대국을 이어서 할게요.'], { kind: 'info' });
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
    const acts = [['새 게임', openNewGame, 'primary']];
    const id = g.lichessGameId || g.importedId;
    if (id) acts.push(['리체스에서 보기 ↗', () => window.open(lichess.gameUrl(id), '_blank')]);
    setActions(acts);
    return;
  }
  say(['지난 게임을 이어서 할게요.'], { kind: 'info' });
  if (state.chess.turn() === state.userColor) {
    state.phase = 'user'; updateButtons();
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
  sel.innerHTML = '<option value="">자동 (성별에 맞춰 선택)</option>' + voice.voices.map((v) => `<option value="${esc(v.name)}">${esc(v.name)}</option>`).join('');
  sel.value = s.voiceName || '';
  $('#set-rate').value = s.rate;
  $('#rate-val').textContent = s.rate.toFixed(1) + '배';
  $('#set-textonly').checked = s.textOnly;
  $('#set-coachmode').value = s.coachMode;
  $('#set-strict').value = s.strictness;
  $('#set-evalbar').checked = s.showEvalBar;
  $('#set-checkwarn').checked = s.checkWarn;
  $('#set-punish').checked = s.showPunish;
  $('#set-oppana').checked = s.oppAnalysis !== false;
  $('#set-enginemode').value = s.engineMode;
  $('#set-token').value = s.lichessToken;
  $('#set-autoimport').checked = s.autoImport;
  renderAccount();
  $('#set-usebook').checked = s.useBook;
  $('#token-status').textContent = '';
  const u = lichess.usage;
  $('#usage-note').textContent = `이번 접속에서 리체스 클라우드 ${u.cloud}회 · 정답표 ${u.tablebase}회 · 오프닝 탐색기 ${u.explorer}회 · 내 컴퓨터 ${u.local}회 사용`;
  $('#voice-note').hidden = voice.hasNaturalVoice();
  if (!voice.voices.length) $('#voice-note').textContent = '이 브라우저에서 한국어 음성을 찾지 못했어요. Microsoft Edge로 열면 자연스러운 한국어 목소리(SunHi, InJoon)를 무료로 쓸 수 있어요.';
  dlg.showModal();
}

function readSettings() {
  const dlg = $('#dlg-settings');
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
    oppAnalysis: $('#set-oppana').checked,
    engineMode: $('#set-enginemode').value,
    useBook: $('#set-usebook').checked,
    autoImport: $('#set-autoimport').checked,
  });
  tokenWarned = false;
  updateAvatar();
  updateEval(null);
}

function renderAccount() {
  const s = settings.get();
  $('#account-status').textContent = s.lichessToken ? `✅ ${s.lichessUser || '리체스 계정'}님으로 연결됨` : '로그인 안 됨';
  $('#btn-login').textContent = s.lichessToken ? '로그아웃' : '♞ 리체스로 로그인';
}

function updateAvatar() {
  $('#avatar').textContent = settings.get().voiceGender === 'male' ? '👨‍🏫' : '👩‍🏫';
}

// ── 이벤트 연결 ──
function wire() {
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
    const lv = $('#new-ailevel').value;
    settings.set({ aiLevelChoice: lv });
    startAiGame(color, lv === 'auto' ? 'auto' : +lv);
  };
  $('#btn-new-cancel').onclick = () => $('#dlg-new').close();

  $('#set-rate').oninput = (e) => ($('#rate-val').textContent = parseFloat(e.target.value).toFixed(1) + '배');
  $('#btn-voice-test').onclick = () => {
    readSettings();
    const was = settings.get().textOnly;
    settings.set({ textOnly: false });
    voice.speak(['안녕하세요, 저는 체스 선생님이에요. 나이트를 f3으로 옮겨 볼까요?']);
    settings.set({ textOnly: was });
  };
  $('#btn-hub').onclick = () => openHub('me');
  $('#rv-first').onclick = () => reviewGo(0);
  $('#rv-prev').onclick = () => reviewGo(rv.idx - 1);
  $('#rv-next').onclick = () => reviewGo(rv.idx + 1);
  $('#rv-last').onclick = () => reviewGo(rv.fens.length - 1);
  $('#rv-cont').onclick = continueFromReview;
  $('#rv-exit').onclick = endReview;
  $('#moves').addEventListener('click', (e) => { const j = e.target.closest('[data-rv]')?.dataset.rv; if (rv.on && j) reviewGo(+j); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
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
  document.querySelectorAll('[data-hub]').forEach((b) => (b.onclick = () => (b.dataset.hub === 'puzzle' ? startPuzzles() : openHub(b.dataset.hub))));
  $('#pz-theme').innerHTML = PZ_THEMES.map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('#pz-theme').onchange = () => { settings.set({ pzTheme: $('#pz-theme').value }); nextPuzzle(); };
  $('#pz-diff').onchange = () => { settings.set({ pzDiff: $('#pz-diff').value }); nextPuzzle(); };
  $('#pz-end').onclick = endPuzzles;
  $('#gate-login').onclick = async () => {
    // 예전 토큰(권한이 넓을 수 있음)은 먼저 폐기
    const old = settings.get().lichessToken;
    if (old) { await lichess.logout(old); settings.set({ lichessToken: '', lichessUser: '', lichessScopes: [] }); }
    lichess.startLogin();
  };
  $('#gate-token-go').onclick = async () => {
    const t = $('#gate-token').value.trim();
    if (!t) return;
    $('#gate-msg').textContent = '확인 중…';
    const info = await lichess.tokenInfo(t);
    if (!info) { $('#gate-msg').textContent = info === null ? '토큰이 맞지 않아요.' : '리체스에 연결하지 못했어요.'; return; }
    settings.set({ lichessToken: t, lichessUser: info.userId || '', lichessScopes: info.scopes });
    location.reload();
  };
  $('#btn-draw').onclick = async () => {
    if (!isHuman() || !confirm('상대에게 무승부를 제안할까요?')) return;
    const r = await lichess.api(`/api/board/game/${remote.id}/draw/yes`, { method: 'POST' });
    toast(r.ok ? '무승부를 제안했어요.' : `⚠️ ${r.error}`);
  };
  $('#btn-resign').onclick = async () => {
    if (!isRemote() || state.ended || remoteOver()) return;
    const early = remote.moves.length < 2;
    const msg = early
      ? '이 대국을 취소할까요? 아직 수가 거의 없어서 리체스 기록에 남지 않아요.'
      : isAi() ? '이 대국을 그만둘까요? 리체스에는 기권(패)으로 기록돼요. (AI 대국은 레이팅에 영향 없고, 레벨 자동 조정에도 넣지 않아요)' : '정말 기권할까요? 패배로 기록돼요.';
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
      if (isRemote() && !state.ended) { $('#token-status').textContent = '리체스 대국 중에는 로그아웃할 수 없어요.'; return; }
      await lichess.logout(s.lichessToken);
      settings.set({ lichessToken: '', lichessUser: '' });
      $('#set-token').value = '';
      renderAccount();
      eventStream?.close();
      $('#dlg-settings').close();
      showGate('로그아웃했어요. 다시 쓰려면 리체스에 로그인해 주세요.');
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
    if (!t) { st.textContent = '토큰을 붙여 넣어 주세요.'; return; }
    st.textContent = '확인 중…';
    const r = await lichess.checkToken(t);
    if (r === 'ok') {
      const me = await lichess.account(t);
      settings.set({ lichessToken: t, lichessUser: me?.username || '' });
      renderAccount();
    }
    st.textContent = r === 'ok' ? '✅ 연결됐어요!' : r === 'invalid' ? '❌ 토큰이 맞지 않아요.' : '⚠️ 리체스에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.';
  };
  $('#form-settings').onsubmit = (e) => { e.preventDefault(); readSettings(); $('#dlg-settings').close(); };
  $('#bubble').onclick = () => voice.stop();
}

async function main() {
  const login = await lichess.finishLogin();
  wire();
  if (login?.token) settings.set({ lichessToken: login.token, lichessUser: login.username });
  // 로그인해야 쓸 수 있음
  if (!settings.get().lichessToken) {
    await showGate(login?.error || '');
  } else {
    const info = await lichess.tokenInfo(settings.get().lichessToken);
    if (info === null) { settings.set({ lichessToken: '', lichessUser: '' }); await showGate('로그인이 만료됐어요. 다시 로그인해 주세요.'); }
    else if (info) {
      if (!settings.get().lichessUser && info.userId) settings.set({ lichessUser: info.userId });
      settings.set({ lichessScopes: info.scopes });
      const missing = lichess.SCOPES.filter((x) => !info.scopes.includes(x));
      const extra = info.scopes.filter((x) => !lichess.SCOPES.includes(x));
      if (missing.length) await showGate(`대국·퍼즐에 필요한 권한이 빠져 있어요. 다시 로그인해 주세요. (부족한 권한 ${missing.length}개)`, true);
      else if (extra.length) await showGate(`지금 로그인에는 필요 없는 권한(${extra.join(', ')})이 들어 있어요. 다시 로그인하면 기존 토큰을 폐기하고 최소 권한으로 바꿔요.`, true);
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
  startEventStream();
  renderLichessPanel();
  updateAvatar();
  updateEval(50);
  updateButtons();
  setThinking(true, '엔진을 불러오는 중…');
  try {
    engine = new HybridEngine({ mode: () => settings.get().engineMode });
    engine.onSource = setSource;
    await engine.init();
  } catch (e) {
    setThinking(false);
    say(['엔진을 불러오지 못했어요. 페이지를 새로고침해 주세요.'], { kind: 'warn', label: '오류' });
    console.error(e);
    return;
  }
  setThinking(false);
  if (login?.token) {
    say([`리체스에 ${login.username || ''}님으로 로그인했어요.`, '이제 끝난 게임이 리체스에 자동으로 올라가고, 새 게임에서 리체스 AI와 실제 대국도 할 수 있어요.'], { kind: 'win', label: '리체스 연결' });
    await sleep(1500);
  } else if (login?.error) {
    say([login.error], { kind: 'warn', label: '리체스 로그인' });
    await sleep(1500);
  }
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over && saved.mode === 'lichessAi') restoreGame(saved);
  else showIdle(coach.GREETING);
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
window.__ct = { state, board, analyse, lichess, startHumanGame, remote, startReview, rv, showBest, Chess };

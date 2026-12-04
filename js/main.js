import { Chess } from './lib/chess.js';
import { Board } from './board.js';
import { HybridEngine } from './engine.js';
import * as lichess from './lichess.js';
import { analyzeUserMove, analyzeOpponentMove, uciToMove, moveFeatures, winPct, hangingPieces } from './facts.js';
import * as coach from './coach.js';
import { pickOpponentMove, LEVELS } from './opponent.js';
import { Voice } from './speech.js';
import { settings, gameStore, stats } from './store.js';
import { colorKo } from './korean.js';

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opp = (c) => (c === 'w' ? 'b' : 'w');

const state = {
  chess: new Chess(),
  userColor: 'w',
  level: 2,
  phase: 'loading', // loading | user | thinking | review | opp | over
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

// ── 보드 ──
const board = new Board($('#board'), {
  canSelect: (sq) => state.phase === 'user' && state.chess.get(sq)?.color === state.userColor,
  targets: (sq) => [...new Set(state.chess.moves({ square: sq, verbose: true }).map((m) => m.to))],
  onMove: (from, to, dragged) => handleUserMove(from, to, dragged),
  onInteract: () => { voice.stop(); state.animToken++; },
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
  $('#btn-hint').disabled = p !== 'user';
  $('#btn-undo').disabled = !(p === 'user' || p === 'review' || p === 'over') || state.chess.history().length === 0;
}

function updateEval(userWin) {
  const show = settings.get().showEvalBar;
  $('#evalbar').hidden = !show;
  if (userWin == null) return;
  $('#eval-fill').style.height = Math.max(2, Math.min(98, userWin)) + '%';
  $('#eval-label').textContent = `내 승률 ${Math.round(userWin)}%`;
}

// ── 기보 표시 ──
function renderMoves() {
  const h = state.chess.history();
  const box = $('#moves');
  let html = '';
  for (let i = 0; i < h.length; i += 2) {
    const tag = (k) => (state.tags[k] ? `<i class="tag ${state.tags[k]}" title="${coach.CLS_LABEL[state.tags[k]]}"></i>` : '');
    html += `<div class="mv"><span class="no">${i / 2 + 1}.</span><span>${h[i]}${tag(i)}</span><span>${h[i + 1] ? h[i + 1] + tag(i + 1) : ''}</span></div>`;
  }
  box.innerHTML = html;
  box.scrollTop = box.scrollHeight;
}

function saveGame(extra = {}) {
  const h = state.chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  gameStore.set({ userColor: state.userColor, level: state.level, moves: h, tags: state.tags, ...extra });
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
  if (state.phase !== 'user') return;
  const legal = state.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion;
  if (legal.some((m) => m.promotion)) {
    promotion = await askPromotion();
    if (!promotion) { board.render(); return; }
  }
  state.phase = 'thinking';
  voice.stop();
  state.hintStage = 0;
  board.clearAnnotations();
  setActions([]);

  const fenBefore = state.chess.fen();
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
  // 오프닝: 같은 실력대 사람들이 리체스에서 실제로 둔 수 (토큰이 있을 때)
  let uci = await bookMove(fenBefore);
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

  const o = analyzeOpponentMove({ fenBefore, move: mv, plyIndex });
  const oc = coach.commentOpponentMove(o, { checkWarn: settings.get().checkWarn });
  if (oc.lines.length) say(oc.lines, { kind: oc.warn ? 'warn' : 'info', label: oc.warn ? '주의' : '', interrupt: false });
  board.setArrows([]);
  refreshMarks(settings.get().checkWarn ? oc.marks : []);

  state.phase = 'user';
  updateButtons();
  // 사용자가 생각하는 동안 미리 분석
  analyse(state.chess.fen(), 1).then((a) => {
    if (state.phase === 'user' || state.phase === 'thinking') updateEval(winPct(a.lines[0], state.userColor));
  }).catch(() => {});
}

function endGame() {
  state.phase = 'over';
  updateButtons();
  const lines = coach.gameOverText(state.chess, state.userColor);
  const c = state.chess;
  let result = 'draw';
  if (c.isCheckmate()) result = c.turn() === state.userColor ? 'loss' : 'win';
  stats.bump('games');
  stats.bump(result === 'win' ? 'wins' : result === 'loss' ? 'losses' : 'draws');
  say(lines, { kind: result === 'win' ? 'win' : 'info', label: '게임 종료', interrupt: false });
  if (result === 'win') updateEval(100);
  if (result === 'loss') updateEval(0);
  saveGame({ over: true });
  setActions([['새 게임', openNewGame, 'primary']]);
}

// ── 힌트 ──
async function hint() {
  if (state.phase !== 'user') return;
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

function toggleRadar() {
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

function undo() {
  if (state.phase === 'review') return retry();
  if (!['user', 'over'].includes(state.phase)) return;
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
}

// ── 새 게임 ──
function openNewGame() {
  const dlg = $('#dlg-new');
  dlg.querySelector(`[name=level][value="${state.level}"]`).checked = true;
  dlg.showModal();
}

function startGame(color, level, intro = []) {
  state.animToken++;
  voice.stop();
  state.chess = new Chess();
  state.userColor = color;
  state.level = level;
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
  $('#level-label').textContent = `상대: ${LEVELS[level].name} (레벨 ${level}) · 나: ${colorKo(color)}`;
  say([...intro, `새 게임이에요. 당신은 ${colorKo(color)}이고, 상대는 ${LEVELS[level].name} 레벨이에요.`, color === 'w' ? '먼저 두세요. 중앙을 차지하는 수로 시작해 볼까요?' : '상대가 먼저 둬요. 상대의 첫 수를 잘 보세요.'], { kind: 'info' });
  if (color === 'b') opponentTurn();
  else { state.phase = 'user'; updateButtons(); analyse(state.chess.fen(), 1); }
}

function restoreGame(g) {
  state.chess = new Chess();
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
  $('#level-label').textContent = `상대: ${LEVELS[g.level].name} (레벨 ${g.level}) · 나: ${colorKo(g.userColor)}`;
  if (state.chess.isGameOver()) { state.phase = 'over'; updateButtons(); setActions([['새 게임', openNewGame, 'primary']]); return; }
  say(['지난 게임을 이어서 할게요.'], { kind: 'info' });
  if (state.chess.turn() === state.userColor) {
    state.phase = 'user'; updateButtons();
    analyse(state.chess.fen(), 1).then((a) => updateEval(winPct(a.lines[0], state.userColor)));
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
  $('#set-enginemode').value = s.engineMode;
  $('#set-token').value = s.lichessToken;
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
    engineMode: $('#set-enginemode').value,
    lichessToken: $('#set-token').value.trim(),
    useBook: $('#set-usebook').checked,
  });
  tokenWarned = false;
  updateAvatar();
  updateEval(null);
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
    startGame(color, +fd.get('level'));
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
  $('#btn-token-check').onclick = async () => {
    const t = $('#set-token').value.trim();
    const st = $('#token-status');
    if (!t) { st.textContent = '토큰을 붙여 넣어 주세요.'; return; }
    st.textContent = '확인 중…';
    const r = await lichess.checkToken(t);
    st.textContent = r === 'ok' ? '✅ 연결됐어요!' : r === 'invalid' ? '❌ 토큰이 맞지 않아요.' : '⚠️ 리체스에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.';
  };
  $('#form-settings').onsubmit = (e) => { e.preventDefault(); readSettings(); $('#dlg-settings').close(); };
  $('#bubble').onclick = () => voice.stop();
}

async function main() {
  wire();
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
  const saved = gameStore.get();
  if (saved && saved.moves && saved.moves.length && !saved.over) restoreGame(saved);
  else {
    startGame('w', saved?.level || 2, coach.GREETING);
  }
}

main();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// 테스트/디버그용
window.__ct = { state, board, analyse, lichess };

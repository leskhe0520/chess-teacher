// 리체스 센터: 리체스 API 기능을 한곳에 모은 화면
// 탭: 내 정보 · 대국·도전 · 퍼즐 · 기록·복기 · TV·중계 · 사람 · 대회·팀 · 스터디 · 분석 · API 탐색기
import { Chess } from './lib/chess.js?v=20261204185143';
import { Board } from './board.js?v=20261204185143';
import * as L from './lichess.js?v=20261204185143';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LO = 'https://lichess.org';
const EXPLORER_HOST = 'https://explorer.lichess.ovh';

const PERF_KO = {
  ultraBullet: '울트라불릿', bullet: '불릿', blitz: '블리츠', rapid: '래피드', classical: '클래식', correspondence: '통신',
  chess960: '체스960', crazyhouse: '크레이지하우스', antichess: '안티체스', atomic: '아토믹', horde: '호드',
  kingOfTheHill: '킹오브더힐', racingKings: '레이싱킹', threeCheck: '쓰리체크', puzzle: '퍼즐', storm: '퍼즐 스톰', racer: '퍼즐 레이서', streak: '퍼즐 연속',
};
const THEMES = [
  ['mix', '골고루'], ['mateIn1', '1수 메이트'], ['mateIn2', '2수 메이트'], ['mateIn3', '3수 메이트'], ['fork', '포크'], ['pin', '핀'],
  ['skewer', '스큐어'], ['hangingPiece', '공짜 기물'], ['discoveredAttack', '디스커버드 어택'], ['doubleCheck', '더블 체크'],
  ['backRankMate', '백랭크 메이트'], ['sacrifice', '희생'], ['deflection', '굴절'], ['attraction', '유인'], ['trappedPiece', '갇힌 기물'],
  ['promotion', '승진'], ['opening', '오프닝'], ['middlegame', '미들게임'], ['endgame', '엔드게임'], ['short', '짧은 퍼즐'], ['long', '긴 퍼즐'],
  ['crushing', '압도'], ['advantage', '우세 만들기'], ['equality', '동점 만들기'], ['defensiveMove', '수비 수'], ['quietMove', '조용한 수'],
  ['zugzwang', '추크추방'], ['kingsideAttack', '킹사이드 공격'], ['exposedKing', '드러난 킹'], ['smotheredMate', '스머더드 메이트'], ['intermezzo', '중간 수'],
];
const STATUS_KO = { mate: '체크메이트', resign: '기권', stalemate: '스테일메이트', timeout: '접속 끊김', draw: '무승부', outoftime: '시간 초과', aborted: '취소', started: '진행 중', created: '시작 전', noStart: '시작 안 함', cheat: '부정행위', variantEnd: '변형 규칙 종료', unknownFinish: '종료' };

let ctx = { onPuzzles: () => {}, onReview: () => false, can: () => false, me: () => '', onPlayGame: () => {}, getMainPgn: () => '', getMainFen: () => '', toast: () => {} };
let viewer;
let current = null; // 현재 탭 정리 함수
const streams = new Set();
const track = (s) => { streams.add(s); return s; };
function closeStreams() { for (const s of streams) s.close?.(); streams.clear(); }

// ── 작은 도우미 ──
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function main() { return $('#hub-main'); }
function setMain(html) { main().innerHTML = html; return main(); }
function busy(box, text = '불러오는 중…') { box.innerHTML = `<p class="muted">${esc(text)}</p>`; }
function fail(box, r) { box.innerHTML = `<p class="err">⚠️ ${esc(r?.error || '불러오지 못했어요')}</p>`; }
const arr = (x) => (Array.isArray(x) ? x : []);
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString('ko-KR') : '');
const userLink = (name) => `<a href="#" data-user="${esc(name)}">${esc(name)}</a>`;
const ext = (url, text = '리체스에서 보기 ↗') => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
function ratingsTable(perfs = {}) {
  const rows = Object.entries(perfs).filter(([, p]) => p && (p.rating || p.runs || p.score)).map(([k, p]) =>
    `<tr><td>${esc(PERF_KO[k] || k)}</td><td><b>${p.rating ?? p.score ?? ''}</b>${p.prov ? '?' : ''}</td><td>${p.games ?? p.runs ?? ''}${p.games != null ? '판' : p.runs != null ? '회' : ''}</td><td class="${(p.prog || 0) >= 0 ? 'up' : 'down'}">${p.prog ? (p.prog > 0 ? '+' : '') + p.prog : ''}</td></tr>`);
  return rows.length ? `<table class="tbl"><tr><th>종류</th><th>레이팅</th><th>판수</th><th>최근</th></tr>${rows.join('')}</table>` : '<p class="muted">레이팅 기록이 아직 없어요.</p>';
}
// 이 로그인에 허락되지 않은 권한이 필요한 기능은 숨김
const can = (scope) => ctx.can(scope);
const NOPERM = '<p class="muted small">🔒 최소 권한 로그인이라 이 기능은 꺼져 있어요. 리체스 사이트에서 이용해 주세요.</p>';
function confirmAct(msg) { return window.confirm(msg); }
async function act(btn, fn, okText) {
  btn.disabled = true;
  const r = await fn();
  btn.disabled = false;
  ctx.toast(r.ok ? (okText || '완료했어요.') : `⚠️ ${r.error || '실패했어요'}`);
  return r;
}

// ═════════════════ 보기용 보드 (복기·관전·퍼즐·분석) ═════════════════
class Viewer {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="vw-title" id="vw-title"></div>
      <div class="vw-player" id="vw-top"></div>
      <div class="vw-board" id="vw-board"></div>
      <div class="vw-player" id="vw-bottom"></div>
      <div class="vw-ctrl">
        <button class="btn ghost" data-nav="first">⏮</button><button class="btn ghost" data-nav="prev">◀</button>
        <button class="btn ghost" data-nav="next">▶</button><button class="btn ghost" data-nav="last">⏭</button>
        <button class="btn ghost" data-nav="flip" title="뒤집기">⇅</button>
        <button class="btn ghost" data-nav="analyse">🔬 분석</button>
        <button class="btn primary" data-nav="main" title="메인 보드에서 선생님이 한 수씩 설명">🎓 메인에서 복기</button>
        <button class="btn ghost" data-nav="close">✕</button>
      </div>
      <div class="vw-status" id="vw-status"></div>
      <div class="vw-actions" id="vw-actions"></div>
      <div class="vw-moves" id="vw-moves"></div>
      <div class="vw-analysis" id="vw-analysis" hidden></div>`;
    this.board = new Board($('#vw-board', root), {
      canSelect: (sq) => !!this.puzzle && this.puzzleTurn() && this.chessAt().get(sq)?.color === this.puzzle.color,
      targets: (sq) => [...new Set(this.chessAt().moves({ square: sq, verbose: true }).map((m) => m.to))],
      onMove: (from, to) => this.onPuzzleMove(from, to),
      onInteract: () => {},
    });
    root.querySelector('.vw-ctrl').addEventListener('click', (e) => {
      const n = e.target.closest('[data-nav]')?.dataset.nav;
      if (!n) return;
      if (n === 'first') this.go(0);
      if (n === 'prev') this.go(this.idx - 1);
      if (n === 'next') this.go(this.idx + 1);
      if (n === 'last') this.go(this.fens.length - 1);
      if (n === 'flip') { this.board.setOrientation(this.board.orientation === 'w' ? 'b' : 'w'); this.board.setPosition(this.fens[this.idx]); this.renderPlayers(); }
      if (n === 'analyse') { this.analysing = !this.analysing; $('#vw-analysis', root).hidden = !this.analysing; if (this.analysing) this.analyse(); }
      if (n === 'close') this.hide();
      if (n === 'main') this.toMain();
    });
    $('#vw-moves', root).addEventListener('click', (e) => { const i = e.target.dataset?.ply; if (i != null) this.go(+i); });
    this.clear();
  }
  // 메인 보드로 보내 선생님 해설 복기
  toMain() {
    const moves = this.moves.filter((m) => m.from && m.to && m.san && m.color !== '?');
    if (!moves.length) return ctx.toast('복기할 수순이 없어요.');
    const me = ctx.me().toLowerCase();
    let userColor = this.board.orientation;
    const p = this.players;
    if (p && me) { if (String(p.b || '').toLowerCase().startsWith(me)) userColor = 'b'; else if (String(p.w || '').toLowerCase().startsWith(me)) userColor = 'w'; }
    const title = (this.root.querySelector('#vw-title')?.innerText || '').split('\n')[0];
    if (ctx.onReview({ fens: this.fens.slice(0, moves.length + 1), moves, userColor, title }) !== false) { this.stopLive(); $('#dlg-hub').close(); }
  }
  show() { this.root.hidden = false; this.root.closest('.hub-body')?.classList.add('with-viewer'); }
  hide() { this.stopLive(); this.root.hidden = true; this.root.closest('.hub-body')?.classList.remove('with-viewer'); this.puzzle = null; }
  clear() { this.fens = [new Chess().fen()]; this.moves = []; this.idx = 0; this.players = null; this.puzzle = null; this.meta = {}; }
  stopLive() { this.live?.close?.(); this.live = null; clearInterval(this.clockTimer); }
  chessAt() { return new Chess(this.fens[this.idx]); }

  // 수순 불러오기: { pgn } 또는 { fen, ucis } / { fen } 하나만
  load({ pgn, fen, ucis = [], title = '', players = null, orientation = 'w', goEnd = true, actions = [], status = '' }) {
    this.stopLive();
    this.clear();
    let c;
    if (pgn) {
      c = new Chess();
      try { c.loadPgn(pgn); } catch { try { c.loadPgn(pgn.replace(/\{[^}]*\}/g, '')); } catch { c = new Chess(); } }
      const hist = c.history({ verbose: true });
      const start = new Chess(hist[0]?.before || c.fen());
      this.fens = [start.fen()];
      for (const m of hist) { this.fens.push(m.after); this.moves.push(m); }
      const h = c.getHeaders?.() || {};
      if (!players && ((h.White && h.White !== '?') || (h.Black && h.Black !== '?'))) players = { w: `${h.White || '?'}${h.WhiteElo ? ` (${h.WhiteElo})` : ''}`, b: `${h.Black || '?'}${h.BlackElo ? ` (${h.BlackElo})` : ''}` };
      if (!title && h.Event) title = `${h.Event}${h.Result && h.Result !== '*' ? ` · ${h.Result}` : ''}`;
    } else {
      c = new Chess(fen || undefined);
      this.fens = [c.fen()];
      for (const u of ucis) {
        try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); this.fens.push(m.after); this.moves.push(m); } catch { break; }
      }
    }
    this.players = players;
    $('#vw-title', this.root).innerHTML = title;
    this.board.setOrientation(orientation);
    this.setActions(actions);
    this.setStatus(status);
    this.show();
    this.go(goEnd ? this.fens.length - 1 : 0);
  }
  setStatus(html) { $('#vw-status', this.root).innerHTML = html || ''; }
  setActions(list) {
    const box = $('#vw-actions', this.root);
    box.innerHTML = '';
    for (const [label, fn] of list) { const b = el(`<button class="btn small">${esc(label)}</button>`); b.onclick = () => fn(b); box.appendChild(b); }
  }
  renderPlayers(extra = {}) {
    const p = this.players;
    const top = this.board.orientation === 'w' ? 'b' : 'w';
    const bot = top === 'w' ? 'b' : 'w';
    const txt = (c) => (p ? `${c === 'w' ? '⚪' : '⚫'} ${p[c] || ''}${extra[c] ? ` <span class="clock">${extra[c]}</span>` : ''}` : '');
    $('#vw-top', this.root).innerHTML = txt(top);
    $('#vw-bottom', this.root).innerHTML = txt(bot);
  }
  go(i) {
    i = Math.max(0, Math.min(this.fens.length - 1, i));
    const fwd = i === this.idx + 1;
    this.idx = i;
    const m0 = this.moves[i - 1] || null;
    const m = m0 && m0.from && m0.to ? m0 : null;
    this.board.setPosition(this.fens[i], fwd ? m : null, fwd ? 200 : 0);
    this.board.setLastMove(m);
    const ch = new Chess(this.fens[i]);
    if (ch.inCheck()) { const k = ch.board().flat().find((p) => p && p.type === 'k' && p.color === ch.turn()); this.board.setCheck(k.square); } else this.board.setCheck(null);
    this.board.setArrows([]);
    this.renderMoves();
    this.renderPlayers();
    if (this.analysing) this.analyse();
  }
  renderMoves() {
    let html = '';
    const startNo = +(this.fens[0].split(' ')[5] || 1);
    const blackFirst = this.fens[0].split(' ')[1] === 'b';
    this.moves.forEach((m, k) => {
      const ply = k + 1;
      const isW = m.color === 'w';
      if (isW || k === 0) html += ` <span class="vno">${startNo + Math.floor((k + (blackFirst ? 1 : 0)) / 2)}.${!isW ? '..' : ''}</span>`;
      html += `<span class="vmv ${ply === this.idx ? 'cur' : ''}" data-ply="${ply}">${esc(m.san)}</span> `;
    });
    const box = $('#vw-moves', this.root);
    box.innerHTML = html || '<span class="muted">수순 없음</span>';
    box.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }

  // 실시간 위치(TV 등): 수순 없이 FEN만
  setLive(fen, lm) {
    let m = null;
    if (lm) { const n = L.normalizePv(this.fens[this.fens.length - 1], [lm])[0]; if (n) { try { const c = new Chess(this.fens[this.fens.length - 1]); m = c.move({ from: n.slice(0, 2), to: n.slice(2, 4), promotion: n[4] }); } catch {} } }
    const full = fen.split(' ').length >= 4 ? fen : `${fen} ${m ? (m.color === 'w' ? 'b' : 'w') : 'w'} - - 0 1`;
    if (m && m.after.split(' ')[0] === full.split(' ')[0]) { this.moves.push(m); this.fens.push(m.after); }
    else { this.fens.push(full); this.moves.push(lm ? { from: lm.slice(0, 2), to: lm.slice(2, 4), san: lm, color: '?' } : { san: '…', color: '?' }); }
    if (this.idx >= this.fens.length - 2) this.go(this.fens.length - 1);
    else this.renderMoves();
  }

  // ── 분석: 클라우드 평가 · 정답표 · 오프닝 탐색기 ──
  async analyse() {
    const fen = this.fens[this.idx];
    const box = $('#vw-analysis', this.root);
    clearTimeout(this.anaTimer);
    box.innerHTML = '<p class="muted">분석 중…</p>';
    this.anaTimer = setTimeout(async () => {
      if (this.fens[this.idx] !== fen) return;
      await renderAnalysis(box, fen, {
        stillValid: () => this.fens[this.idx] === fen,
        onBest: (u) => this.board.setArrows([[u.slice(0, 2), u.slice(2, 4), 'green']]),
        onMastersGame: (pgn) => this.load({ pgn, goEnd: false }),
      });
    }, 350);
  }

  // ── 퍼즐 ──
  startPuzzle(p, { onDone } = {}) {
    // p: { id, pgn, solution:[uci], rating, themes, angle }
    this.load({ pgn: p.pgn, goEnd: true });
    const start = this.fens[this.fens.length - 1];
    const color = start.split(' ')[1];
    this.puzzle = { ...p, color, step: 0, failed: false, done: false, onDone };
    this.board.setOrientation(color);
    this.go(this.fens.length - 1);
    $('#vw-title', this.root).innerHTML = `🧩 퍼즐 #${esc(p.id)} · 레이팅 ${p.rating || '?'}${p.themes ? `<div class="muted small">${esc(p.themes.map((t) => THEMES.find((x) => x[0] === t)?.[1] || t).join(', '))}</div>` : ''}`;
    this.setStatus(`${color === 'w' ? '백' : '흑'} 차례예요. 가장 좋은 수를 찾아 <b>이 보드에서 말을 클릭하거나 끌어서</b> 두세요!`);
    this.setActions([['💡 정답 보기', () => this.revealPuzzle()]]);
  }
  puzzleTurn() { const p = this.puzzle; return p && !p.done && this.idx === this.fens.length - 1 && this.chessAt().turn() === p.color; }
  async onPuzzleMove(from, to) {
    const p = this.puzzle;
    if (!this.puzzleTurn()) return;
    const c = this.chessAt();
    const legal = c.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return;
    const want = L.normalizePv(c.fen(), [p.solution[p.step]])[0];
    let m = legal.find((x) => (x.from + x.to + (x.promotion || '')) === want) || legal.find((x) => !x.promotion || x.promotion === 'q');
    const uci = m.from + m.to + (m.promotion || '');
    // 메이트로 끝나는 다른 수도 정답 처리
    const alt = (() => { const t = new Chess(c.fen()); t.move({ from: m.from, to: m.to, promotion: m.promotion }); return t.isCheckmate(); })();
    if (uci !== want && !alt) {
      p.failed = true;
      this.board.render();
      this.setStatus('<span class="bad">❌ 그 수가 아니에요. 다시 해 보세요.</span>');
      return;
    }
    c.move({ from: m.from, to: m.to, promotion: m.promotion });
    this.pushMove(m, c);
    p.step++;
    if (p.step >= p.solution.length || alt) return this.finishPuzzle(!p.failed);
    this.setStatus('<span class="good">✅ 좋아요! 계속…</span>');
    await new Promise((r) => setTimeout(r, 450));
    const reply = L.normalizePv(c.fen(), [p.solution[p.step]])[0];
    const rm = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
    this.pushMove(rm, c);
    p.step++;
    if (p.step >= p.solution.length) this.finishPuzzle(!p.failed);
  }
  pushMove(m, c) { this.moves.push(m); this.fens.push(c.fen()); this.go(this.fens.length - 1); }
  revealPuzzle() {
    const p = this.puzzle;
    if (!p || p.done) return;
    p.failed = true;
    const c = this.chessAt();
    for (let i = p.step; i < p.solution.length; i++) {
      const u = L.normalizePv(c.fen(), [p.solution[i]])[0];
      if (!u) break;
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      this.moves.push(m); this.fens.push(c.fen());
    }
    this.go(this.fens.length - 1);
    this.finishPuzzle(false);
  }
  finishPuzzle(win) {
    const p = this.puzzle;
    if (p.done) return;
    p.done = true;
    this.setStatus(win ? '<span class="good">🎉 정답! 퍼즐을 풀었어요.</span>' : '<span class="bad">이번엔 놓쳤어요. 수순을 ◀ ▶로 다시 살펴보세요.</span>');
    p.onDone?.(win);
  }
}

// ═════════════════ 국면 분석 (보기 보드·메인 화면 공용) ═════════════════
// 클라우드 평가 · 엔드게임 정답표 · 마스터/리체스 오프닝 탐색기
export async function renderAnalysis(box, fen, { stillValid = () => true, onBest, onMastersGame, compact = false } = {}) {
  const parts = [];
  const sanLine = (pv) => { const c = new Chess(fen); const out = []; for (const u of pv.slice(0, compact ? 6 : 8)) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } } return out.join(' '); };
  let res = L.tablebaseEligible(fen) ? await L.tablebase(fen, 3) : null;
  if (!res) res = await L.cloudEval(fen, 3);
  if (!stillValid()) return;
  if (res) {
    const label = res.source === 'tablebase' ? '🎯 엔드게임 정답표' : `☁️ 클라우드 분석 (깊이 ${res.depth || '?'})`;
    parts.push(`<h5>${label}</h5>` + res.lines.map((l) => `<div class="pv"><b>${l.whiteMate != null ? `#${l.whiteMate}` : ((l.whiteCp > 0 ? '+' : '') + (l.whiteCp / 100).toFixed(2))}</b> ${esc(sanLine(l.pv))}</div>`).join('') + '<div class="muted small">점수는 백 기준 (+면 백 우세)</div>');
    if (res.lines[0]) onBest?.(res.lines[0].pv[0]);
  } else parts.push('<h5>☁️ 클라우드 분석</h5><p class="muted small">리체스에 저장된 분석이 없는 국면이에요.</p>');
  for (const [db, name] of [['masters', '👑 마스터 대국'], ['lichess', '🌐 리체스 대국']]) {
    const r = await L.api(`/${db}`, { host: EXPLORER_HOST, query: { fen, moves: compact ? 5 : 6, topGames: db === 'masters' && !compact ? 3 : 0, recentGames: 0 } });
    if (!stillValid()) return;
    if (!r.ok || !r.data) { parts.push(`<h5>${name}</h5><p class="muted small">불러오지 못했어요.</p>`); continue; }
    const d = r.data;
    const tot = (m) => m.white + m.draws + m.black;
    const rows = (d.moves || []).map((m) => { const t = tot(m) || 1; return `<tr><td><b>${esc(m.san)}</b></td><td>${tot(m).toLocaleString()}</td><td><div class="wdb" title="백 ${Math.round((m.white / t) * 100)}% · 무 ${Math.round((m.draws / t) * 100)}% · 흑 ${Math.round((m.black / t) * 100)}%"><span style="width:${(m.white / t) * 100}%" class="w"></span><span style="width:${(m.draws / t) * 100}%" class="d"></span><span style="width:${(m.black / t) * 100}%" class="b"></span></div></td></tr>`; }).join('');
    const op = d.opening ? `<div class="muted">${esc(d.opening.eco)} ${esc(d.opening.name)}</div>` : '';
    const tg = (d.topGames || []).map((g) => `<div><a href="#" data-masters="${esc(g.id)}">${esc(g.white.name)} – ${esc(g.black.name)} (${g.year || ''})</a></div>`).join('');
    parts.push(`<h5>${name}</h5>${op}${rows ? `<table class="tbl exp"><tr><th>수</th><th>판수</th><th>백 / 무 / 흑</th></tr>${rows}</table>` : '<p class="muted small">기록이 없어요.</p>'}${tg ? `<div class="topgames">${tg}</div>` : ''}`);
  }
  box.innerHTML = parts.join('');
  box.querySelectorAll('[data-masters]').forEach((a) => (a.onclick = async (e) => {
    e.preventDefault();
    const r = await L.api(`/masters/pgn/${a.dataset.masters}`, { host: EXPLORER_HOST });
    if (r.ok) onMastersGame?.(r.text);
  }));
}

// ═════════════════ 탭 ═════════════════
const TABS = [
  ['me', '🏠 내 정보', tabMe],
  ['play', '⚔️ 대국·도전', tabPlay],
  ['puzzle', '🧩 퍼즐', tabPuzzle],
  ['games', '📚 기록·복기', tabGames],
  ['watch', '📺 TV·중계', tabWatch],
  ['people', '👥 사람', tabPeople],
  ['events', '🏆 대회·팀', tabEvents],
  ['study', '📖 스터디', tabStudy],
  ['analysis', '🔬 분석', tabAnalysis],
  ['api', '🛠 API 탐색기', tabApi],
];

export function initHub(opts) {
  ctx = { ...ctx, ...opts };
  const dlg = $('#dlg-hub');
  const nav = $('#hub-nav');
  nav.innerHTML = TABS.map(([k, label]) => `<button data-tab="${k}">${label}</button>`).join('');
  nav.onclick = (e) => { const k = e.target.closest('[data-tab]')?.dataset.tab; if (k) openTab(k); };
  $('#hub-close').onclick = () => dlg.close();
  dlg.addEventListener('close', () => { closeStreams(); viewer?.hide(); });
  viewer = new Viewer($('#hub-viewer'));
  viewer.hide();
  // 사용자 이름 링크는 어디서든 프로필로
  dlg.addEventListener('click', (e) => {
    const a = e.target.closest('[data-user]');
    if (a) { e.preventDefault(); openTab('people', a.dataset.user); }
    const g = e.target.closest('[data-game]');
    if (g) { e.preventDefault(); openGame(g.dataset.game); }
  });
}

export function openHub(tab = 'me', arg) {
  const dlg = $('#dlg-hub');
  if (!dlg.open) dlg.showModal();
  if (tab === 'game') { openTab('games'); openGame(arg); return; }
  openTab(tab, arg);
}

function openTab(k, arg) {
  closeStreams();
  puzzleSession++;
  $('#hub-nav').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === k));
  const t = TABS.find((x) => x[0] === k);
  main().scrollTop = 0;
  t[2](arg);
}

// 게임 하나 열기 (ID)
async function openGame(id) {
  const r = await L.api(`/game/export/${id}`, { accept: 'application/json', query: { pgnInJson: true, opening: true, accuracy: true, clocks: false } });
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const g = r.data;
  const me = ctx.me().toLowerCase();
  const orient = g.players?.black?.user?.id === me ? 'b' : 'w';
  const acc = (c) => (g.players?.[c]?.analysis ? ` · 정확도 ${g.players[c].analysis.accuracy ?? '?'}%` : '');
  viewer.load({
    pgn: g.pgn, orientation: orient,
    title: `${esc(PERF_KO[g.perf] || g.perf || '')} · ${esc(STATUS_KO[g.status] || g.status)}${g.winner ? ` · ${g.winner === 'white' ? '백' : '흑'} 승` : ''}${g.opening ? `<div class="muted small">${esc(g.opening.eco)} ${esc(g.opening.name)}</div>` : ''}`,
    players: { w: `${g.players?.white?.user?.name || 'AI ' + (g.players?.white?.aiLevel || '')} ${g.players?.white?.rating ? `(${g.players.white.rating})` : ''}${acc('white')}`, b: `${g.players?.black?.user?.name || 'AI ' + (g.players?.black?.aiLevel || '')} ${g.players?.black?.rating ? `(${g.players.black.rating})` : ''}${acc('black')}` },
    actions: [
      ...(can('preference:write') ? [['🔖 북마크', (b) => act(b, () => L.api(`/bookmark/${id}`, { method: 'POST', query: { v: 1 } }), '북마크했어요.')]] : []),
      ['💬 관전 채팅', async () => { const c = await L.api(`/api/game/${id}/chat`); viewer.setStatus(c.ok && c.data?.length ? c.data.slice(-15).map((x) => `<div><b>${esc(x.user)}</b>: ${esc(x.text)}</div>`).join('') : '<span class="muted">채팅이 없어요.</span>'); }],
      ['📥 PGN 저장', () => download(`${id}.pgn`, g.pgn)],
      ['↗ 리체스', () => window.open(`${LO}/${id}`, '_blank')],
    ],
  });
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ── 🏠 내 정보 ──
async function tabMe() {
  const box = setMain(`<h3>내 정보</h3><div id="me-prof"></div>
    <h4>진행 중인 게임</h4><div id="me-playing"></div>
    <h4>레이팅 변화</h4><div id="me-hist"></div>
    <h4>최근 활동</h4><div id="me-act"></div>
    ${can('preference:read') ? '<h4>계정 설정</h4><div id="me-pref"></div>' : ''}
    ${can('follow:read') ? '<h4>팔로우 중</h4><div id="me-follow"></div>' : ''}`);
  const prof = $('#me-prof', box);
  busy(prof);
  const r = await L.api('/api/account');
  if (!r.ok || !r.data) return fail(prof, r);
  const a = r.data;
  prof.innerHTML = `<div class="card"><div class="big">${a.title ? `<span class="title">${esc(a.title)}</span> ` : ''}${esc(a.username)}</div>
    <div class="muted">가입 ${fmtDay(a.createdAt)} · 총 ${a.count?.all ?? 0}판 (승 ${a.count?.win ?? 0} · 패 ${a.count?.loss ?? 0} · 무 ${a.count?.draw ?? 0}) · ${ext(a.url, '내 리체스 프로필 ↗')}</div>
    ${ratingsTable(a.perfs)}</div>`;
  // 진행 중
  L.api('/api/account/playing').then((p) => {
    const b = $('#me-playing', box);
    if (!p.ok) return fail(b, p);
    const list = p.data?.nowPlaying || [];
    b.innerHTML = list.length ? list.map((g) => `<div class="row-item"><span>${g.isMyTurn ? '🟢 내 차례' : '⏳ 상대 차례'} · vs ${userLink(g.opponent?.username || 'AI')} ${g.opponent?.rating ? `(${g.opponent.rating})` : ''} · ${esc(PERF_KO[g.perf] || g.speed)}</span>
      <button class="btn small" data-play="${esc(g.gameId)}">이 앱에서 두기</button> <a href="#" data-game="${esc(g.gameId)}">보기</a></div>`).join('') : '<p class="muted">진행 중인 게임이 없어요.</p>';
    b.querySelectorAll('[data-play]').forEach((x) => (x.onclick = () => { $('#dlg-hub').close(); ctx.onPlayGame(x.dataset.play); }));
  });
  // 레이팅 그래프
  L.api(`/api/user/${a.username}/rating-history`).then((h) => {
    const b = $('#me-hist', box);
    if (!h.ok) return fail(b, h);
    b.innerHTML = ratingChart(h.data || []);
  });
  // 활동
  L.api(`/api/user/${a.username}/activity`).then((h) => { const b = $('#me-act', box); if (!h.ok) return fail(b, h); b.innerHTML = activityHtml(h.data || []); });
  // 설정·이메일·키즈모드
  if (can('preference:read')) Promise.all([L.api('/api/account/preferences'), can('email:read') ? L.api('/api/account/email') : Promise.resolve({}), L.api('/api/account/kid')]).then(([pr, em, kid]) => {
    const b = $('#me-pref', box);
    const p = pr.data?.prefs || {};
    const yes = (v) => (v ? '켬' : '끔');
    b.innerHTML = `<div class="card small">
      <div>이메일: ${esc(em.data?.email || '(볼 수 없음)')}</div>
      <div>언어: ${esc(pr.data?.language || '?')} · 다크 모드: ${esc(p.dark ? '켬' : '끔')} · 기물 세트: ${esc(p.pieceSet || '?')} · 보드: ${esc(p.theme || '?')}</div>
      <div>이동 확인: ${esc(p.submitMove ?? '?')} · 자동 퀸: ${esc(p.autoQueen ?? '?')} · 무르기 허용: ${esc(p.takeback ?? '?')} · 소리: ${yes(p.soundSet !== 'silent')}</div>
      <div class="row">어린이 모드: <b>${kid.data?.kid ? '켜짐' : '꺼짐'}</b> ${can('preference:write') ? `<button class="btn small" id="kid-toggle">${kid.data?.kid ? '끄기' : '켜기'}</button>` : ''}</div>
      <div class="muted">자세한 설정 변경은 ${ext(`${LO}/account/preferences/display`, '리체스 설정 페이지 ↗')}에서 할 수 있어요.</div></div>`;
    if ($('#kid-toggle', b)) $('#kid-toggle', b).onclick = async (e) => {
      const on = !kid.data?.kid;
      if (!confirmAct(on ? '어린이 모드를 켤까요? 채팅·메시지 등이 제한돼요.' : '어린이 모드를 끌까요?')) return;
      await act(e.target, () => L.api('/api/account/kid', { method: 'POST', query: { v: on } }), on ? '어린이 모드를 켰어요.' : '어린이 모드를 껐어요.');
      tabMe();
    };
  });
  // 팔로우
  if (can('follow:read')) L.api('/api/rel/following', { accept: 'application/x-ndjson' }).then(async (f) => {
    const b = $('#me-follow', box);
    if (!f.ok) return fail(b, f);
    const list = (Array.isArray(f.data) ? f.data : []).slice(0, 100);
    if (!list.length) { b.innerHTML = '<p class="muted">팔로우한 사람이 없어요.</p>'; return; }
    const st = await L.api('/api/users/status', { query: { ids: list.map((u) => u.id).slice(0, 100).join(',') } });
    const on = new Map((st.data || []).map((s) => [s.id, s]));
    b.innerHTML = `<div class="chips">${list.map((u) => { const s = on.get(u.id); return `<span class="chip">${s?.online ? '🟢' : '⚪'}${s?.playing ? '♟' : ''} ${userLink(u.username)}</span>`; }).join('')}</div>`;
  });
}

function ratingChart(hist) {
  const series = arr(hist).filter((h) => h.points?.length > 1);
  if (!series.length) return '<p class="muted">레이팅 기록이 아직 없어요.</p>';
  const W = 560, H = 160;
  const all = series.flatMap((s) => s.points.map((p) => ({ t: Date.UTC(p[0], p[1], p[2]), r: p[3] })));
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t)) || t0 + 1;
  const r0 = Math.min(...all.map((p) => p.r)) - 20, r1 = Math.max(...all.map((p) => p.r)) + 20;
  const x = (t) => ((t - t0) / (t1 - t0 || 1)) * (W - 40) + 30, y = (r) => H - 15 - ((r - r0) / (r1 - r0 || 1)) * (H - 30);
  const colors = ['#1f6f4a', '#2f7fd1', '#e68a1f', '#d64541', '#7a4fbf', '#555'];
  const lines = series.map((s, i) => `<polyline fill="none" stroke="${colors[i % colors.length]}" stroke-width="2" points="${s.points.map((p) => `${x(Date.UTC(p[0], p[1], p[2])).toFixed(1)},${y(p[3]).toFixed(1)}`).join(' ')}"/>`).join('');
  const legend = series.map((s, i) => `<span style="color:${colors[i % colors.length]}">■ ${esc(s.name)} ${s.points[s.points.length - 1][3]}</span>`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart"><text x="2" y="12" class="ax">${r1}</text><text x="2" y="${H - 4}" class="ax">${r0}</text>${lines}</svg><div class="legend">${legend}</div>`;
}

function activityHtml(acts) {
  acts = arr(acts);
  if (!acts.length) return '<p class="muted">최근 활동이 없어요.</p>';
  return acts.slice(0, 7).map((a) => {
    const bits = [];
    for (const [k, v] of Object.entries(a.games || {})) bits.push(`${PERF_KO[k] || k} 승${v.win} 패${v.loss} 무${v.draw} (${v.rp?.before}→${v.rp?.after})`);
    if (a.puzzles) bits.push(`퍼즐 ${a.puzzles.score.win}개 성공 / ${a.puzzles.score.loss}개 실패`);
    if (a.storm) bits.push(`스톰 ${a.storm.score}점`);
    if (a.racer) bits.push(`레이서 ${a.racer.score}점`);
    if (a.follows?.in) bits.push(`새 팔로워 ${a.follows.in.ids?.length || 0}명`);
    if (a.tournaments) bits.push(`대회 ${a.tournaments.nb}회`);
    if (a.studies) bits.push(`스터디 ${a.studies.length}개`);
    if (a.correspondenceMoves) bits.push(`통신 대국 ${a.correspondenceMoves.nb}수`);
    return `<div class="row-item"><b>${fmtDay(a.interval?.start)}</b> ${esc(bits.join(' · ') || '활동')}</div>`;
  }).join('');
}

// ── ⚔️ 대국·도전 ──
const TC = [['300+3', '5+3 블리츠'], ['600+0', '10+0 래피드'], ['600+5', '10+5 래피드'], ['900+10', '15+10 래피드'], ['1800+0', '30+0 클래식'], ['1800+20', '30+20 클래식'], ['corr3', '통신 하루 3일'], ['unlimited', '시간 무제한']];
function tcForm(v) {
  if (v === 'unlimited') return {};
  if (v.startsWith('corr')) return { days: v.slice(4) };
  const [l, i] = v.split('+');
  return { 'clock.limit': l, 'clock.increment': i };
}
let seekStream = null;
async function tabPlay() {
  const box = setMain(`<h3>대국·도전</h3>
    <p class="note">사람과 두는 대국에서는 공정한 게임을 위해 선생님 코칭·힌트·승률 막대가 꺼져요. (리체스 규칙상 대국 중 엔진 도움은 금지예요)</p>
    <h4>받은 도전 / 보낸 도전</h4><div id="pl-ch"></div>
    <h4>친구에게 도전하기</h4>
    <div class="form">
      <input id="ch-user" placeholder="리체스 아이디">
      <select id="ch-tc">${TC.map(([v, t]) => `<option value="${v}" ${v === '900+10' ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select id="ch-color"><option value="random">색 무작위</option><option value="white">백</option><option value="black">흑</option></select>
      <label><input type="checkbox" id="ch-rated"> 레이팅 반영</label>
      <button class="btn primary" id="ch-send">도전 보내기</button>
    </div>
    <h4>상대 찾기 (아무나와 대국)</h4>
    <div class="form">
      <select id="sk-tc">${TC.filter(([v]) => !v.startsWith('corr') && v !== 'unlimited' && v !== '300+3').map(([v, t]) => `<option value="${v}" ${v === '900+10' ? 'selected' : ''}>${t}</option>`).join('')}<option value="corr3">통신 하루 3일</option></select>
      <label><input type="checkbox" id="sk-rated"> 레이팅 반영</label>
      <button class="btn primary" id="sk-go">${seekStream ? '찾기 취소' : '상대 찾기'}</button> <span id="sk-st">${seekStream ? '찾는 중…' : ''}</span>
    </div>
    <h4>링크로 초대하기 (오픈 도전)</h4>
    <div class="form"><select id="op-tc">${TC.map(([v, t]) => `<option value="${v}" ${v === '600+5' ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn" id="op-go">초대 링크 만들기</button></div>
    <div id="op-out"></div>
    <h4>퍼즐 레이스</h4>
    <div class="form">${can('racer:write') ? '<button class="btn" id="race-go">🏁 퍼즐 레이스 만들기</button> ' : ''}<input id="race-id" placeholder="레이스 ID로 결과 보기"><button class="btn" id="race-res">결과</button></div><div id="race-out"></div>
    <h4>온라인 봇 목록</h4><div id="pl-bots"></div>`);
  loadChallenges();
  $('#ch-send', box).onclick = async (e) => {
    const u = $('#ch-user', box).value.trim();
    if (!u) return ctx.toast('상대 아이디를 입력해 주세요.');
    const form = { ...tcForm($('#ch-tc', box).value), color: $('#ch-color', box).value, rated: $('#ch-rated', box).checked, keepAliveStream: undefined };
    const r = await act(e.target, () => L.api(`/api/challenge/${encodeURIComponent(u)}`, { method: 'POST', form }), `${u}님에게 도전을 보냈어요. 수락하면 바로 대국이 열려요.`);
    if (r.ok) loadChallenges();
  };
  $('#sk-go', box).onclick = () => {
    if (seekStream) { seekStream.close(); seekStream = null; tabPlay(); return; }
    const v = $('#sk-tc', box).value;
    const form = v.startsWith('corr') ? { days: v.slice(4) } : { time: +v.split('+')[0] / 60, increment: v.split('+')[1] };
    form.rated = $('#sk-rated', box).checked;
    $('#sk-st', box).textContent = '찾는 중… (상대가 나타나면 대국이 바로 열려요)';
    $('#sk-go', box).textContent = '찾기 취소';
    seekStream = L.stream('/api/board/seek', (j) => { if (j?.id) ctx.toast('통신 대국 상대 찾기를 등록했어요.'); }, {
      method: 'POST', form,
      onEnd: (r) => { seekStream = null; const st = $('#sk-st'); if (st) st.textContent = r.ok ? '' : `⚠️ ${r.error}`; const b = $('#sk-go'); if (b) b.textContent = '상대 찾기'; },
    });
  };
  $('#op-go', box).onclick = async (e) => {
    const r = await act(e.target, () => L.api('/api/challenge/open', { method: 'POST', form: { ...tcForm($('#op-tc', box).value), name: '체스 선생님 초대' } }), '초대 링크를 만들었어요.');
    if (r.ok) $('#op-out', box).innerHTML = `<div class="card small">친구에게 이 링크를 보내 주세요: <input class="copy" readonly value="${esc(r.data.url)}"> (백: ${ext(r.data.urlWhite, '백으로 참가')} · 흑: ${ext(r.data.urlBlack, '흑으로 참가')})</div>`;
  };
  if ($('#race-go', box)) $('#race-go', box).onclick = async (e) => {
    const r = await act(e.target, () => L.api('/api/racer', { method: 'POST' }), '레이스를 만들었어요.');
    if (r.ok) { $('#race-out', box).innerHTML = `<div class="card small">레이스 ID ${esc(r.data.id)} · ${ext(r.data.url, '레이스 참가 ↗')} (친구에게 링크를 공유하세요)</div>`; $('#race-id', box).value = r.data.id; }
  };
  $('#race-res', box).onclick = async () => {
    const r = await L.api(`/api/racer/${$('#race-id', box).value.trim()}`);
    $('#race-out', box).innerHTML = r.ok ? `<div class="card small">${(r.data.players || []).map((p) => `<div>${esc(p.name)}: ${p.score}점</div>`).join('') || '결과 없음'}</div>` : `<p class="err">${esc(r.error)}</p>`;
  };
  L.api('/api/bot/online', { query: { nb: 30 } }).then((r) => {
    const b = $('#pl-bots', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = `<div class="chips">${list.map((u) => `<span class="chip">🤖 ${userLink(u.username)} ${u.perfs?.blitz?.rating || ''}</span>`).join('')}</div><p class="muted small">봇 아이디를 위 '친구에게 도전하기'에 넣으면 봇과 둘 수 있어요.</p>`;
  });
}
async function loadChallenges() {
  const b = $('#pl-ch');
  if (!b) return;
  busy(b);
  const r = await L.api('/api/challenge');
  if (!r.ok) return fail(b, r);
  const row = (c, dir) => `<div class="row-item">${dir === 'in' ? `📩 ${userLink(c.challenger?.name)} (${c.challenger?.rating || '?'})` : `📤 ${userLink(c.destUser?.name || '누구나')}`} · ${esc(c.timeControl?.show || (c.timeControl?.type === 'unlimited' ? '무제한' : ''))} · ${c.rated ? '레이팅' : '친선'} · ${esc(PERF_KO[c.perf?.key] || c.speed || '')}
    ${dir === 'in' ? `<button class="btn small primary" data-acc="${c.id}">수락</button><button class="btn small" data-dec="${c.id}">거절</button>` : `<button class="btn small" data-can="${c.id}">취소</button>`}</div>`;
  const ins = r.data?.in || [], outs = r.data?.out || [];
  b.innerHTML = [...ins.map((c) => row(c, 'in')), ...outs.map((c) => row(c, 'out'))].join('') || '<p class="muted">도전이 없어요.</p>';
  b.querySelectorAll('[data-acc]').forEach((x) => (x.onclick = async () => { const r2 = await act(x, () => L.api(`/api/challenge/${x.dataset.acc}/accept`, { method: 'POST' }), '도전을 수락했어요!'); if (r2.ok) { $('#dlg-hub').close(); ctx.onPlayGame(x.dataset.acc); } }));
  b.querySelectorAll('[data-dec]').forEach((x) => (x.onclick = async () => { await act(x, () => L.api(`/api/challenge/${x.dataset.dec}/decline`, { method: 'POST', form: { reason: 'generic' } }), '거절했어요.'); loadChallenges(); }));
  b.querySelectorAll('[data-can]').forEach((x) => (x.onclick = async () => { await act(x, () => L.api(`/api/challenge/${x.dataset.can}/cancel`, { method: 'POST' }), '취소했어요.'); loadChallenges(); }));
}
export { loadChallenges };

// ── 🧩 퍼즐 ──
async function tabPuzzle() {
  const box = setMain(`<h3>퍼즐</h3>
    <div class="form">
      <button class="btn primary" id="pz-daily">📅 오늘의 퍼즐</button>
      <select id="pz-theme">${THEMES.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select id="pz-diff"><option value="easiest">아주 쉬움</option><option value="easier">쉬움</option><option value="normal" selected>보통</option><option value="harder">어려움</option><option value="hardest">아주 어려움</option></select>
      <button class="btn primary" id="pz-next">🧩 다른 퍼즐</button>
    </div>
    <div class="form"><button class="btn primary big" id="pz-main">🧩 메인 보드에서 퍼즐 풀기 (선생님과 함께)</button></div>
    <p class="note">아니면 여기 오른쪽 보드에서 바로 풀어도 돼요. 말을 클릭하거나 끌어서 풀면, 맞힐 때마다 다음 퍼즐이 자동으로 나와요. 주제·난이도를 바꾸면 그에 맞는 퍼즐로 바뀌어요.</p>
    <div class="form"><input id="pz-id" placeholder="퍼즐 ID"><button class="btn" id="pz-open">ID로 열기</button></div>
    <p class="muted small">주제별로 풀린 퍼즐 결과는 내 리체스 퍼즐 레이팅에 반영돼요. (오늘의 퍼즐·다시 보기는 연습용)</p>
    <h4>퍼즐 대시보드 (최근 30일)</h4><div id="pz-dash"></div>
    <h4>틀렸던 퍼즐 다시 풀기</h4><div id="pz-replay"></div>
    <h4>최근 퍼즐 기록</h4><div id="pz-act"></div>
    <h4>퍼즐 스톰 기록</h4><div id="pz-storm"></div>`);
  // 퍼즐 연속 풀기: 들어오면 바로 한 문제, 맞히면 자동으로 다음 문제
  const pzTok = ++puzzleSession;
  const alive = () => pzTok === puzzleSession && $('#dlg-hub').open;
  let streak = 0, solved = 0, tried = 0;
  const score = () => `<span class="muted small">이번에 ${tried}문제 중 ${solved}개 정답 · 연속 ${streak}개</span>`;
  const play = (j, angle) => {
    if (!j?.puzzle) return ctx.toast('퍼즐을 불러오지 못했어요.');
    viewer.startPuzzle({ ...j.puzzle, pgn: j.game.pgn }, {
      onDone: async (win) => {
        tried++;
        if (win && !viewer.puzzle?.failed) { solved++; streak++; } else streak = 0;
        let ratingTxt = '';
        if (angle) {
          const r = await L.api(`/api/puzzle/batch/${angle}`, { method: 'POST', json: { solutions: [{ id: j.puzzle.id, win, rated: true }] } });
          const g = r.data?.glicko;
          const rd = r.data?.rounds?.[0];
          if (r.ok) ratingTxt = `${rd?.ratingDiff != null ? ` 퍼즐 레이팅 ${rd.ratingDiff >= 0 ? '+' : ''}${rd.ratingDiff}` : ''}${g ? ` → ${Math.round(g.rating)}` : ''}`;
        }
        if (!alive()) return;
        viewer.setActions([['🧩 다음 퍼즐 ▶', () => nextPuzzle()], ['↗ 리체스에서 보기', () => window.open(`${LO}/training/${j.puzzle.id}`, '_blank')]]);
        if (win) {
          // 맞히면 2초 뒤 자동으로 다음 문제
          viewer.setStatus(`<span class="good">🎉 정답!</span>${ratingTxt} · 2초 뒤 다음 퍼즐… <a href="#" id="pz-stop">멈추기</a><br>${score()}`);
          const id = j.puzzle.id;
          const timer = setTimeout(() => { if (alive() && viewer.puzzle?.id === id) nextPuzzle(); }, 2000);
          $('#pz-stop')?.addEventListener('click', (e) => { e.preventDefault(); clearTimeout(timer); viewer.setStatus(`<span class="good">🎉 정답!</span>${ratingTxt} · 멈췄어요. '다음 퍼즐 ▶'을 누르면 이어서 풀어요.<br>${score()}`); });
        } else {
          viewer.setStatus(`<span class="bad">이번엔 놓쳤어요.</span>${ratingTxt} ◀ ▶로 정답 수순을 살펴본 뒤 '다음 퍼즐 ▶'을 눌러요.<br>${score()}`);
        }
      },
    });
  };
  // 문제를 한 번에 여러 개 받아 두고 하나씩 꺼냄
  let queue = [], qKey = '';
  const nextPuzzle = async () => {
    if (!alive()) return;
    const angle = $('#pz-theme')?.value || 'mix';
    const diff = $('#pz-diff')?.value || 'normal';
    const key = `${angle}|${diff}`;
    if (key !== qKey) { queue = []; qKey = key; }
    if (!queue.length) {
      viewer.setStatus?.('다음 퍼즐을 불러오는 중…');
      const r = await L.api(`/api/puzzle/batch/${angle}`, { query: { nb: 10, difficulty: diff } });
      queue = r.ok ? (r.data?.puzzles || []) : [];
      if (!queue.length) {
        const r2 = await L.api('/api/puzzle/next', { query: { angle, difficulty: diff } });
        if (!alive()) return;
        return r2.ok ? play(r2.data, null) : ctx.toast(`⚠️ 퍼즐을 불러오지 못했어요: ${r2.error || r.error}`);
      }
    }
    if (!alive()) return;
    play(queue.shift(), angle);
  };
  $('#pz-main', box).onclick = () => { puzzleSession++; viewer.hide(); $('#dlg-hub').close(); ctx.onPuzzles(); };
  $('#pz-daily', box).onclick = async () => { const r = await L.api('/api/puzzle/daily'); r.ok ? play(r.data, null) : ctx.toast(`⚠️ ${r.error}`); };
  $('#pz-next', box).onclick = () => nextPuzzle();
  // 주제·난이도를 바꾸면 바로 새 문제
  $('#pz-theme', box).onchange = () => nextPuzzle();
  $('#pz-diff', box).onchange = () => nextPuzzle();
  nextPuzzle(); // 퍼즐 탭을 열면 바로 시작
  $('#pz-open', box).onclick = async () => { const r = await L.api(`/api/puzzle/${$('#pz-id', box).value.trim()}`); r.ok ? play(r.data, null) : ctx.toast(`⚠️ ${r.error}`); };

  (async () => {
    // 최근 30일에 푼 퍼즐이 없으면 리체스가 404를 돌려줌 → 90일로 한 번 더
    let r = await L.api('/api/puzzle/dashboard/30');
    let days = 30;
    if (r.status === 404) { r = await L.api('/api/puzzle/dashboard/90'); days = 90; }
    return { r, days };
  })().then(({ r, days }) => {
    const b = $('#pz-dash', box);
    if (r.status === 404) { b.innerHTML = '<p class="muted">최근 90일 동안 푼 퍼즐이 없어서 대시보드가 비어 있어요. 퍼즐을 몇 개 풀면 약점 주제가 여기 나와요.</p>'; return; }
    if (!r.ok) return fail(b, r);
    if (days !== 30) b.previousElementSibling && (b.previousElementSibling.textContent = `퍼즐 대시보드 (최근 ${days}일)`);
    const g = r.data?.global || {};
    const th = Object.entries(r.data?.themes || {}).map(([k, v]) => ({ k, ...v.results, name: v.theme })).sort((a, b) => a.performance - b.performance);
    b.innerHTML = `<div class="card small">전체 ${g.nb || 0}개 · 성공 ${g.firstWins || 0} · 실패 ${(g.nb || 0) - (g.firstWins || 0) - (g.replayWins || 0)} · 퍼포먼스 ${g.performance || '-'}</div>
      ${th.length ? `<table class="tbl"><tr><th>주제</th><th>푼 수</th><th>성공률</th><th>퍼포먼스</th></tr>${th.slice(0, 12).map((t) => `<tr><td>${esc(THEMES.find((x) => x[0] === t.k)?.[1] || t.name || t.k)}</td><td>${t.nb}</td><td>${t.nb ? Math.round((t.firstWins / t.nb) * 100) : 0}%</td><td>${t.performance}</td></tr>`).join('')}</table><p class="muted small">퍼포먼스가 낮은 주제가 약점이에요. 위에서 그 주제를 골라 연습해 보세요.</p>` : ''}`;
  });
  L.api('/api/puzzle/replay/30/mix').then((r) => {
    const b = $('#pz-replay', box);
    if (!r.ok) { b.innerHTML = '<p class="muted">다시 풀 퍼즐이 없어요.</p>'; return; }
    const ids = r.data?.replay?.remaining || [];
    b.innerHTML = ids.length ? `<div class="chips">${ids.slice(0, 30).map((id) => `<button class="chip btn small" data-pz="${id}">${id}</button>`).join('')}</div>` : '<p class="muted">다시 풀 퍼즐이 없어요. 잘하고 있어요!</p>';
    b.querySelectorAll('[data-pz]').forEach((x) => (x.onclick = async () => { const p = await L.api(`/api/puzzle/${x.dataset.pz}`); if (p.ok) play(p.data, null); }));
  });
  L.api('/api/puzzle/activity', { query: { max: 20 }, accept: 'application/x-ndjson' }).then((r) => {
    const b = $('#pz-act', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.length ? list.map((a) => `<div class="row-item">${a.win ? '✅' : '❌'} ${fmtDate(a.date)} · 퍼즐 ${a.puzzle?.id} (${a.puzzle?.rating}) <button class="btn small" data-pz="${a.puzzle?.id}">다시 보기</button></div>`).join('') : '<p class="muted">기록이 없어요.</p>';
    b.querySelectorAll('[data-pz]').forEach((x) => (x.onclick = async () => { const p = await L.api(`/api/puzzle/${x.dataset.pz}`); if (p.ok) play(p.data, null); }));
  });
  L.api(`/api/storm/dashboard/${ctx.me()}`, { query: { days: 30 } }).then((r) => {
    const b = $('#pz-storm', box);
    if (!r.ok) return fail(b, r);
    const h = r.data?.high || {};
    b.innerHTML = `<div class="card small">최고 기록 — 전체 ${h.allTime ?? 0} · 이번 달 ${h.month ?? 0} · 이번 주 ${h.week ?? 0} · 오늘 ${h.day ?? 0} · ${ext(`${LO}/storm`, '스톰 하러 가기 ↗')}</div>`;
  });
}

// ── 📚 기록·복기 ──
async function tabGames(user) {
  const who = user || ctx.me();
  const box = setMain(`<h3>${esc(who)}의 게임 기록</h3>
    <div class="form">
      <select id="gm-perf"><option value="">모든 종류</option>${['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'chess960'].map((k) => `<option value="${k}">${PERF_KO[k]}</option>`).join('')}</select>
      <select id="gm-max"><option>20</option><option>50</option><option>100</option></select>
      <input id="gm-vs" placeholder="상대 아이디(선택)">
      <button class="btn primary" id="gm-load">불러오기</button>
      <button class="btn" id="gm-imports">가져온 게임</button>
      <button class="btn" id="gm-bm">🔖 북마크</button>
    </div>
    <div class="form"><input id="gm-id" placeholder="게임 ID 또는 리체스 게임 주소"><button class="btn" id="gm-open">열기</button>
      <input id="gm-ct" placeholder="상대 아이디"><button class="btn" id="gm-ctb">상대 전적</button></div>
    <div id="gm-ctout"></div>
    <div id="gm-list"></div>`);
  const list = $('#gm-list', box);
  const render = (games) => {
    if (!games.length) { list.innerHTML = '<p class="muted">게임이 없어요.</p>'; return; }
    list.innerHTML = games.map((g) => {
      const w = g.players?.white, b = g.players?.black;
      const nm = (p) => p?.user?.name || (p?.aiLevel ? `AI Lv${p.aiLevel}` : '?');
      const mine = w?.user?.id === who.toLowerCase() ? 'white' : 'black';
      const res = !g.winner ? '½' : g.winner === mine ? '승' : '패';
      return `<div class="row-item game"><span class="res ${res === '승' ? 'good' : res === '패' ? 'bad' : ''}">${res}</span>
        <span>${esc(nm(w))} ${w?.rating ? `(${w.rating})` : ''} vs ${esc(nm(b))} ${b?.rating ? `(${b.rating})` : ''}</span>
        <span class="muted small">${esc(PERF_KO[g.perf] || g.perf || '')} · ${esc(STATUS_KO[g.status] || g.status)} · ${fmtDay(g.createdAt)}${g.opening ? ` · ${esc(g.opening.name)}` : ''}${g.players?.[mine]?.analysis?.accuracy ? ` · 정확도 ${g.players[mine].analysis.accuracy}%` : ''}</span>
        <a href="#" data-game="${esc(g.id)}">복기 ▶</a></div>`;
    }).join('');
  };
  $('#gm-load', box).onclick = async () => {
    busy(list);
    const r = await L.api(`/api/games/user/${who}`, { accept: 'application/x-ndjson', query: { max: $('#gm-max', box).value, perfType: $('#gm-perf', box).value, vs: $('#gm-vs', box).value.trim(), opening: true, accuracy: true, moves: false } });
    r.ok ? render(Array.isArray(r.data) ? r.data : []) : fail(list, r);
  };
  $('#gm-imports', box).onclick = async () => {
    busy(list);
    const r = await L.api('/api/games/export/imports');
    if (!r.ok) return fail(list, r);
    const pgns = L.splitPgn(r.text);
    list.innerHTML = pgns.length ? pgns.slice(0, 100).map((p, i) => { const h = Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]])); return `<div class="row-item">${esc(h.White)} vs ${esc(h.Black)} · ${esc(h.Result)} · ${esc(h.Date)} <a href="#" data-pgn="${i}">복기 ▶</a></div>`; }).join('') : '<p class="muted">가져온 게임이 없어요.</p>';
    list.querySelectorAll('[data-pgn]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.pgn], goEnd: false }); }));
  };
  $('#gm-bm', box).onclick = async () => {
    busy(list);
    const r = await L.api('/api/games/export/bookmarks', { accept: 'application/x-ndjson', query: { max: 50, opening: true } });
    r.ok ? render(Array.isArray(r.data) ? r.data : r.data ? [r.data] : []) : fail(list, r);
  };
  $('#gm-open', box).onclick = () => { const v = $('#gm-id', box).value.trim(); const id = (v.match(/lichess\.org\/(\w{8})/) || [])[1] || v.slice(0, 8); if (id) openGame(id); };
  $('#gm-ctb', box).onclick = async () => {
    const o = $('#gm-ct', box).value.trim();
    const r = await L.api(`/api/crosstable/${who}/${o}`, { query: { matchup: true } });
    $('#gm-ctout', box).innerHTML = r.ok ? `<div class="card small">${Object.entries(r.data.users || {}).map(([u, s]) => `${esc(u)} ${s}`).join(' : ')} (총 ${r.data.nbGames}판)</div>` : `<p class="err">${esc(r.error)}</p>`;
  };
  $('#gm-load', box).click();
}

// ── 📺 TV·중계 ──
async function tabWatch() {
  const box = setMain(`<h3>TV·중계</h3>
    <h4>리체스 TV</h4><div id="w-tv"></div>
    <h4>체스 중계 (대회)</h4><div id="w-bc"></div>
    <h4>지금 방송 중인 스트리머</h4><div id="w-str"></div>
    <h4>특정 사람의 현재 게임 보기</h4>
    <div class="form"><input id="w-user" placeholder="리체스 아이디"><button class="btn" id="w-cur">현재 게임 관전</button></div>`);
  L.api('/api/tv/channels').then((r) => {
    const b = $('#w-tv', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = `<div class="chips">${Object.entries(r.data || {}).map(([k, c]) => `<button class="chip btn small" data-ch="${esc(k)}">📺 ${esc(PERF_KO[k[0].toLowerCase() + k.slice(1)] || k)} · ${esc(c.user?.name)} (${c.rating})</button>`).join('')}</div>`;
    b.querySelectorAll('[data-ch]').forEach((x) => (x.onclick = () => watchTv(x.dataset.ch)));
  });
  L.api('/api/broadcast/top').then((r) => {
    const b = $('#w-bc', box);
    if (!r.ok) return fail(b, r);
    const items = [...(r.data?.active || []).map((x) => ({ ...x, live: true })), ...(r.data?.upcoming || []), ...((r.data?.past?.currentPageResults) || []).slice(0, 10)];
    b.innerHTML = items.map((x) => `<div class="row-item">${x.live ? '🔴 ' : ''}<b>${esc(x.tour?.name)}</b> <span class="muted small">${esc(x.round?.name || '')} ${x.round?.startsAt ? fmtDate(x.round.startsAt) : ''}</span> <button class="btn small" data-tour="${esc(x.tour?.id)}">경기 보기</button></div>`).join('') || '<p class="muted">중계가 없어요.</p>';
    b.querySelectorAll('[data-tour]').forEach((x) => (x.onclick = () => openTour(x.dataset.tour)));
  });
  L.api('/api/streamer/live').then((r) => {
    const b = $('#w-str', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.length ? list.slice(0, 30).map((s) => `<div class="row-item">🎥 ${userLink(s.name)} ${s.title ? `<span class="title">${esc(s.title)}</span>` : ''} <span class="muted small">${esc(s.stream?.status || '')}</span> ${s.stream?.service ? ext(s.stream.service === 'twitch' ? `https://twitch.tv/${s.streamer?.twitch?.split('/').pop() || ''}` : (s.streamer?.youTube || `${LO}/streamer/${s.id}`), '방송 보기 ↗') : ''}</div>`).join('') : '<p class="muted">지금 방송 중인 스트리머가 없어요.</p>';
  });
  $('#w-cur', box).onclick = () => watchUser($('#w-user', box).value.trim());
}

function watchTv(channel) {
  closeStreams();
  viewer.load({ fen: undefined, title: `📺 리체스 TV · ${esc(channel)}`, actions: [['⏹ 그만 보기', () => { closeStreams(); viewer.setStatus('중지했어요.'); }]] });
  let secs = {};
  let lastAt = Date.now();
  const tick = () => {
    const el2 = (s) => (s == null ? '' : `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`);
    const turn = viewer.fens[viewer.fens.length - 1]?.split(' ')[1];
    const pass = (Date.now() - lastAt) / 1000;
    viewer.renderPlayers({ w: el2(secs.w - (turn === 'w' ? pass : 0)), b: el2(secs.b - (turn === 'b' ? pass : 0)) });
  };
  const path = `/api/tv/${channel}/feed`;
  track(L.stream(path, (m) => {
    if (m.t === 'featured') {
      const d = m.d;
      const p = (c) => d.players.find((x) => x.color === c);
      viewer.stopLive();
      viewer.clear();
      viewer.fens = [d.fen.split(' ').length >= 4 ? d.fen : `${d.fen} w - - 0 1`];
      viewer.players = { w: `${p('white').user?.title ? p('white').user.title + ' ' : ''}${p('white').user?.name} (${p('white').rating})`, b: `${p('black').user?.title ? p('black').user.title + ' ' : ''}${p('black').user?.name} (${p('black').rating})` };
      viewer.board.setOrientation(d.orientation === 'black' ? 'b' : 'w');
      secs = { w: p('white').seconds, b: p('black').seconds };
      lastAt = Date.now();
      viewer.go(0);
      viewer.setStatus(`<a href="#" data-game="${esc(d.id)}">이 게임 기보 열기</a> · ${ext(`${LO}/${d.id}`)}`);
      clearInterval(viewer.clockTimer);
      viewer.clockTimer = setInterval(tick, 500);
    } else if (m.t === 'fen') {
      secs = { w: m.d.wc, b: m.d.bc };
      lastAt = Date.now();
      viewer.setLive(m.d.fen, m.d.lm);
    }
  }, { onEnd: (r) => { if (!r.ok) viewer.setStatus(`⚠️ ${esc(r.error)}`); } }));
}

async function watchUser(u) {
  if (!u) return;
  const r = await L.api(`/api/user/${u}/current-game`, { accept: 'application/json', query: { pgnInJson: true } });
  if (!r.ok) return ctx.toast(`⚠️ ${r.error === 'HTTP 404' ? '지금 두고 있는 게임이 없어요.' : r.error}`);
  watchGame(r.data.id);
}

function watchGame(id) {
  closeStreams();
  viewer.load({ title: `👀 관전 중 · ${esc(id)} <span class="muted small">(부정 방지를 위해 3수 늦게 보여요)</span>`, actions: [['⏹ 그만 보기', () => closeStreams()], ['↗ 리체스', () => window.open(`${LO}/${id}`, '_blank')]] });
  track(L.stream(`/api/stream/game/${id}`, (m) => {
    if (m.id && m.players) {
      viewer.players = { w: `${m.players.white?.user?.name || 'AI'} (${m.players.white?.rating || ''})`, b: `${m.players.black?.user?.name || 'AI'} (${m.players.black?.rating || ''})` };
      if (m.initialFen && m.initialFen !== 'startpos' && viewer.moves.length === 0) viewer.fens = [m.initialFen];
      if (m.fen) viewer.setLive(m.fen, m.lastMove);
      if (m.status?.name && m.status.name !== 'started') viewer.setStatus(`게임 끝: ${esc(STATUS_KO[m.status.name] || m.status.name)}`);
    } else if (m.fen) viewer.setLive(m.fen, m.lm);
  }));
}

async function openTour(tourId) {
  const r = await L.api(`/api/broadcast/${tourId}`);
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const t = r.data;
  const box = setMain(`<h3>${esc(t.tour?.name)}</h3><p class="muted small">${esc(t.tour?.info?.format || '')} ${esc(t.tour?.info?.location || '')}</p>
    <div class="form"><button class="btn" id="bc-back">← 중계 목록</button><button class="btn" id="bc-players">선수 명단</button></div>
    <div id="bc-rounds">${(t.rounds || []).map((rd) => `<div class="row-item">${rd.ongoing ? '🔴' : rd.finished ? '✔' : '⏳'} ${esc(rd.name)} <span class="muted small">${rd.startsAt ? fmtDate(rd.startsAt) : ''}</span> <button class="btn small" data-round="${esc(rd.id)}" data-live="${rd.ongoing ? 1 : 0}">경기 목록</button></div>`).join('')}</div>
    <div id="bc-games"></div>`);
  $('#bc-back', box).onclick = () => openTab('watch');
  $('#bc-players', box).onclick = async () => {
    const p = await L.api(`/broadcast/${tourId}/players`);
    $('#bc-games', box).innerHTML = p.ok ? `<table class="tbl"><tr><th>선수</th><th>레이팅</th><th>점수</th><th>판수</th></tr>${arr(p.data).map((x) => `<tr><td>${esc(x.title || '')} ${esc(x.name)}</td><td>${x.rating || ''}</td><td>${x.score ?? ''}</td><td>${x.played ?? ''}</td></tr>`).join('')}</table>` : `<p class="err">${esc(p.error)}</p>`;
  };
  box.querySelectorAll('[data-round]').forEach((x) => (x.onclick = () => openRound(x.dataset.round, x.dataset.live === '1')));
}
async function openRound(roundId, live) {
  const b = $('#bc-games');
  busy(b);
  const r = await L.api(`/api/broadcast/round/${roundId}.pgn`);
  if (!r.ok) return fail(b, r);
  const pgns = L.splitPgn(r.text);
  const head = (p) => Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]]));
  b.innerHTML = `<h4>경기 ${pgns.length}개 ${live ? '<button class="btn small" id="bc-refresh">🔄 최신 수 받기</button>' : ''}</h4>` + pgns.map((p, i) => { const h = head(p); return `<div class="row-item">${esc(h.White)} ${h.WhiteElo ? `(${h.WhiteElo})` : ''} – ${esc(h.Black)} ${h.BlackElo ? `(${h.BlackElo})` : ''} · <b>${esc(h.Result)}</b> <a href="#" data-i="${i}">보기 ▶</a></div>`; }).join('');
  b.querySelectorAll('[data-i]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.i] }); }));
  $('#bc-refresh', b)?.addEventListener('click', () => openRound(roundId, live));
}

// ── 👥 사람 ──
async function tabPeople(user) {
  const box = setMain(`<h3>사람</h3>
    <div class="form"><input id="pp-q" placeholder="리체스 아이디 검색" autocomplete="off" value="${esc(user || '')}"><button class="btn primary" id="pp-go">보기</button></div>
    <div id="pp-ac" class="chips"></div>
    <div id="pp-user"></div>
    <h4>순위표 (종류별 상위 10명)</h4><div id="pp-top"></div>
    <h4>FIDE 선수 검색</h4>
    <div class="form"><input id="fide-q" placeholder="이름 (예: Carlsen)"><button class="btn" id="fide-go">검색</button></div><div id="fide-out"></div>`);
  let t;
  $('#pp-q', box).oninput = (e) => {
    clearTimeout(t);
    const q = e.target.value.trim();
    if (q.length < 3) { $('#pp-ac', box).innerHTML = ''; return; }
    t = setTimeout(async () => {
      const r = await L.api('/api/player/autocomplete', { query: { term: q, object: true } });
      $('#pp-ac', box).innerHTML = (r.data?.result || []).slice(0, 12).map((u) => `<span class="chip">${u.online ? '🟢' : '⚪'} ${userLink(u.name)}</span>`).join('');
    }, 300);
  };
  $('#pp-go', box).onclick = () => showUser($('#pp-q', box).value.trim());
  if (user) showUser(user);
  L.api('/api/player').then((r) => {
    const b = $('#pp-top', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = `<div class="tops">${Object.entries(r.data || {}).filter(([, list]) => Array.isArray(list)).map(([k, list]) => `<div class="card small"><b>${esc(PERF_KO[k] || k)}</b>${list.slice(0, 10).map((u, i) => `<div>${i + 1}. ${u.title ? `<span class="title">${esc(u.title)}</span> ` : ''}${userLink(u.username)} ${u.perfs?.[k]?.rating || ''}</div>`).join('')}</div>`).join('')}</div>`;
  });
  $('#fide-go', box).onclick = async () => {
    const out = $('#fide-out', box);
    busy(out);
    const r = await L.api('/api/fide/player', { query: { q: $('#fide-q', box).value.trim() } });
    if (!r.ok) return fail(out, r);
    out.innerHTML = (r.data || []).slice(0, 30).map((p) => `<div class="row-item">${p.title ? `<span class="title">${esc(p.title)}</span> ` : ''}<b>${esc(p.name)}</b> ${esc(p.federation || '')} · 스탠다드 ${p.standard || '-'} · 래피드 ${p.rapid || '-'} · 블리츠 ${p.blitz || '-'} <button class="btn small" data-fide="${p.id}">레이팅 변화</button></div>`).join('') || '<p class="muted">결과가 없어요.</p>';
    out.querySelectorAll('[data-fide]').forEach((x) => (x.onclick = async () => {
      const h = await L.api(`/api/fide/player/${x.dataset.fide}/ratings`);
      const pts = h.data?.standard || h.data?.ratings || [];
      x.insertAdjacentHTML('afterend', `<div class="muted small">${h.ok ? esc(JSON.stringify(h.data).slice(0, 400)) : esc(h.error)}</div>`);
      x.remove();
      void pts;
    }));
  };
}

async function showUser(u) {
  if (!u) return;
  const b = $('#pp-user');
  busy(b);
  const r = await L.api(`/api/user/${u}`, { query: { trophies: true, profile: true, rank: true } });
  if (!r.ok) return fail(b, r);
  const d = r.data;
  const me = ctx.me().toLowerCase() === d.id;
  b.innerHTML = `<div class="card">
    <div class="big">${d.title ? `<span class="title">${esc(d.title)}</span> ` : ''}${esc(d.username)} ${d.online ? '🟢' : ''} ${d.patron ? '💎' : ''}</div>
    <div class="muted small">${esc(d.profile?.flag || '')} ${esc(d.profile?.location || '')} · 가입 ${fmtDay(d.createdAt)} · 마지막 접속 ${fmtDate(d.seenAt)} · 총 ${d.count?.all ?? 0}판 ${d.disabled ? '· (비활성 계정)' : ''}${d.tosViolation ? '· ⚠️ 이용약관 위반 표시' : ''}</div>
    ${d.profile?.bio ? `<p>${esc(d.profile.bio)}</p>` : ''}
    ${ratingsTable(d.perfs)}
    <div class="form wrap">
      ${me ? '' : `${can('follow:write') ? `<button class="btn small" id="u-follow">${d.following ? '언팔로우' : '팔로우'}</button>
      <button class="btn small" id="u-block">${d.blocking ? '차단 해제' : '차단'}</button>` : ''}
      ${can('msg:write') ? '<button class="btn small" id="u-msg">✉️ 메시지</button>' : ''}
      <button class="btn small" id="u-ch">⚔️ 도전</button>`}
      <button class="btn small" id="u-games">📚 기보</button>
      <button class="btn small" id="u-watch">👀 현재 게임</button>
      ${can('note:write') ? '<button class="btn small" id="u-note">📝 메모</button>' : ''}
      <button class="btn small" id="u-teams">팀</button>
      <button class="btn small" id="u-tours">대회 기록</button>
      <button class="btn small" id="u-studies">스터디</button>
      ${ext(d.url)}
    </div>
    <div id="u-extra"></div>
    <h4>레이팅 변화</h4><div id="u-hist"></div>
    <h4>종류별 상세</h4><div class="form"><select id="u-perf">${Object.keys(d.perfs || {}).map((k) => `<option value="${k}">${PERF_KO[k] || k}</option>`).join('')}</select><button class="btn small" id="u-perfgo">보기</button></div><div id="u-perfout"></div>
    <h4>최근 활동</h4><div id="u-act"></div></div>`;
  const extra = $('#u-extra', b);
  const q = (id) => $(id, b);
  q('#u-follow')?.addEventListener('click', async (e) => { await act(e.target, () => L.api(`/api/rel/${d.following ? 'unfollow' : 'follow'}/${d.id}`, { method: 'POST' }), d.following ? '언팔로우했어요.' : '팔로우했어요.'); showUser(u); });
  q('#u-block')?.addEventListener('click', async (e) => { if (!confirmAct(d.blocking ? '차단을 풀까요?' : `${d.username}님을 차단할까요?`)) return; await act(e.target, () => L.api(`/api/rel/${d.blocking ? 'unblock' : 'block'}/${d.id}`, { method: 'POST' })); showUser(u); });
  q('#u-msg')?.addEventListener('click', () => {
    extra.innerHTML = `<div class="form"><textarea id="u-msgt" rows="3" placeholder="${esc(d.username)}님에게 보낼 메시지"></textarea><button class="btn primary small" id="u-msgs">보내기</button></div>`;
    $('#u-msgs', extra).onclick = async (e) => {
      const text = $('#u-msgt', extra).value.trim();
      if (!text) return;
      if (!confirmAct(`${d.username}님에게 이 메시지를 보낼까요?\n\n${text}`)) return;
      const r2 = await act(e.target, () => L.api(`/inbox/${d.id}`, { method: 'POST', form: { text } }), '메시지를 보냈어요.');
      if (r2.ok) extra.innerHTML = '';
    };
  });
  q('#u-ch')?.addEventListener('click', () => { openTab('play'); setTimeout(() => { const i = $('#ch-user'); if (i) i.value = d.username; }, 0); });
  q('#u-games').onclick = () => openTab('games', d.username);
  q('#u-watch').onclick = () => watchUser(d.id);
  if (q('#u-note')) q('#u-note').onclick = async () => {
    const n = await L.api(`/api/user/${d.id}/note`);
    extra.innerHTML = `<div class="card small">${(Array.isArray(n.data) ? n.data : []).map((x) => `<div>${fmtDay(x.date)}: ${esc(x.text)}</div>`).join('') || '<span class="muted">메모가 없어요. (나만 볼 수 있어요)</span>'}
      <div class="form"><input id="u-notet" placeholder="새 메모"><button class="btn small" id="u-notes">저장</button></div></div>`;
    $('#u-notes', extra).onclick = async (e) => { const text = $('#u-notet', extra).value.trim(); if (text) { await act(e.target, () => L.api(`/api/user/${d.id}/note`, { method: 'POST', form: { text } }), '메모를 저장했어요.'); q('#u-note').click(); } };
  };
  q('#u-teams').onclick = async () => { const t = await L.api(`/api/team/of/${d.id}`); extra.innerHTML = t.ok ? arr(t.data).map((x) => `<div class="row-item">👥 <a href="#" data-team="${esc(x.id)}">${esc(x.name)}</a> · ${x.nbMembers}명</div>`).join('') || '<p class="muted">팀이 없어요.</p>' : `<p class="err">${esc(t.error)}</p>`; bindTeams(extra); };
  q('#u-tours').onclick = async () => { const t = await L.api(`/api/user/${d.id}/tournament/played`, { query: { nb: 20 }, accept: 'application/x-ndjson' }); extra.innerHTML = t.ok ? (Array.isArray(t.data) ? t.data : []).map((x) => `<div class="row-item">🏆 ${esc(x.tournament?.fullName)} · ${x.player?.rank ? `${x.player.rank}위` : ''} ${x.player?.score != null ? `${x.player.score}점` : ''} · ${fmtDay(x.tournament?.startsAt)}</div>`).join('') || '<p class="muted">기록이 없어요.</p>' : `<p class="err">${esc(t.error)}</p>`; };
  q('#u-studies').onclick = () => openTab('study', d.id);
  L.api(`/api/user/${d.id}/rating-history`).then((h) => { const x = q('#u-hist'); if (x) x.innerHTML = h.ok ? ratingChart(h.data || []) : ''; });
  L.api(`/api/user/${d.id}/activity`).then((h) => { const x = q('#u-act'); if (x) x.innerHTML = h.ok ? activityHtml(h.data || []) : ''; });
  q('#u-perfgo').onclick = async () => {
    const p = await L.api(`/api/user/${d.id}/perf/${q('#u-perf').value}`);
    const o = q('#u-perfout');
    if (!p.ok) return fail(o, p);
    const s = p.data.stat || {}, c = s.count || {};
    o.innerHTML = `<div class="card small">레이팅 ${Math.round(p.data.perf?.glicko?.rating || 0)} ${p.data.rank ? `· 전체 ${p.data.rank}위` : ''} ${p.data.percentile != null ? `· 상위 ${(100 - p.data.percentile).toFixed(1)}%` : ''}
      <div>전적: ${c.all || 0}판 · 승 ${c.win || 0} · 패 ${c.loss || 0} · 무 ${c.draw || 0} · 레이팅전 ${c.rated || 0} · 기권승 ${c.berserk ?? '-'}</div>
      <div>최고 레이팅: ${s.highest?.int || '-'} (${fmtDay(Date.parse(s.highest?.at))}) · 최저: ${s.lowest?.int || '-'}</div>
      <div>최고 연승: ${s.resultStreak?.win?.max?.v ?? '-'} · 최다 연패: ${s.resultStreak?.loss?.max?.v ?? '-'}</div>
      ${(s.bestWins?.results || []).length ? `<div>최고의 승리: ${s.bestWins.results.slice(0, 5).map((w) => `${esc(w.opId?.name)} (${w.opRating})`).join(', ')}</div>` : ''}</div>`;
  };
}

// ── 🏆 대회·팀 ──
function bindTeams(root) { root.querySelectorAll('[data-team]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); showTeam(a.dataset.team); })); }
async function tabEvents() {
  const box = setMain(`<h3>대회·팀·동시대국</h3>
    <h4>아레나 대회</h4><div id="ev-arena"></div>
    <h4>스위스 대회 열기</h4><div class="form"><input id="sw-id" placeholder="스위스 대회 ID"><button class="btn" id="sw-go">보기</button></div><div id="sw-out"></div>
    <h4>동시대국</h4><div id="ev-simul"></div>
    <h4>내 팀</h4><div id="ev-myteams"></div>
    <h4>팀 찾기</h4><div class="form"><input id="tm-q" placeholder="팀 이름"><button class="btn" id="tm-go">검색</button><button class="btn" id="tm-pop">인기 팀</button></div><div id="tm-out"></div>
    ${can('team:read') ? '<h4>팀 소식</h4><div id="ev-upd"></div>' : ''}
    <div id="team-detail"></div>`);
  L.api('/api/tournament').then((r) => {
    const b = $('#ev-arena', box);
    if (!r.ok) return fail(b, r);
    const row = (t, st) => `<div class="row-item">${st === 'started' ? '🔴' : st === 'created' ? '⏳' : '✔'} <b>${esc(t.fullName)}</b> <span class="muted small">${t.clock ? `${t.clock.limit / 60}+${t.clock.increment}` : ''} · ${t.minutes}분 · ${t.nbPlayers}명 · ${fmtDate(t.startsAt)}</span>
      <button class="btn small" data-arena="${t.id}">자세히</button></div>`;
    b.innerHTML = [...(r.data?.started || []).map((t) => row(t, 'started')), ...(r.data?.created || []).slice(0, 15).map((t) => row(t, 'created')), ...(r.data?.finished || []).slice(0, 5).map((t) => row(t, 'finished'))].join('');
    b.querySelectorAll('[data-arena]').forEach((x) => (x.onclick = () => showArena(x.dataset.arena)));
  });
  $('#sw-go', box).onclick = async () => {
    const id = $('#sw-id', box).value.trim();
    const r = await L.api(`/api/swiss/${id}`);
    const o = $('#sw-out', box);
    if (!r.ok) return fail(o, r);
    const s = r.data;
    o.innerHTML = `<div class="card small"><b>${esc(s.name)}</b> · ${esc(s.status)} · ${s.round}/${s.nbRounds}라운드 · ${s.nbPlayers}명 · ${s.clock ? `${s.clock.limit / 60}+${s.clock.increment}` : ''}
      <div class="form">${can('tournament:write') ? '<button class="btn small" id="sw-join">참가</button><button class="btn small" id="sw-wd">나가기</button>' : ''}<button class="btn small" id="sw-res">결과</button><button class="btn small" id="sw-games">경기 기보</button>${ext(`${LO}/swiss/${id}`)}</div><div id="sw-x"></div></div>`;
    if ($('#sw-join', o)) $('#sw-join', o).onclick = (e) => act(e.target, () => L.api(`/api/swiss/${id}/join`, { method: 'POST' }), '참가 신청했어요. 대국은 리체스에서 진행돼요.');
    if ($('#sw-wd', o)) $('#sw-wd', o).onclick = (e) => act(e.target, () => L.api(`/api/swiss/${id}/withdraw`, { method: 'POST' }), '나갔어요.');
    $('#sw-res', o).onclick = async () => { const x = await L.api(`/api/swiss/${id}/results`, { query: { nb: 30 }, accept: 'application/x-ndjson' }); $('#sw-x', o).innerHTML = (Array.isArray(x.data) ? x.data : []).map((p) => `<div>${p.rank}. ${userLink(p.username)} ${p.points}점 (${p.rating})</div>`).join(''); };
    $('#sw-games', o).onclick = async () => { const x = await L.api(`/api/swiss/${id}/games`, { query: { max: 30 } }); const pg = L.splitPgn(x.text || ''); $('#sw-x', o).innerHTML = pg.map((p, i) => `<div><a href="#" data-sp="${i}">${esc((p.match(/\[White "([^"]*)"/) || [])[1])} – ${esc((p.match(/\[Black "([^"]*)"/) || [])[1])}</a></div>`).join(''); $('#sw-x', o).querySelectorAll('[data-sp]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pg[+a.dataset.sp] }); })); };
  };
  L.api('/api/simul').then((r) => {
    const b = $('#ev-simul', box);
    if (!r.ok) return fail(b, r);
    const list = [...(r.data?.started || []).map((s) => ({ ...s, st: '🔴 진행 중' })), ...(r.data?.created || []).map((s) => ({ ...s, st: '⏳ 모집 중' })), ...(r.data?.pending || []).map((s) => ({ ...s, st: '내 동시대국' }))];
    b.innerHTML = list.map((s) => `<div class="row-item">${s.st} · <b>${esc(s.fullName || s.name)}</b> · 호스트 ${userLink(s.host?.name)} (${s.host?.rating || ''}) · ${s.nbPairings || s.nbApplicants || 0}명 ${ext(`${LO}/simul/${s.id}`)}</div>`).join('') || '<p class="muted">열린 동시대국이 없어요.</p>';
  });
  L.api(`/api/team/of/${ctx.me()}`).then((r) => {
    const b = $('#ev-myteams', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = arr(r.data).map((x) => `<div class="row-item">👥 <a href="#" data-team="${esc(x.id)}">${esc(x.name)}</a> · ${x.nbMembers}명</div>`).join('') || '<p class="muted">가입한 팀이 없어요.</p>';
    bindTeams(b);
  });
  const showTeams = (r) => { const o = $('#tm-out', box); if (!r.ok) return fail(o, r); o.innerHTML = (r.data?.currentPageResults || []).map((x) => `<div class="row-item">👥 <a href="#" data-team="${esc(x.id)}">${esc(x.name)}</a> · ${x.nbMembers}명</div>`).join('') || '<p class="muted">결과가 없어요.</p>'; bindTeams(o); };
  $('#tm-go', box).onclick = async () => showTeams(await L.api('/api/team/search', { query: { text: $('#tm-q', box).value.trim() } }));
  $('#tm-pop', box).onclick = async () => showTeams(await L.api('/api/team/all'));
  if (can('team:read')) L.api('/team/updates').then((r) => {
    const b = $('#ev-upd', box);
    if (!r.ok) { b.innerHTML = '<p class="muted">팀 소식이 없어요.</p>'; return; }
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.slice(0, 10).map((u) => `<div class="row-item">${esc(u.team?.name || '')}: ${esc(u.text || u.content || JSON.stringify(u).slice(0, 120))}</div>`).join('') || '<p class="muted">팀 소식이 없어요.</p>';
  });
}
async function showArena(id) {
  const r = await L.api(`/api/tournament/${id}`);
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const t = r.data;
  const box = setMain(`<h3>${esc(t.fullName)}</h3>
    <div class="form"><button class="btn" id="ar-back">← 목록</button>${can('tournament:write') ? '<button class="btn primary" id="ar-join">참가</button><button class="btn" id="ar-wd">쉬기/나가기</button>' : ''}<button class="btn" id="ar-games">경기 기보</button>${ext(`${LO}/tournament/${id}`)}</div>
    <p class="muted small">${t.clock ? `${t.clock.limit / 60}+${t.clock.increment}` : ''} · ${t.minutes}분 · ${t.nbPlayers}명 · ${t.isFinished ? '끝남' : t.isStarted ? '진행 중' : `시작 ${fmtDate(Date.parse(t.startsAt))}`}</p>
    <p class="note">아레나 대국은 빠르게 이어지므로 실제 대국은 리체스 사이트에서 두는 걸 추천해요.</p>
    <h4>순위</h4><div>${(t.standing?.players || []).map((p) => `<div>${p.rank}. ${userLink(p.name)} ${p.rating} · <b>${p.score}점</b></div>`).join('') || '<p class="muted">아직 없어요.</p>'}</div>
    ${t.podium ? `<h4>시상대</h4>${t.podium.map((p, i) => `<div>${['🥇', '🥈', '🥉'][i]} ${userLink(p.name)} (${p.rating})</div>`).join('')}` : ''}
    <div id="ar-x"></div>`);
  $('#ar-back', box).onclick = () => openTab('events');
  if ($('#ar-join', box)) $('#ar-join', box).onclick = (e) => act(e.target, () => L.api(`/api/tournament/${id}/join`, { method: 'POST' }), '참가했어요! 리체스에서 대국이 배정돼요.');
  if ($('#ar-wd', box)) $('#ar-wd', box).onclick = (e) => act(e.target, () => L.api(`/api/tournament/${id}/withdraw`, { method: 'POST' }), '쉬기/나가기 처리했어요.');
  $('#ar-games', box).onclick = async () => { const x = await L.api(`/api/tournament/${id}/games`, { query: { max: 30 } }); const pg = L.splitPgn(x.text || ''); $('#ar-x', box).innerHTML = `<h4>경기</h4>` + pg.map((p, i) => `<div><a href="#" data-ap="${i}">${esc((p.match(/\[White "([^"]*)"/) || [])[1])} – ${esc((p.match(/\[Black "([^"]*)"/) || [])[1])} ${esc((p.match(/\[Result "([^"]*)"/) || [])[1])}</a></div>`).join(''); $('#ar-x', box).querySelectorAll('[data-ap]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pg[+a.dataset.ap] }); })); };
}
async function showTeam(id) {
  const r = await L.api(`/api/team/${id}`);
  const box = $('#team-detail') || setMain('<div id="team-detail"></div>');
  if (!r.ok) return fail(box, r);
  const t = r.data;
  box.innerHTML = `<div class="card"><h4>👥 ${esc(t.name)}</h4><p class="muted small">리더 ${(t.leaders || [t.leader]).filter(Boolean).map((l) => userLink(l.name)).join(', ')} · ${t.nbMembers}명 ${t.open ? '· 자유 가입' : '· 승인 필요'}</p>
    <p class="small">${esc((t.description || '').slice(0, 400))}</p>
    <div class="form wrap">${can('team:write') ? `<button class="btn small" id="tm-join">${t.joined ? '탈퇴' : '가입'}</button>` : ''}${can('team:read') ? '<button class="btn small" id="tm-mem">멤버</button>' : ''}<button class="btn small" id="tm-ar">팀 아레나</button><button class="btn small" id="tm-sw">팀 스위스</button>${can('team:lead') ? '<button class="btn small" id="tm-req">가입 요청(리더)</button>' : ''}${ext(`${LO}/team/${id}`)}</div><div id="tm-x"></div></div>`;
  box.scrollIntoView({ behavior: 'smooth' });
  const x = $('#tm-x', box);
  if ($('#tm-join', box)) $('#tm-join', box).onclick = async (e) => { if (!confirmAct(t.joined ? '팀에서 탈퇴할까요?' : '이 팀에 가입할까요?')) return; await act(e.target, () => L.api(`/team/${id}/${t.joined ? 'quit' : 'join'}`, { method: 'POST' }), t.joined ? '탈퇴했어요.' : '가입(요청)했어요.'); showTeam(id); };
  if ($('#tm-mem', box)) $('#tm-mem', box).onclick = async () => { const m = await L.api(`/api/team/${id}/users`, { accept: 'application/x-ndjson' }); x.innerHTML = m.ok ? `<div class="chips">${(Array.isArray(m.data) ? m.data : []).slice(0, 100).map((u) => `<span class="chip">${userLink(u.username || u.name)}</span>`).join('')}</div>` : `<p class="err">${esc(m.error)}</p>`; };
  $('#tm-ar', box).onclick = async () => { const m = await L.api(`/api/team/${id}/arena`, { query: { max: 20 }, accept: 'application/x-ndjson' }); x.innerHTML = (Array.isArray(m.data) ? m.data : []).map((a) => `<div class="row-item">🏆 ${esc(a.fullName)} · ${fmtDate(a.startsAt)} <button class="btn small" data-arena="${a.id}">자세히</button></div>`).join('') || '<p class="muted">없어요.</p>'; x.querySelectorAll('[data-arena]').forEach((b) => (b.onclick = () => showArena(b.dataset.arena))); };
  $('#tm-sw', box).onclick = async () => { const m = await L.api(`/api/team/${id}/swiss`, { query: { max: 20 }, accept: 'application/x-ndjson' }); x.innerHTML = (Array.isArray(m.data) ? m.data : []).map((s) => `<div class="row-item">🇨🇭 ${esc(s.name)} · ${esc(s.status)} · ID ${esc(s.id)}</div>`).join('') || '<p class="muted">없어요.</p>'; };
  if ($('#tm-req', box)) $('#tm-req', box).onclick = async () => {
    const m = await L.api(`/api/team/${id}/requests`);
    if (!m.ok) { x.innerHTML = `<p class="err">${esc(m.error)} (팀 리더만 볼 수 있어요)</p>`; return; }
    x.innerHTML = arr(m.data).map((q) => `<div class="row-item">${userLink(q.user?.name)} ${esc(q.request?.message || '')} <button class="btn small" data-acc="${esc(q.user?.id)}">수락</button><button class="btn small" data-dec="${esc(q.user?.id)}">거절</button></div>`).join('') || '<p class="muted">요청이 없어요.</p>';
    x.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => act(b, () => L.api(`/api/team/${id}/request/${b.dataset.acc}/accept`, { method: 'POST' }))));
    x.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => act(b, () => L.api(`/api/team/${id}/request/${b.dataset.dec}/decline`, { method: 'POST' }))));
  };
}

// ── 📖 스터디 ──
async function tabStudy(user) {
  const who = user || ctx.me();
  const box = setMain(`<h3>${esc(who)}의 스터디</h3>
    <div class="form"><button class="btn" id="st-mine">내 스터디</button><button class="btn" id="st-member">참여 중인 스터디</button><input id="st-id" placeholder="스터디 ID 또는 주소"><button class="btn" id="st-open">열기</button></div>
    <div id="st-list"></div>
    ${can('study:write') ? `<h4>새 스터디 만들기</h4>
    <div class="form"><input id="st-name" placeholder="스터디 이름"><select id="st-vis"><option value="private">나만 보기</option><option value="unlisted">링크가 있는 사람</option><option value="public">공개</option></select><button class="btn" id="st-new">만들기</button></div>
    <h4>스터디에 게임 넣기</h4>
    <div class="form"><input id="st-tid" placeholder="스터디 ID"><input id="st-ch" placeholder="챕터 이름"><button class="btn" id="st-imp-main">지금 둔 게임 넣기</button><button class="btn" id="st-imp-view">보기 보드의 게임 넣기</button></div>` : '<p class="muted small">🔒 스터디 만들기·수정은 최소 권한 로그인이라 꺼져 있어요(보기만 가능).</p>'}`);
  const list = $('#st-list', box);
  const showList = (r) => {
    if (!r.ok) return fail(list, r);
    const arr = Array.isArray(r.data) ? r.data : [];
    list.innerHTML = arr.map((s) => `<div class="row-item">📖 <b>${esc(s.name)}</b> <span class="muted small">${fmtDay(s.updatedAt)}</span> <button class="btn small" data-st="${esc(s.id)}">열기</button> ${ext(`${LO}/study/${s.id}`)}</div>`).join('') || '<p class="muted">스터디가 없어요.</p>';
    list.querySelectorAll('[data-st]').forEach((x) => (x.onclick = () => openStudy(x.dataset.st)));
  };
  $('#st-mine', box).onclick = async () => { busy(list); showList(await L.api(`/api/study/by/${who}`, { accept: 'application/x-ndjson' })); };
  $('#st-member', box).onclick = async () => { busy(list); showList(await L.api('/api/study/member', { accept: 'application/x-ndjson' })); };
  $('#st-open', box).onclick = () => { const v = $('#st-id', box).value.trim(); const id = (v.match(/study\/(\w{8})/) || [])[1] || v; if (id) openStudy(id); };
  if (can('study:write')) $('#st-new', box).onclick = async (e) => {
    const name = $('#st-name', box).value.trim() || '체스 선생님 스터디';
    const r = await act(e.target, () => L.api('/api/study', { method: 'POST', form: { name, visibility: $('#st-vis', box).value } }), '스터디를 만들었어요.');
    if (r.ok) { $('#st-tid', box).value = r.data.id; $('#st-mine', box).click(); }
  };
  const imp = async (btn, pgn) => {
    const id = $('#st-tid', box).value.trim();
    if (!id || !pgn) return ctx.toast('스터디 ID와 게임이 필요해요.');
    await act(btn, () => L.api(`/api/study/${id}/import-pgn`, { method: 'POST', form: { pgn, name: $('#st-ch', box).value.trim() || '체스 선생님 게임' } }), '스터디에 넣었어요.');
  };
  if (can('study:write')) $('#st-imp-main', box).onclick = (e) => imp(e.target, ctx.getMainPgn());
  if (can('study:write')) $('#st-imp-view', box).onclick = (e) => {
    const c = new Chess(viewer.fens[0]);
    for (const m of viewer.moves) { try { c.move(m.san); } catch { break; } }
    imp(e.target, c.pgn());
  };
  $('#st-mine', box).click();
}
async function openStudy(id) {
  const r = await L.api(`/api/study/${id}.pgn`, { query: { comments: true, variations: false } });
  const list = $('#st-list');
  if (!r.ok) return list ? fail(list, r) : ctx.toast(`⚠️ ${r.error}`);
  const pgns = L.splitPgn(r.text);
  const head = (p) => Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]]));
  list.innerHTML = `<h4>챕터 ${pgns.length}개</h4>` + pgns.map((p, i) => { const h = head(p); const chId = (h.ChapterURL || '').split('/').pop(); return `<div class="row-item">${i + 1}. ${esc(h.ChapterName || h.Event)} <a href="#" data-chi="${i}">보기 ▶</a> ${chId && can('study:write') ? `<button class="btn small" data-del="${esc(chId)}">챕터 삭제</button>` : ''}</div>`; }).join('');
  list.querySelectorAll('[data-chi]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.chi], goEnd: false }); }));
  list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirmAct('이 챕터를 삭제할까요? 되돌릴 수 없어요.')) return; await act(b, () => L.api(`/api/study/${id}/${b.dataset.del}`, { method: 'DELETE' }), '삭제했어요.'); openStudy(id); }));
}

// ── 🔬 분석 ──
function tabAnalysis() {
  const box = setMain(`<h3>분석</h3>
    <p class="muted">리체스 클라우드 분석 · 엔드게임 정답표 · 마스터/리체스 오프닝 탐색기를 보기 보드에서 국면마다 보여줘요.</p>
    <div class="form"><button class="btn primary" id="an-main">지금 두는 게임 가져오기</button><button class="btn" id="an-start">처음 국면</button></div>
    <div class="form"><input id="an-fen" placeholder="FEN 붙여넣기"><button class="btn" id="an-fengo">FEN 열기</button></div>
    <div class="form"><textarea id="an-pgn" rows="4" placeholder="PGN 붙여넣기"></textarea><button class="btn" id="an-pgngo">PGN 열기</button></div>
    <h4>내 오프닝 통계 (내가 둔 리체스 게임 기준)</h4>
    <div class="form"><select id="an-col"><option value="white">백일 때</option><option value="black">흑일 때</option></select><button class="btn" id="an-mine">보기 보드 국면으로 조회</button></div><div id="an-out"></div>`);
  const open = (o) => { viewer.load(o); viewer.analysing = true; $('#vw-analysis').hidden = false; viewer.analyse(); };
  $('#an-main', box).onclick = () => open({ pgn: ctx.getMainPgn() || undefined, fen: ctx.getMainPgn() ? undefined : ctx.getMainFen() });
  $('#an-start', box).onclick = () => open({});
  $('#an-fengo', box).onclick = () => { try { new Chess($('#an-fen', box).value.trim()); open({ fen: $('#an-fen', box).value.trim() }); } catch { ctx.toast('FEN이 올바르지 않아요.'); } };
  $('#an-pgngo', box).onclick = () => open({ pgn: $('#an-pgn', box).value, goEnd: false });
  $('#an-mine', box).onclick = async () => {
    const out = $('#an-out', box);
    busy(out, '내 게임을 모으는 중… (처음엔 시간이 걸릴 수 있어요)');
    const fen = viewer.fens?.[viewer.idx] || new Chess().fen();
    let last = null;
    const s = L.stream('/player', (j) => { if (j && typeof j === 'object') last = j; }, { host: EXPLORER_HOST, query: { player: ctx.me(), color: $('#an-col', box).value, fen, moves: 8, recentGames: 4 } });
    track(s);
    await s.done;
    if (!last) { out.innerHTML = '<p class="muted">결과가 없어요.</p>'; return; }
    const tot = (m) => m.white + m.draws + m.black;
    out.innerHTML = `<table class="tbl"><tr><th>수</th><th>판수</th><th>백승</th><th>무</th><th>흑승</th></tr>${(last.moves || []).map((m) => `<tr><td><b>${esc(m.san)}</b></td><td>${tot(m)}</td><td>${m.white}</td><td>${m.draws}</td><td>${m.black}</td></tr>`).join('')}</table>
      ${(last.recentGames || []).map((g) => `<div><a href="#" data-game="${esc(g.id)}">${esc(g.white?.name)} – ${esc(g.black?.name)}</a></div>`).join('')}`;
  };
}

// ── 🛠 API 탐색기: 리체스 공식 API 전체 ──
let EP = null;
let puzzleSession = 0;
async function tabApi() {
  const box = setMain('<h3>API 탐색기</h3><p class="muted">불러오는 중…</p>');
  if (!EP) EP = (await import('./lichess-endpoints.js?v=20261204185143')).default;
  const tags = [...new Set(EP.map((e) => e.tagKo))];
  box.innerHTML = `<h3>API 탐색기 <span class="muted small">리체스 공식 API ${EP.length}개 전부</span></h3>
    <p class="note">리체스 API의 모든 기능을 볼 수 있어요. 🔒 표시는 이 앱이 요청하지 않은 권한이 필요해서 실행할 수 없는 기능이에요. 바꾸는 요청(POST·DELETE 등)은 실행 전에 한 번 더 확인해요. 봇 계정 전환(되돌릴 수 없음)과 운영자 전용 기능은 뺐어요.</p>
    <div class="form"><select id="ap-tag"><option value="">전체 분류</option>${tags.map((t) => `<option>${esc(t)}</option>`).join('')}</select><input id="ap-q" placeholder="검색 (예: puzzle, 팀)"></div>
    <div id="ap-list" class="ap-list"></div><div id="ap-form"></div>`;
  const renderList = () => {
    const tg = $('#ap-tag', box).value, q = $('#ap-q', box).value.trim().toLowerCase();
    const items = EP.map((e, i) => ({ e, i })).filter(({ e }) => (!tg || e.tagKo === tg) && (!q || `${e.path} ${e.summary} ${e.tagKo} ${e.tag}`.toLowerCase().includes(q)));
    $('#ap-list', box).innerHTML = items.map(({ e, i }) => `<div class="ap-item ${allowed(e) ? '' : 'locked'}" data-ep="${i}">${allowed(e) ? '' : '🔒 '}<span class="m ${e.method}">${e.method}</span> <code>${esc(e.path)}</code> <span class="muted small">${esc(e.summary)}</span> ${e.scopes.length ? `<span class="scope">${esc(e.scopes.join(', '))}</span>` : ''}</div>`).join('');
    $('#ap-list', box).querySelectorAll('[data-ep]').forEach((x) => (x.onclick = () => apiForm(EP[+x.dataset.ep])));
  };
  $('#ap-tag', box).onchange = renderList;
  $('#ap-q', box).oninput = renderList;
  renderList();
}
// 필요한 권한 중 하나라도 있으면 실행 가능 (권한이 없어도 되는 기능은 항상 가능)
const allowed = (e) => !e.scopes.length || e.scopes.some((x) => can(x));
function fieldInput(f, prefix) {
  const id = `${prefix}-${f.name.replace(/[^\w]/g, '_')}`;
  const label = `<label class="row" title="${esc(f.desc)}"><span class="fname">${esc(f.name)}${f.required ? ' *' : ''}</span>`;
  if (f.enum) return `${label}<select id="${id}" data-name="${esc(f.name)}"><option value=""></option>${f.enum.map((v) => `<option>${esc(v)}</option>`).join('')}</select></label>`;
  if (f.type === 'boolean') return `${label}<select id="${id}" data-name="${esc(f.name)}"><option value=""></option><option>true</option><option>false</option></select></label>`;
  return `${label}<input id="${id}" data-name="${esc(f.name)}" placeholder="${esc(f.desc.slice(0, 60))}"></label>`;
}
function apiForm(e) {
  const box = $('#ap-form');
  const pp = e.params.filter((p) => p.in === 'path'), qp = e.params.filter((p) => p.in === 'query');
  const bodyFields = e.body?.fields || [];
  const rawBody = e.body && !bodyFields.length;
  const meVal = ctx.me();
  box.innerHTML = `<div class="card">
    <h4><span class="m ${e.method}">${e.method}</span> <code>${esc(e.host.replace('https://', ''))}${esc(e.path)}</code></h4>
    <p>${esc(e.summary)} <span class="muted small">(${esc(e.tagKo)})</span></p>
    <details><summary class="small">설명</summary><pre class="desc">${esc(e.desc)}</pre></details>
    ${e.scopes.length ? `<p class="small">필요 권한: <span class="scope">${esc(e.scopes.join(', '))}</span></p>` : ''}
    ${pp.length ? `<fieldset><legend>경로</legend>${pp.map((f) => fieldInput(f, 'pp')).join('')}</fieldset>` : ''}
    ${qp.length ? `<fieldset><legend>쿼리</legend>${qp.map((f) => fieldInput(f, 'qp')).join('')}</fieldset>` : ''}
    ${bodyFields.length ? `<fieldset><legend>본문 (${esc(e.body.ct)})</legend>${bodyFields.map((f) => fieldInput(f, 'bp')).join('')}</fieldset>` : ''}
    ${rawBody ? `<fieldset><legend>본문 (${esc(e.body.ct)})</legend><textarea id="ap-raw" rows="4"></textarea></fieldset>` : ''}
    ${allowed(e) ? '' : '<p class="err small">🔒 이 기능에 필요한 권한을 요청하지 않았어요(최소 권한 로그인). 실행하면 리체스가 거절해요.</p>'}
    <div class="form"><button class="btn primary" id="ap-run" ${allowed(e) ? '' : 'disabled'}>실행</button><button class="btn" id="ap-stop" hidden>멈추기</button><span class="muted small">결과 형식: ${esc(e.resp.join(', ') || '-')}</span></div>
    <pre id="ap-out" class="out"></pre></div>`;
  // 내 아이디 자동 채우기
  box.querySelectorAll('[data-name="username"],[data-name="user"],[data-name="player"]').forEach((i) => { if (!i.value) i.value = meVal; });
  box.scrollIntoView({ behavior: 'smooth' });
  let st = null;
  $('#ap-run', box).onclick = async () => {
    const vals = (sel) => Object.fromEntries([...box.querySelectorAll(sel)].map((i) => [i.dataset.name, i.value.trim()]).filter(([, v]) => v !== ''));
    const pv = vals('[id^="pp-"]'), qv = vals('[id^="qp-"]'), bv = vals('[id^="bp-"]');
    let path = e.path;
    for (const p of pp) {
      if (!pv[p.name]) return ctx.toast(`경로 값 '${p.name}'을 입력해 주세요.`);
      path = path.replace(`{${p.name}}`, encodeURIComponent(pv[p.name]));
    }
    if (e.method !== 'GET' && !confirmAct(`리체스에 실제로 반영되는 요청이에요.\n${e.method} ${path}\n\n실행할까요?`)) return;
    const out = $('#ap-out', box);
    out.textContent = '실행 중…';
    const streaming = e.resp.some((r) => r.includes('ndjson')) && /stream|feed|seek|event/.test(e.path);
    let body = {};
    if (e.body?.ct?.includes('json')) body.json = bodyFields.length ? Object.fromEntries(Object.entries(bv).map(([k, v]) => { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } })) : (() => { try { return JSON.parse($('#ap-raw', box)?.value || '{}'); } catch { return {}; } })();
    else if (e.body?.ct?.includes('form')) body.form = bv;
    else if (rawBody) body.text = $('#ap-raw', box).value;
    if (streaming) {
      out.textContent = '';
      $('#ap-stop', box).hidden = false;
      let n = 0;
      st = track(L.stream(path, (j) => { if (n++ < 200) out.textContent += (typeof j === 'string' ? j : JSON.stringify(j)) + '\n'; }, { method: e.method, query: qv, form: body.form, host: e.host, onEnd: (r) => { out.textContent += r.ok ? '\n— 스트림 끝 —' : `\n⚠️ ${r.error}`; $('#ap-stop').hidden = true; } }));
      $('#ap-stop', box).onclick = () => { st?.close(); $('#ap-stop', box).hidden = true; out.textContent += '\n— 멈춤 —'; };
      return;
    }
    const accept = e.resp.includes('application/x-ndjson') && !e.resp.includes('application/json') ? 'application/x-ndjson' : e.resp.includes('application/json') ? 'application/json' : undefined;
    const r = await L.api(path, { method: e.method, query: qv, host: e.host, accept, ...body });
    const shown = r.data != null ? JSON.stringify(r.data, null, 2) : r.text;
    out.textContent = `HTTP ${r.status}${r.ok ? ' ✅' : ' ⚠️'}\n\n${(shown || '').slice(0, 60000)}`;
    // 결과가 PGN이면 보기 보드로
    if (r.ok && /^\s*\[Event /.test(r.text || '')) viewer.load({ pgn: L.splitPgn(r.text)[0], goEnd: false });
  };
}

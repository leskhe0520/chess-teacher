// 체스판 UI: 클릭/드래그 이동, 하이라이트, 화살표, 이동 애니메이션·효과음
// 말 그림: '3d' = art/render_art.py로 렌더한 회양목·흑단 말(그림자 따로), 'flat' = 예전 평면 말
import ART from './art.js?v=20261229085707';

const FILES = 'abcdefgh';
const PIECE_SPRITE = 'assets/pieces.svg';

// data URI를 한 번만 blob 주소로 바꿔 둠 (말을 다시 그릴 때마다 긴 문자열을 넣지 않도록)
function toBlobUrl(uri) {
  try {
    const [head, b64] = uri.split(',');
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([u8], { type: head.slice(5, head.indexOf(';')) }));
  } catch { return uri; }
}
const IMG = { pieces: {}, shadows: {}, board: toBlobUrl(ART.board) };
for (const [k, v] of Object.entries(ART.pieces)) IMG.pieces[k] = toBlobUrl(v);
for (const [k, v] of Object.entries(ART.shadows)) IMG.shadows[k] = toBlobUrl(v);

// ── 모든 보드가 함께 쓰는 보기 설정 ──
const style = { pieces: '3d', board: 'wood', sound: true, motion: true };
const boards = new Set();
export function setBoardStyle(s) {
  Object.assign(style, s);
  for (const b of boards) { b.applyStyle(); b.render(); }
}
const reduceMotion = () => !style.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── 나무 말 소리 (WebAudio로 합성) ──
let ac = null;
export function clack(kind = 'move') {
  if (!style.sound) return;
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime;
    const hard = kind === 'capture', soft = kind === 'pick';
    const len = soft ? 900 : 2600;
    const b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (soft ? 120 : hard ? 300 : 240));
    const n = ac.createBufferSource(); n.buffer = b;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = soft ? 2600 : hard ? 1050 : 1500; f.Q.value = 2.4;
    const g = ac.createGain(); g.gain.value = soft ? .25 : hard ? 1.5 : 1;
    n.connect(f).connect(g).connect(ac.destination); n.start(t);
    if (!soft) {   // 판에 닿는 낮은 울림
      const o = ac.createOscillator(), k = ac.createGain();
      o.frequency.setValueAtTime(hard ? 210 : 300, t); o.frequency.exponentialRampToValueAtTime(100, t + .08);
      k.gain.setValueAtTime(hard ? .6 : .42, t); k.gain.exponentialRampToValueAtTime(.001, t + .12);
      o.connect(k).connect(ac.destination); o.start(t); o.stop(t + .13);
    }
    if (kind === 'check') {   // 체크: 맑은 종소리
      const o = ac.createOscillator(), k = ac.createGain();
      o.type = 'triangle'; o.frequency.value = 1320;
      k.gain.setValueAtTime(.0001, t + .05); k.gain.exponentialRampToValueAtTime(.18, t + .07); k.gain.exponentialRampToValueAtTime(.0001, t + .5);
      o.connect(k).connect(ac.destination); o.start(t + .05); o.stop(t + .52);
    }
  } catch { /* 소리를 낼 수 없는 환경 */ }
}

function parseFen(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, ri) => {
    let fi = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) fi += +ch;
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map[FILES[fi] + (8 - ri)] = color + ch.toLowerCase();
        fi++;
      }
    }
  });
  return map;
}

export class Board {
  constructor(el, opts) {
    this.el = el;
    this.opts = opts; // { canSelect(sq), targets(sq) -> [sq], onMove(from,to), onInteract() }
    this.orientation = 'w';
    this.position = {};
    this.selected = null;
    this.marks = [];
    this.arrows = [];
    this.lastMove = null;
    this.checkSq = null;
    this.locked = false;
    this.animating = 0;
    this.build();
    boards.add(this);
  }

  build() {
    this.el.classList.add('board');
    this.el.innerHTML = `
      <div class="sq-layer"></div>
      <div class="mark-layer"></div>
      <div class="piece-layer"></div>
      <div class="fx-layer"></div>
      <svg class="arrow-layer" viewBox="0 0 800 800">
        <defs>
          ${['green', 'red', 'blue', 'orange'].map((c) => `<marker id="ah-${c}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" class="ah ${c}"/></marker>`).join('')}
        </defs>
        <g class="arrows"></g>
      </svg>`;
    this.sqLayer = this.el.querySelector('.sq-layer');
    this.markLayer = this.el.querySelector('.mark-layer');
    this.pieceLayer = this.el.querySelector('.piece-layer');
    this.fxLayer = this.el.querySelector('.fx-layer');
    this.arrowG = this.el.querySelector('.arrows');
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMoveEvt(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    this.applyStyle();
    this.drawSquares();
  }

  applyStyle() {
    this.el.classList.toggle('wood', style.board === 'wood');
    this.el.classList.toggle('p3d', style.pieces === '3d');
    this.sqLayer.style.backgroundImage = style.board === 'wood' ? `url(${IMG.board})` : '';
  }

  // 화면상의 (col,row) <-> 칸 이름
  xy(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1] - 1;
    return this.orientation === 'w' ? { c: f, r: 7 - r } : { c: 7 - f, r };
  }
  sqAt(c, r) {
    return this.orientation === 'w' ? FILES[c] + (8 - r) : FILES[7 - c] + (r + 1);
  }

  setOrientation(color) {
    this.orientation = color;
    this.drawSquares();
    this.render();
  }

  drawSquares() {
    let html = '';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const sq = this.sqAt(c, r);
      const light = (FILES.indexOf(sq[0]) + +sq[1]) % 2 === 1;
      let coord = '';
      if (c === 0) coord += `<span class="coord rank">${sq[1]}</span>`;
      if (r === 7) coord += `<span class="coord file">${sq[0]}</span>`;
      html += `<div class="sq ${light ? 'light' : 'dark'}" style="left:${c * 12.5}%;top:${r * 12.5}%">${coord}</div>`;
    }
    this.sqLayer.innerHTML = html;
  }

  pieceHtml(code) {
    if (style.pieces === '3d') return `<img class="pc-shadow" alt="" draggable="false" src="${IMG.shadows[code[1]]}"><img class="pc-body" alt="" draggable="false" src="${IMG.pieces[code]}">`;
    return `<div class="pc-body"><svg viewBox="0 0 40 40"><use href="${PIECE_SPRITE}#${code}"/></svg></div>`;
  }

  makePiece(sq, code) {
    const d = document.createElement('div');
    d.className = 'piece';
    d.dataset.sq = sq;
    d.dataset.code = code;
    d.innerHTML = this.pieceHtml(code);
    this.placeEl(d, sq);
    return d;
  }

  render() {
    this.pieceLayer.innerHTML = '';
    this.pieceEls = {};
    for (const [sq, code] of Object.entries(this.position)) {
      const d = this.makePiece(sq, code);
      this.pieceLayer.appendChild(d);
      this.pieceEls[sq] = d;
    }
    if (this.selected && this.pieceEls[this.selected]) this.pieceEls[this.selected].classList.add('picked');
    this.renderMarks();
  }

  placeEl(d, sq) {
    const { c, r } = this.xy(sq);
    d.style.left = c * 12.5 + '%';
    d.style.top = r * 12.5 + '%';
    d.style.zIndex = 10 + r;   // 아래쪽 줄의 말이 위에 그려지도록 (입체 말이 겹칠 때)
  }

  // 화면 칸 크기 기준 이동량
  delta(from, to) {
    const a = this.xy(from), b = this.xy(to);
    return { dx: (b.c - a.c) * 100, dy: (b.r - a.r) * 100, dist: Math.hypot(b.c - a.c, b.r - a.r) };
  }

  // 한 말의 이동 애니메이션: 들어 올림 → 미끄러지듯 이동(나이트는 뛰어넘기) → 내려놓기
  animateMove(el, from, to, { jump = false, ms = 300, delay = 0 } = {}) {
    const { dx, dy, dist } = this.delta(from, to);
    this.placeEl(el, to);
    el.style.zIndex = 60;
    const body = el.querySelector('.pc-body'), shadow = el.querySelector('.pc-shadow');
    const dur = Math.min(560, ms + dist * 28);
    const lift = jump ? -46 : -14;
    const easing = 'cubic-bezier(.45,.05,.3,1)';
    const anims = [];
    anims.push(el.animate([
      { transform: `translate(${-dx}%, ${-dy}%)` },
      { transform: `translate(${-dx * .9}%, ${-dy * .9}%)`, offset: .18 },
      { transform: 'translate(0, 0)' },
    ], { duration: dur, delay, easing, fill: 'backwards' }));
    if (body) anims.push(body.animate([
      { transform: 'translateY(0) scale(1)' },
      { transform: `translateY(${lift * .55}%) scale(1.05)`, offset: .18 },
      { transform: `translateY(${lift}%) scale(1.07)`, offset: .5 },
      { transform: `translateY(${lift * .3}%) scale(1.03)`, offset: .84 },
      { transform: 'translateY(1%) scale(1.03, .97)', offset: .94 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: dur, delay, easing: 'ease-in-out', fill: 'backwards' }));
    if (shadow) anims.push(shadow.animate([
      { transform: 'scale(1)', opacity: 1 },
      { transform: `translate(${jump ? 6 : 3}%, ${jump ? 4 : 2}%) scale(1.12)`, opacity: jump ? .45 : .7, offset: .5 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: dur, delay, easing: 'ease-in-out', fill: 'backwards' }));
    return { done: Promise.all(anims.map((a) => a.finished.catch(() => {}))), dur: dur + delay };
  }

  // 잡힌 말: 기울며 사라지고 나뭇조각이 튐
  animateCapture(el, sq, delay) {
    if (!el) return Promise.resolve();
    const a = el.animate([
      { transform: 'none', opacity: 1, filter: 'none' },
      { transform: 'translateY(-6%) rotate(-8deg) scale(1.02)', opacity: 1, offset: .25 },
      { transform: 'translate(10%, 6%) rotate(24deg) scale(.55)', opacity: 0, filter: 'blur(1px)' },
    ], { duration: 380, delay, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' });
    setTimeout(() => this.burst(sq, el.dataset.code?.[0] === 'w' ? '#e8cf9a' : '#3a2416'), delay);
    return a.finished.catch(() => {});
  }

  burst(sq, color) {
    const { c, r } = this.xy(sq);
    const wrap = document.createElement('div');
    wrap.className = 'fx';
    wrap.style.left = c * 12.5 + '%';
    wrap.style.top = r * 12.5 + '%';
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('i');
      const ang = (i / 10) * Math.PI * 2 + Math.random() * .5, dist = 38 + Math.random() * 30;
      s.style.background = i % 3 ? color : '#fff6d8';
      s.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}%), calc(-50% + ${Math.sin(ang) * dist - 10}%)) scale(.3) rotate(${Math.random() * 360}deg)`, opacity: 0 },
      ], { duration: 420 + Math.random() * 200, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      wrap.appendChild(s);
    }
    const ring = document.createElement('b');
    ring.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .7 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
    wrap.appendChild(ring);
    this.fxLayer.appendChild(wrap);
    setTimeout(() => wrap.remove(), 700);
  }

  // fen으로 배치. move가 있으면 이동 애니메이션 (ms: 기본 속도)
  async setPosition(fen, move = null, ms = 260) {
    const next = parseFen(fen);
    const el = move && this.pieceEls && this.pieceEls[move.from];
    if (el && move.from !== move.to) {
      const flags = move.flags || '';
      const isCapture = flags.includes('c') || flags.includes('e') || !!this.pieceEls[move.to];
      const isCastle = flags.includes('k') || flags.includes('q');
      const dragged = this.droppedAt === move.to && this.droppedFrom === move.from;
      this.droppedAt = this.droppedFrom = null;
      this.animating++;
      el.classList.remove('picked', 'dragging');
      const victimSq = flags.includes('e') ? move.to[0] + move.from[1] : move.to;
      const victim = victimSq !== move.from ? this.pieceEls[victimSq] : null;
      let land = 0;
      if (reduceMotion() || ms === 0) {
        this.placeEl(el, move.to);
      } else if (dragged) {
        // 손으로 끌어다 놓은 말은 살짝 내려앉기만
        this.placeEl(el, move.to);
        el.querySelector('.pc-body')?.animate([{ transform: 'translateY(-6%) scale(1.06)' }, { transform: 'translateY(1%) scale(1.03,.97)', offset: .7 }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
        land = 120;
      } else {
        const jump = el.dataset.code?.[1] === 'n';
        const a = this.animateMove(el, move.from, move.to, { jump, ms });
        land = a.dur * .9;
        if (isCastle) {
          const rank = move.from[1];
          const [rf, rt] = flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank];
          const rook = this.pieceEls[rf];
          if (rook) this.animateMove(rook, rf, rt, { ms, delay: 90 });
        }
      }
      if (isCastle && (reduceMotion() || dragged || ms === 0)) {
        const rank = move.from[1];
        const [rf, rt] = flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank];
        if (this.pieceEls[rf]) this.placeEl(this.pieceEls[rf], rt);
      }
      const capDone = victim ? this.animateCapture(victim, victimSq, Math.max(0, land - 60)) : null;
      setTimeout(() => clack(isCapture ? 'capture' : 'move'), land);
      await new Promise((r) => setTimeout(r, land + (reduceMotion() ? 0 : 90)));
      if (capDone) await capDone;
      this.animating--;
      // 승진: 새 말이 반짝 나타남
      const promoted = flags.includes('p');
      this.position = next;
      this.render();
      if (promoted && this.pieceEls[move.to] && !reduceMotion()) {
        this.pieceEls[move.to].querySelector('.pc-body')?.animate([{ transform: 'scale(.4)', filter: 'brightness(2.2)' }, { transform: 'scale(1.15)', filter: 'brightness(1.4)', offset: .6 }, { transform: 'none', filter: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' });
      }
      return;
    }
    this.position = next;
    this.render();
  }

  setLastMove(m) { this.lastMove = m ? [m.from, m.to] : null; this.renderMarks(); }
  setCheck(sq) {
    const changed = sq && sq !== this.checkSq;
    this.checkSq = sq;
    this.renderMarks();
    if (changed && !this.silentCheck) setTimeout(() => clack('check'), 60);
  }
  setMarks(marks) { this.marks = marks || []; this.renderMarks(); }
  setArrows(arrows) { this.arrows = arrows || []; this.renderArrows(); }
  clearAnnotations() { this.marks = []; this.arrows = []; this.renderMarks(); this.renderArrows(); }

  renderMarks() {
    const items = [];
    if (this.lastMove) this.lastMove.forEach((s) => items.push([s, 'last']));
    if (this.checkSq) items.push([this.checkSq, 'check']);
    if (this.selected) {
      items.push([this.selected, 'selected']);
      for (const t of this.opts.targets(this.selected)) items.push([t, this.position[t] ? 'capture-dot' : 'dot']);
    }
    for (const m of this.marks) items.push(m);
    this.markLayer.innerHTML = items.map(([sq, cls]) => {
      const { c, r } = this.xy(sq);
      return `<div class="mark ${cls}" style="left:${c * 12.5}%;top:${r * 12.5}%"></div>`;
    }).join('');
  }

  renderArrows() {
    const center = (sq) => { const { c, r } = this.xy(sq); return [c * 100 + 50, r * 100 + 50]; };
    this.arrowG.innerHTML = this.arrows.map(([from, to, color = 'green', width]) => {
      const [x1, y1] = center(from);
      const [x2, y2] = center(to);
      const len = Math.hypot(x2 - x1, y2 - y1);
      const ex = x2 - ((x2 - x1) / len) * 32;
      const ey = y2 - ((y2 - y1) / len) * 32;
      const st = width ? ` style="stroke-width:${width}"` : '';
      return `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" class="arrow ${color}"${st} marker-end="url(#ah-${color})"/>`;
    }).join('');
  }

  // ── 입력 처리 ──
  pointToSq(e) {
    const rect = this.el.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * 8);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * 8);
    if (c < 0 || c > 7 || r < 0 || r > 7) return null;
    return this.sqAt(c, r);
  }

  select(sq) {
    if (this.selected && this.pieceEls?.[this.selected]) this.pieceEls[this.selected].classList.remove('picked');
    this.selected = sq;
    if (sq && this.pieceEls?.[sq]) { this.pieceEls[sq].classList.add('picked'); clack('pick'); }
    this.renderMarks();
  }

  onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    this.opts.onInteract?.();
    if (this.locked || this.animating) return;
    const sq = this.pointToSq(e);
    if (!sq) return;
    // 선택된 기물의 목적지를 클릭
    if (this.selected && this.selected !== sq && this.opts.targets(this.selected).includes(sq)) {
      const from = this.selected;
      this.select(null);
      this.opts.onMove(from, sq);
      return;
    }
    if (this.opts.canSelect(sq)) {
      e.preventDefault();
      if (this.selected !== sq) this.select(sq);
      const el = this.pieceEls[sq];
      if (el) {
        const rect = this.el.getBoundingClientRect();
        this.drag = { from: sq, el, startX: e.clientX, startY: e.clientY, size: rect.width / 8, rect, moved: false };
      }
    } else {
      this.select(null);
    }
  }

  onMoveEvt(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    d.moved = true;
    d.el.classList.add('dragging');
    d.el.style.zIndex = 80;
    d.el.style.left = ((e.clientX - d.rect.left - d.size / 2) / d.rect.width) * 100 + '%';
    d.el.style.top = ((e.clientY - d.rect.top - d.size * .55) / d.rect.height) * 100 + '%';
    // 끌고 있는 칸 표시
    const over = this.pointToSq(e);
    if (over !== d.over) {
      d.over = over;
      this.markLayer.querySelector('.mark.hover')?.remove();
      if (over && this.opts.targets(d.from).includes(over)) {
        const { c, r } = this.xy(over);
        this.markLayer.insertAdjacentHTML('beforeend', `<div class="mark hover" style="left:${c * 12.5}%;top:${r * 12.5}%"></div>`);
      }
    }
  }

  onUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d || !d.moved) return;
    d.el.classList.remove('dragging');
    const to = this.pointToSq(e);
    if (to && to !== d.from && this.opts.targets(d.from).includes(to)) {
      this.placeEl(d.el, to);
      this.droppedFrom = d.from;
      this.droppedAt = to;
      this.select(null);
      this.opts.onMove(d.from, to, true);
    } else {
      // 제자리로 되돌아감
      const from = this.xy(d.from);
      const cur = { c: parseFloat(d.el.style.left) / 12.5, r: parseFloat(d.el.style.top) / 12.5 };
      this.placeEl(d.el, d.from);
      if (!reduceMotion()) d.el.animate([{ transform: `translate(${(cur.c - from.c) * 100}%, ${(cur.r - from.r) * 100}%)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      this.renderMarks();
    }
  }
}

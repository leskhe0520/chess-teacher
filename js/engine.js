// Stockfish(UCI) 래퍼 — 싱글 스레드 WASM (GitHub Pages에서 SharedArrayBuffer 불필요)
// transport: { send(cmd), onLine(cb) } — 브라우저는 Web Worker, 테스트는 Node 모듈을 넣는다.
import * as lichess from './lichess.js?v=20261229085707';

export class Engine {
  constructor(transport) {
    this.t = transport;
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.gen = 0;
    this.t.onLine((line) => this.listeners.forEach((fn) => fn(line)));
  }

  static browser(url = 'engine/stockfish-19-lite-single.js') {
    const w = new Worker(url);
    let cb = () => {};
    w.onmessage = (e) => cb(typeof e.data === 'string' ? e.data : String(e.data));
    return new Engine({ send: (c) => w.postMessage(c), onLine: (fn) => (cb = fn) });
  }

  waitFor(pred, timeout = 20000) {
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => { this.listeners.delete(fn); reject(new Error('engine timeout')); }, timeout);
      const fn = (line) => {
        if (pred(line)) { clearTimeout(to); this.listeners.delete(fn); resolve(line); }
      };
      this.listeners.add(fn);
    });
  }

  async init(timeout = 20000) {
    const ok = this.waitFor((l) => l === 'uciok', timeout);
    this.t.send('uci');
    await ok;
    this.t.send('setoption name Hash value 32');
    await this.ready();
  }

  async ready() {
    const r = this.waitFor((l) => l === 'readyok');
    this.t.send('isready');
    await r;
  }

  // 국면 분석. 결과의 점수는 백 기준(whiteCp/whiteMate)으로 정규화.
  analyse(fen, { multipv = 1, depth = 12, movetime = 2500 } = {}) {
    const job = async () => {
      await this.ready();
      this.t.send(`setoption name MultiPV value ${multipv}`);
      this.t.send(`position fen ${fen}`);
      const stm = fen.split(' ')[1];
      const lines = new Map();
      const onInfo = (l) => {
        if (!l.startsWith('info') || !l.includes(' pv ') || !l.includes(' score ')) return;
        const m = l.match(/ depth (\d+).*? multipv (\d+).*? score (cp|mate) (-?\d+).*? pv (.+)$/)
          || l.match(/ depth (\d+).*? score (cp|mate) (-?\d+).*? pv (.+)$/);
        if (!m) return;
        let depthN, idx, kind, val, pv;
        if (m.length === 6) [, depthN, idx, kind, val, pv] = m;
        else { [, depthN, kind, val, pv] = m; idx = '1'; }
        val = parseInt(val, 10);
        const sign = stm === 'w' ? 1 : -1;
        lines.set(+idx, {
          multipv: +idx, depth: +depthN,
          whiteCp: kind === 'cp' ? val * sign : null,
          whiteMate: kind === 'mate' ? val * sign : null,
          pv: pv.trim().split(/\s+/),
        });
      };
      this.listeners.add(onInfo);
      const done = this.waitFor((l) => l.startsWith('bestmove'), movetime + 15000);
      this.t.send(`go depth ${depth} movetime ${movetime}`);
      const bm = await done;
      this.listeners.delete(onInfo);
      const sorted = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
      // mate 점수에 cp 대용 값도 채워 둠(비교용)
      for (const s of sorted) if (s.whiteCp == null) s.whiteCp = s.whiteMate > 0 ? 10000 - s.whiteMate : -10000 - s.whiteMate;
      return { fen, lines: sorted, bestmove: bm.split(' ')[1] };
    };
    const p = this.queue.then(job, job);
    this.queue = p.catch(() => {});
    return p;
  }
}

// 기기에 맞는 스톡피시 고르기: 강한 버전(NNUE 큰 신경망, 약 100MB) / 가벼운 버전(약 2MB)
export function pickEngineSize(pref = 'auto') {
  if (pref === 'full' || pref === 'lite') return pref;
  const ua = navigator.userAgent || '';
  const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const lowMem = navigator.deviceMemory && navigator.deviceMemory < 4;
  return mobile || lowMem ? 'lite' : 'full';
}
export const ENGINE_FILES = { full: 'engine/stockfish-19-single.js', lite: 'engine/stockfish-19-lite-single.js' };

// ── 리체스 우선 엔진 ──
// 1) 기물 7개 이하 → 리체스 테이블베이스(완벽한 정답)
// 2) 리체스 클라우드 평가에 있는 국면 → 그대로 사용(대개 깊이 25 이상)
// 3) 둘 다 없을 때만 내 컴퓨터의 Stockfish를 켜서 계산 (처음 필요할 때 불러옴)

export class HybridEngine {
  constructor({ mode = () => 'lichess', size = () => 'lite', makeLocal = null } = {}) {
    this.mode = mode;
    this.size = size;
    this.makeLocal = makeLocal;
    this.localSize = null;
    this.local = null;
    this.localReady = null;
    this.onSource = () => {};
  }

  // 로컬 엔진은 실제로 필요할 때만 불러옴
  getLocal() {
    if (!this.localReady) {
      const size = this.size();
      const start = (sz) => {
        this.localSize = sz;
        this.local = this.makeLocal ? this.makeLocal(sz) : Engine.browser(ENGINE_FILES[sz]);
        return this.local.init(sz === 'full' ? 240000 : 30000).then(() => this.local);
      };
      // 강한 버전을 못 불러오면(메모리·네트워크) 가벼운 버전으로
      this.localReady = start(size).catch((e) => { if (size !== 'full') throw e; console.warn('full engine failed, using lite', e); return start('lite'); });
      this.localReady.catch(() => { this.localReady = null; });
    }
    return this.localReady;
  }
  // 엔진 크기 설정이 바뀌면 다음에 새로 불러옴
  reset() { this.localReady = null; this.local = null; }

  async init() {
    if (this.mode() !== 'lichess') await this.getLocal();
  }

  // 대국 상대용: 리체스 클라우드를 쓰지 않고 항상 내 기기 엔진으로
  async analyseLocal(fen, opts = {}) {
    const eng = await this.getLocal();
    const res = await eng.analyse(fen, opts);
    res.source = 'local';
    return res;
  }

  async analyse(fen, opts = {}) {
    const multipv = opts.multipv || 1;
    if (this.mode() !== 'local') {
      let res = null;
      if (lichess.tablebaseEligible(fen)) res = await lichess.tablebase(fen, multipv);
      if (!res && this.mode() === 'localFirst') {
        // 내 기기 스톡피시 우선 (7개 이하 엔드게임만 리체스 정답표). 엔진을 못 쓰면 리체스 클라우드로
        try { const eng = await this.getLocal(); const r = await eng.analyse(fen, opts); lichess.usage.local++; r.source = 'local'; this.onSource('local'); return r; }
        catch (e) { console.warn('local engine failed', e); }
      }
      if (!res) {
        res = await lichess.cloudEval(fen, multipv);
        if (res && res.lines.length < Math.min(multipv, 2)) res = null; // 후보 수가 너무 적으면 로컬로
      }
      if (res) { this.onSource(res.source); return res; }
    }
    const eng = await this.getLocal();
    const res = await eng.analyse(fen, opts);
    lichess.usage.local++;
    res.source = 'local';
    this.onSource('local');
    return res;
  }
}

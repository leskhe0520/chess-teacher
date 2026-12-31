import { t as _t } from './i18n.js?v=20261229085707';
// 브라우저 저장소 (1단계). 2단계에서 Firebase 프로필로 옮길 예정.
const KEY = 'chessTeacher.v1';

const DEFAULTS = {
  settings: {
    voiceGender: 'female', // 'female' | 'male'
    voiceName: '',         // 특정 목소리 직접 선택 시
    rate: 1.0,
    textOnly: false,
    coachMode: 'all',      // 'all' 매 수 코칭 | 'key' 중요한 수만
    strictness: 'gentle',  // 'gentle' 초보용 너그럽게 | 'normal'
    showEvalBar: true,
    checkWarn: true,       // 3초 점검 경고
    showPunish: true,      // 응징 수순 애니메이션
    oppAnalysis: true,     // 상대 수 분석 설명
    engineMode: 'localFirst', // 'localFirst' 내 기기 스톡피시 우선 | 'lichess' 리체스 우선 | 'local' 내 기기만
    engineSize: 'auto',    // 'auto' 기기에 맞게 | 'full' 강한 스톡피시(약 100MB) | 'lite' 가벼운 스톡피시(약 2MB)
    oppChoice: 'auto',     // 새 게임 상대: 'stockfish' | 'lichess' | 'auto'(로그인했으면 리체스)
    localLevelChoice: 'auto',
    localAdapt: null,      // 스톡피시 대국 레벨 자동 조정 { level, wins, losses }
    lichessToken: '',      // 오프닝 탐색기용 리체스 개인 토큰(권한 없음)
    useBook: true,
    showBest: false,
    pieceStyle: '3d',      // 입체 나무 말 | flat
    boardSkin: 'wood',     // 나무 판 | classic
    boardSound: true,      // 말 놓는 소리
    boardMotion: true,     // 움직임 효과
    showAnalysis: false,   // 메인 화면 분석 패널       // 추천 수 화살표(최대 3개, 굵을수록 좋은 수)
    lichessUser: '',       // 로그인한 리체스 아이디
    lichessScopes: [],     // 토큰에 실제로 허락된 권한
    autoImport: true,      // 끝난 게임을 리체스로 가져오기         // 상대가 오프닝에서 같은 실력대 사람들이 둔 수를 따라 둠
  },
  game: null,              // { userColor, level, moves:[uci] }
  stats: { games: 0, wins: 0, losses: 0, draws: 0, mistakes: {}, radarUses: 0, hintUses: 0, retries: 0 },
  history: [],             // 끝난 대국 [{ id, date, mode, level, userColor, result, reason, ucis, startFen, lichessId }]
  mistakes: [],            // 실수 복습 카드 [{ id, fen, best, bestSan, played, tag, winBest, date, box, due, reps, okCount }]
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULTS.settings, ...(raw.settings || {}) },
      game: raw.game || null,
      stats: { ...DEFAULTS.stats, ...(raw.stats || {}) },
      history: Array.isArray(raw.history) ? raw.history : [],
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : [],
      activity: raw.activity || {},
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

const data = load();
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch { // 저장 공간이 부족하면 오래된 기록부터 줄임
    data.history = data.history.slice(-40); data.mistakes = data.mistakes.slice(-150);
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }
};

export const settings = {
  get: () => data.settings,
  set: (patch) => { Object.assign(data.settings, patch); save(); },
};
export const gameStore = {
  get: () => data.game,
  set: (g) => { data.game = g; save(); },
};
export const stats = {
  get: () => data.stats,
  bump: (k, n = 1) => { data.stats[k] = (data.stats[k] || 0) + n; save(); },
  mistake: (tag) => { data.stats.mistakes[tag] = (data.stats.mistakes[tag] || 0) + 1; save(); },
};

// 끝난 대국 기록 (최근 100판)
export const history = {
  all: () => data.history,
  add: (g) => { const e = { id: Date.now().toString(36), date: Date.now(), ...g }; data.history.push(e); data.history = data.history.slice(-100); save(); return e; },
  update: (id, patch) => { const e = data.history.find((x) => x.id === id); if (e) { Object.assign(e, patch); save(); } return e; },
  remove: (id) => { data.history = data.history.filter((g) => g.id !== id); save(); },
};

// 실수 복습 카드 — 상자(box)가 올라갈수록 다시 보는 간격이 길어짐 (라이트너 방식)
const DAY = 86400000;
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const mistakeBank = {
  all: () => data.mistakes,
  due: (now = Date.now()) => data.mistakes.filter((m) => (m.due || 0) <= now).sort((a, b) => (a.due || 0) - (b.due || 0)),
  add: (m) => {
    const key = m.fen.split(' ').slice(0, 4).join(' ');
    const old = data.mistakes.find((x) => x.fen.split(' ').slice(0, 4).join(' ') === key);
    if (old) { old.box = 0; old.due = Date.now(); old.played = m.played; save(); return old; }
    const card = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), date: Date.now(), box: 0, due: Date.now() + 60000, reps: 0, okCount: 0, ...m };
    data.mistakes.push(card);
    data.mistakes = data.mistakes.slice(-300);
    save();
    return card;
  },
  grade: (id, ok) => {
    const m = data.mistakes.find((x) => x.id === id);
    if (!m) return null;
    m.reps = (m.reps || 0) + 1;
    if (ok) { m.okCount = (m.okCount || 0) + 1; m.box = Math.min(BOX_DAYS.length - 1, (m.box || 0) + 1); }
    else m.box = 0;
    m.due = Date.now() + (ok ? BOX_DAYS[m.box] * DAY : 10 * 60000);
    save();
    return m;
  },
  remove: (id) => { data.mistakes = data.mistakes.filter((x) => x.id !== id); save(); },
  has: (fen) => { const k = fen.split(' ').slice(0, 4).join(' '); return data.mistakes.some((x) => x.fen.split(' ').slice(0, 4).join(' ') === k); },
};

// 매일 학습 기록 (연속 학습일)
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const activity = {
  touch: (kind = 'any', n = 1) => {
    data.activity = data.activity || {};
    const k = dayKey();
    const d = (data.activity[k] = data.activity[k] || {});
    d[kind] = (d[kind] || 0) + n;
    save();
  },
  day: (t) => (data.activity || {})[dayKey(t)] || null,
  streak: () => {
    const A = data.activity || {};
    let t = Date.now();
    if (!A[dayKey(t)]) t -= 86400000; // 오늘 아직 안 했으면 어제부터 셈
    let n = 0;
    while (A[dayKey(t)]) { n++; t -= 86400000; }
    return n;
  },
  last7: () => Array.from({ length: 7 }, (_, i) => { const t = Date.now() - (6 - i) * 86400000; return { key: dayKey(t), dow: new Date(t).getDay(), done: !!(data.activity || {})[dayKey(t)] }; }),
};

// 전체 데이터 백업·복원
export const backup = {
  export: () => JSON.stringify({ app: 'chess-teacher', version: 1, exportedAt: new Date().toISOString(), data: { ...data, settings: { ...data.settings, lichessToken: '' } } }, null, 1),
  import: (text) => {
    const j = JSON.parse(text);
    if (j.app !== 'chess-teacher' || !j.data) throw new Error(_t('s.e18597d4'));
    const keepToken = { lichessToken: data.settings.lichessToken, lichessUser: data.settings.lichessUser, lichessScopes: data.settings.lichessScopes };
    const d = j.data;
    data.settings = { ...DEFAULTS.settings, ...(d.settings || {}), ...keepToken };
    data.stats = { ...DEFAULTS.stats, ...(d.stats || {}) };
    data.history = Array.isArray(d.history) ? d.history : [];
    data.mistakes = Array.isArray(d.mistakes) ? d.mistakes : [];
    data.activity = d.activity || {};
    data.game = d.game || null;
    save();
  },
  reset: () => { localStorage.removeItem(KEY); },
};

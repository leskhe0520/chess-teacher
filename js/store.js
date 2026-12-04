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
    engineMode: 'lichess', // 'lichess' 리체스 우선 | 'local' 내 컴퓨터만
    lichessToken: '',      // 오프닝 탐색기용 리체스 개인 토큰(권한 없음)
    useBook: true,
    showBest: false,
    showAnalysis: false,   // 메인 화면 분석 패널       // 추천 수 화살표(최대 3개, 굵을수록 좋은 수)
    lichessUser: '',       // 로그인한 리체스 아이디
    lichessScopes: [],     // 토큰에 실제로 허락된 권한
    autoImport: true,      // 끝난 게임을 리체스로 가져오기         // 상대가 오프닝에서 같은 실력대 사람들이 둔 수를 따라 둠
  },
  game: null,              // { userColor, level, moves:[uci] }
  stats: { games: 0, wins: 0, losses: 0, draws: 0, mistakes: {}, radarUses: 0, hintUses: 0, retries: 0 },
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULTS.settings, ...(raw.settings || {}) },
      game: raw.game || null,
      stats: { ...DEFAULTS.stats, ...(raw.stats || {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

const data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };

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

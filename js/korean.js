// 한국어 표현 도우미: 기물 이름, 조사, 수 설명, 음성용 변환

export const PIECE_KO = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// 숫자 끝소리(받침) — 일(ㄹ) 이 삼(ㅁ) 사 오 육(ㄱ) 칠(ㄹ) 팔(ㄹ)
const DIGIT_JONG = { '0': 21, '1': 8, '2': 0, '3': 16, '4': 0, '5': 0, '6': 1, '7': 8, '8': 8, '9': 0 };

function jong(word) {
  const ch = String(word).trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (ch in DIGIT_JONG) return DIGIT_JONG[ch];
  return 0;
}

// j('나이트', '을') -> '나이트를', j('룩', '으로') -> '룩으로'
export function j(word, p) {
  const b = jong(word);
  const has = b !== 0;
  switch (p) {
    case '을': case '를': return word + (has ? '을' : '를');
    case '이': case '가': return word + (has ? '이' : '가');
    case '은': case '는': return word + (has ? '은' : '는');
    case '과': case '와': return word + (has ? '과' : '와');
    case '으로': case '로': return word + (has && b !== 8 ? '으로' : '로');
    default: return word + p;
  }
}

export const pk = (type) => PIECE_KO[type];
// "e5의 나이트"
export const at = (type, sq) => `${sq}의 ${PIECE_KO[type]}`;

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// 수 하나를 쉬운 말로: "나이트를 f3으로 옮기는 수", "비숍으로 e5의 폰을 잡는 수"
export function moveNoun(m) {
  if (m.flags && m.flags.includes('k')) return '킹사이드 캐슬링';
  if (m.flags && m.flags.includes('q')) return '퀸사이드 캐슬링';
  const p = PIECE_KO[m.piece];
  if (m.captured) return `${j(p, '로')} ${j(at(m.captured, m.to), '을')} 잡는 수`;
  if (m.promotion) return `폰을 ${m.to}에서 ${j(PIECE_KO[m.promotion], '로')} 승급하는 수`;
  return `${j(p, '을')} ${j(m.to, '로')} 옮기는 수`;
}

// "나이트로 e5의 폰을 잡으면" / "나이트를 f3으로 옮기면"
export function moveIf(m) {
  if (m.flags && (m.flags.includes('k') || m.flags.includes('q'))) return `${moveNoun(m)}을 하면`;
  const p = PIECE_KO[m.piece];
  if (m.captured) return `${j(p, '로')} ${j(at(m.captured, m.to), '을')} 잡으면`;
  return `${j(p, '을')} ${j(m.to, '로')} 옮기면`;
}

const LETTER = { a: '에이', b: '비', c: '씨', d: '디', e: '이', f: '에프', g: '지', h: '에이치' };
const NUM = { 1: '일', 2: '이', 3: '삼', 4: '사', 5: '오', 6: '육', 7: '칠', 8: '팔' };

// 음성으로 읽을 때 "e5" -> "이 오" 처럼 바꿔줌
export function toSpeech(text) {
  return String(text)
    .replace(/[⚠️✅❌💡👍🎉♟️🔥⭐]/gu, '')
    .replace(/\b([a-h])([1-8])\b/g, (_, f, r) => `${LETTER[f]} ${NUM[r]}`)
    .replace(/%/g, '퍼센트');
}

export function colorKo(c) {
  return c === 'w' ? '백' : '흑';
}

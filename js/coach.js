// 내장 선생님: 상황 요약기의 사실만 가지고 친절한 설명을 만든다.
import { j, pk, at, pick, moveNoun, moveIf, PIECE_KO, VALUE } from './korean.js?v=20261204183811';

// [룩, 퀸] -> '룩과 퀸을'
function listObj(targets) {
  const n = targets.map((t) => pk(t.type));
  const last = n.pop();
  return (n.length ? n.map((x) => j(x, '와')).join(' ') + ' ' : '') + j(last, '을');
}
function listSubj(targets) {
  const n = targets.map((t) => pk(t.type));
  const last = n.pop();
  return (n.length ? n.map((x) => j(x, '와')).join(' ') + ' ' : '') + j(last, '이');
}

const pct = (x) => Math.round(x);

const HANG_WHY = {
  undefended: '지켜주는 기물 없이 공격받고 있어요.',
  cheaper: '더 싼 상대 기물에게 공격받고 있어요.',
  outnumbered: '지키는 기물보다 공격하는 기물이 더 많아요.',
};

const PRAISE_BEST = ['최고의 수예요!', '완벽해요! 엔진도 같은 수를 골랐어요.', '아주 좋아요, 정확한 수예요.', '훌륭해요! 딱 그 수예요.'];
const PRAISE_GOOD = ['좋은 수예요.', '좋아요, 잘 두고 있어요.', '괜찮은 수예요.', '좋은 판단이에요.'];
const OK_WORDS = ['나쁘지 않은 수예요.', '두어도 되는 수예요.', '무난한 수예요.'];

// 좋은 수의 이유 (사실 기반)
function goodReasons(f) {
  const r = [];
  const ft = f.features;
  if (ft.mate) r.push('체크메이트! 게임을 끝냈어요.');
  if (ft.fork.length >= 2) r.push(`포크예요! ${j(pk(f.moveType), '로')} ${listObj(ft.fork)} 동시에 노리고 있어요.`);
  if (ft.capture && !f.movedHanging) r.push(`상대의 ${j(pk(ft.capture), '을')} 안전하게 잡았어요.`);
  else if (ft.capture && VALUE[ft.capture] >= VALUE[f.moveType]) r.push(`${j(pk(ft.capture), '을')} 잡았어요. 상대가 다시 잡아도 손해 없는 교환이에요.`);
  if (f.savedPiece) r.push(`공격받던 ${j(at(f.savedPiece.type, f.savedPiece.square), '을')} 잘 지켜냈어요.`);
  if (ft.castle) r.push('캐슬링으로 킹을 안전한 곳에 숨겼어요. 아주 좋은 습관이에요.');
  if (ft.development) r.push(`${j(pk(f.moveType), '을')} 전개했어요. 오프닝에서는 나이트와 비숍을 먼저 꺼내는 게 기본이에요.`);
  if (ft.centerPawn) r.push('중앙 폰을 전진시켜 가운데를 차지했어요. 중앙을 잡으면 기물들이 활동하기 좋아져요.');
  if (ft.check && !ft.mate) r.push('체크로 상대 킹을 압박했어요.');
  if (ft.promotion) r.push(`폰이 ${j(pk(ft.promotion), '로')} 승급했어요!`);
  return r;
}

function cautionNotes(f) {
  const ft = f.features;
  const r = [];
  if (ft.earlyQueen) r.push('다만 오프닝에서 퀸을 너무 일찍 꺼내면 상대 기물에게 쫓겨 다니기 쉬워요.');
  if (ft.kingWalk) r.push('킹을 캐슬링 없이 움직이면 캐슬링을 못 하게 될 수 있어요. 조심해요.');
  return r;
}

// 놓친 기회 설명
function missedText(missed) {
  if (!missed) return null;
  const m = missed.move;
  if (missed.mateIn) return `사실 ${moveIf(m)} ${missed.mateIn === 1 ? '바로' : missed.mateIn + '수 만에'} 체크메이트할 수 있었어요!`;
  if (missed.features.fork.length >= 2) return `${moveIf(m)} 포크로 ${listObj(missed.features.fork)} 동시에 노릴 수 있었어요.`;
  if (missed.freeCapture) return `${moveIf(m)} 상대 ${j(pk(m.captured), '을')} 공짜로 얻을 수 있었어요.`;
  if (missed.savesPiece) return `먼저 공격받던 ${j(pk(m.piece), '을')} 피하는 게 좋았어요. ${j(moveNoun(m), '이')} 더 좋았어요.`;
  if (missed.features.castle) return `여기서는 ${j(moveNoun(m), '이')} 더 좋았어요. 킹을 먼저 안전하게 해요.`;
  if (missed.features.development) return `여기서는 ${j(moveNoun(m), '이')} 더 좋았어요. 기물 전개가 먼저예요.`;
  return `더 좋은 수는 ${moveNoun(m)}였어요.`;
}

// 실수의 원인
function mistakeCause(f) {
  if (f.oppMate) return `이 수 다음에 상대가 ${f.oppMate === 1 ? '바로' : f.oppMate + '수 만에'} 체크메이트를 할 수 있어요!`;
  if (f.movedHanging && f.oppBest && f.oppBest.to === f.movedHanging.square) {
    const h = f.movedHanging;
    const why = HANG_WHY[h.reason];
    return `방금 옮긴 ${j(at(h.type, h.square), '이')} ${why} 상대가 ${j(pk(f.oppBest.piece), '로')} 잡을 수 있어요.`;
  }
  const hang = [...f.newlyHanging, ...f.leftHanging].find((h) => f.oppBest && f.oppBest.to === h.square);
  if (hang) {
    const was = f.leftHanging.includes(hang) ? '이미 공격받고 있었는데 그대로 뒀어요' : '이 수로 무방비 상태가 됐어요';
    return `${j(at(hang.type, hang.square), '이')} ${was}. 상대가 ${j(pk(f.oppBest.piece), '로')} 잡을 수 있어요.`;
  }
  if (f.oppBestFork.length >= 2 && f.oppBest) {
    return `상대에게 포크 기회를 줬어요. 상대가 ${moveIf(f.oppBest)} ${listObj(f.oppBestFork)} 동시에 노리게 돼요.`;
  }
  if (f.oppBest && f.oppBest.captured) {
    return `상대가 ${j(pk(f.oppBest.piece), '로')} ${j(at(f.oppBest.captured, f.oppBest.to), '을')} 잡아서 이득을 볼 수 있어요.`;
  }
  if (f.oppBest && f.oppBest.san.includes('+')) return '상대에게 강한 체크 공격을 허용하게 돼요.';
  return null;
}

// 사용자 수에 대한 코멘트
// mode: 'all' = 매 수 코칭, 'key' = 중요한 수만
export function commentUserMove(f, { mode = 'all', moveCount = 0 } = {}) {
  const out = { cls: f.cls, lines: [], arrows: [], marks: [], stop: false, speak: true };
  const reasons = goodReasons(f);
  const cautions = cautionNotes(f);
  const winLine = `승률이 ${pct(f.winBefore)}%에서 ${pct(f.winAfter)}%로 떨어졌어요.`;

  switch (f.cls) {
    case 'best':
    case 'excellent': {
      out.lines.push(f.cls === 'best' ? pick(PRAISE_BEST) : pick(PRAISE_GOOD));
      if (reasons[0]) out.lines.push(reasons[0]);
      out.lines.push(...cautions);
      if (mode === 'key' && !reasons.length && !cautions.length) out.speak = false;
      break;
    }
    case 'good': {
      out.lines.push(pick(PRAISE_GOOD));
      if (reasons[0]) out.lines.push(reasons[0]);
      out.lines.push(...cautions);
      const mt = f.missed && (f.missed.mateIn || f.missed.freeCapture || f.missed.features.fork.length >= 2) ? missedText(f.missed) : null;
      if (mt) { out.lines.push(mt); out.arrows.push([f.missed.move.from, f.missed.move.to, 'green']); }
      if (mode === 'key' && !mt && !cautions.length && !reasons.length) out.speak = false;
      break;
    }
    case 'inaccuracy': {
      out.lines.push(pick(OK_WORDS) + ' 하지만 더 좋은 수가 있었어요.');
      const cause = mistakeCause(f);
      if (cause) out.lines.push(cause);
      const mt = missedText(f.missed);
      if (mt) out.lines.push(mt);
      if (f.missed) out.arrows.push([f.missed.move.from, f.missed.move.to, 'green']);
      break;
    }
    case 'mistake':
    case 'blunder': {
      out.stop = true;
      out.lines.push(f.cls === 'blunder' ? '앗, 잠깐만요! 큰 실수예요.' : '음, 아쉬운 수예요.');
      const cause = mistakeCause(f);
      out.lines.push(cause || '이 수로 형세가 많이 나빠져요.');
      out.lines.push(winLine);
      if (f.oppBest) out.arrows.push([f.oppBest.from, f.oppBest.to, 'red']);
      const hang = f.movedHanging || f.newlyHanging[0] || f.leftHanging[0];
      if (hang) out.marks.push([hang.square, 'danger']);
      break;
    }
  }
  return out;
}

export function retryPrompt(f) {
  const lines = ['상대가 어떻게 응징하는지 보셨죠?', '다시 생각해 볼까요? 이번엔 두기 전에 체크, 잡기, 위협을 먼저 확인해 봐요.'];
  return lines;
}

export function answerText(f) {
  const mt = missedText(f.missed);
  return mt || (f.missed ? `정답은 ${moveNoun(f.missed.move)}였어요.` : '');
}

// 상대 수 코멘트 + 3초 점검 경고
export function commentOpponentMove(o, { checkWarn = true } = {}) {
  const out = { lines: [], arrows: [], marks: [], warn: false };
  const ft = o.features;
  if (ft.mate) { out.lines.push('체크메이트를 당했어요. 괜찮아요, 진 게임에서 가장 많이 배워요.'); return out; }
  if (ft.capture) out.lines.push(`상대가 ${j(pk(ft.capture), '을')} 잡았어요.`);
  if (ft.check) {
    out.lines.push('체크예요! 킹을 지켜야 해요. 피하기, 막기, 체크하는 기물 잡기 세 가지 방법이 있어요.');
    out.warn = true;
  }
  if (o.fork.length >= 2) {
    out.lines.push(`상대 ${j(pk(o.moveType), '이')} 포크를 걸었어요. ${listSubj(o.fork)} 동시에 공격받고 있어요.`);
    out.warn = true;
  }
  if (checkWarn && o.myHanging.length && !ft.check) {
    const h = o.myHanging[0];
    out.lines.push(`잠깐! ${j(at(h.type, h.square), '이')} 위험해요. ${HANG_WHY[h.reason]} 두기 전에 꼭 확인해요.`);
    out.warn = true;
  }
  for (const h of o.myHanging) out.marks.push([h.square, 'danger']);
  return out;
}

// 힌트 (1단계: 어떤 기물, 2단계: 어디로 + 이유)
export function hintText(bestMove, features, stage) {
  if (!bestMove) return { lines: ['지금은 힌트를 준비하고 있어요. 잠시만요.'], marks: [], arrows: [] };
  if (stage === 1) {
    return {
      lines: [`${j(at(bestMove.piece, bestMove.from), '을')} 한번 보세요. 이 기물로 좋은 수가 있어요.`],
      marks: [[bestMove.from, 'hint']], arrows: [],
    };
  }
  const why = [];
  if (features.mate) why.push('바로 체크메이트예요!');
  else if (features.fork.length >= 2) why.push('포크로 두 기물을 동시에 노릴 수 있어요.');
  else if (features.capture) why.push(`상대 ${j(pk(features.capture), '을')} 잡을 수 있어요.`);
  else if (features.castle) why.push('킹을 안전하게 만드는 수예요.');
  else if (features.development) why.push('기물을 전개하는 좋은 수예요.');
  else if (features.check) why.push('체크로 상대를 압박해요.');
  return { lines: [`${j(moveNoun(bestMove), '을')} 추천해요.`, ...why], marks: [], arrows: [[bestMove.from, bestMove.to, 'blue']] };
}

export function gameOverText(chess, userColor) {
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return loser === userColor
      ? ['체크메이트로 졌어요. 하지만 잘 싸웠어요!', '어디서 흐름이 바뀌었는지 기보를 다시 보면 큰 공부가 돼요.']
      : ['체크메이트! 이겼어요! 정말 잘했어요!', '다음엔 레벨을 한 단계 올려볼까요?'];
  }
  if (chess.isStalemate()) return ['스테일메이트, 무승부예요.', '이기고 있을 때는 상대 킹이 움직일 칸을 남겨줘야 해요.'];
  if (chess.isThreefoldRepetition()) return ['같은 국면이 세 번 반복돼서 무승부예요.'];
  if (chess.isInsufficientMaterial()) return ['체크메이트할 기물이 부족해서 무승부예요.'];
  return ['무승부예요.'];
}

export const GREETING = [
  '안녕하세요! 오늘도 같이 체스 공부해 봐요.',
  '제가 매 수마다 옆에서 봐 드릴게요. 실수하면 다시 둘 기회도 드려요.',
  '수를 두기 전에 항상 세 가지를 확인하는 습관을 들여요. 체크, 잡기, 위협!',
];

export const CLS_LABEL = {
  best: '최선', excellent: '좋음', good: '좋음', inaccuracy: '아쉬움', mistake: '실수', blunder: '큰 실수',
};

// ── 🎯 추천 수 해설: 왜 이 수가 1·2·3순위인지 ──
// f: analyzeUserMove 결과(그 후보 수를 뒀다고 가정), rank: 0(초록)·1(파랑)·2(주황), dropFromBest: 최선 대비 승률 차이(%p)
const RANK_NAME = ['최선', '두 번째', '세 번째'];
export function explainCandidate(f, rank, dropFromBest, bestF = null) {
  const lines = [];
  const reasons = goodReasons(f);
  // 이 수가 하는 일
  if (reasons.length) lines.push(...reasons);
  else if (f.savedPiece) lines.push(`공격받던 ${j(at(f.savedPiece.type, f.savedPiece.square), '을')} 지켜요.`);
  else lines.push('눈에 띄는 전술은 없지만, 국면을 안정적으로 유지하는 수예요.');
  // 이 수가 다음에 노리는 것
  const th = f.threat;
  if (th) {
    const what = th.mate ? '체크메이트' : th.captured && th.check ? `체크하면서 상대 ${j(pk(th.captured), '을')} 잡는 것` : th.captured ? `상대 ${j(pk(th.captured), '을')} 잡는 것` : '체크';
    lines.push(`다음 수에 ${th.san} 수로 ${what}${what.endsWith('것') ? '을' : '를'} 노려요.`);
  }
  // 공격받는 기물을 그냥 두는 수라면, 왜 괜찮은지
  const left = f.leftHanging?.[0];
  if (left && Math.round(dropFromBest) <= 3) {
    lines.push(th
      ? `${j(at(left.type, left.square), '은')} 아직 공격받고 있지만 괜찮아요. 상대가 그걸 잡으면 ${th.san} 수로 반격할 수 있어서, 엔진은 이 수가 더 낫다고 봐요.`
      : `${j(at(left.type, left.square), '은')} 아직 공격받고 있지만, 엔진 계산으로는 상대가 잡아도 손해가 크지 않아요.`);
  }
  // 순위 이유
  if (rank === 0) {
    lines.push(`엔진이 본 가장 좋은 수예요. 이 수를 두면 내 승률이 약 ${pct(f.winAfter)}%예요.`);
  } else {
    const d = Math.max(0, Math.round(dropFromBest));
    lines.push(d <= 1
      ? `초록 수와 거의 같은 수준이에요 (승률 약 ${pct(f.winAfter)}%). 취향대로 골라도 돼요.`
      : `초록 수보다 승률이 약 ${d}%p 낮아서 ${RANK_NAME[rank]}예요 (승률 약 ${pct(f.winAfter)}%).`);
    // 초록 수에는 있고 이 수에는 없는 장점 / 이 수의 약점
    const weak = mistakeCause(f);
    if (weak && d > 1) lines.push(`아쉬운 점: ${weak}`);
    if (bestF) {
      const bestGood = goodReasons(bestF);
      const mine = new Set(reasons);
      const extra = bestGood.filter((x) => !mine.has(x));
      if (extra.length && d > 1) lines.push(`초록 수는 여기에 더해 — ${extra[0]}`);
      else if (bestF.savedPiece && !f.savedPiece && d > 1) lines.push(`초록 수는 공격받던 ${j(at(bestF.savedPiece.type, bestF.savedPiece.square), '을')} 지키지만 이 수는 그대로 둬요.`);
    }
  }
  lines.push(...cautionNotes(f));
  return lines;
}

// ── 상대 수 분석: 상대 수가 좋은지/나쁜지, 무엇을 했고 무엇을 노리는지 ──
// f: analyzeUserMove를 상대 수에 적용한 결과(f.me = 상대 색), f.threat: 상대가 다음에 노리는 것
export function commentOppAnalysis(f) {
  const lines = [];
  const ft = f.features;
  const myBefore = 100 - f.winBefore;
  const myAfter = 100 - f.winAfter;
  // 상대 수가 한 일
  if (ft.mate) lines.push('상대가 체크메이트했어요.');
  else {
    if (ft.fork.length >= 2) lines.push(`포크예요! 상대 ${j(pk(f.moveType), '이')} 내 ${listObj(ft.fork)} 동시에 노려요.`);
    if (ft.capture) lines.push(`상대가 내 ${j(pk(ft.capture), '을')} 잡았어요.`);
    if (f.savedPiece) lines.push(`상대가 공격받던 ${j(at(f.savedPiece.type, f.savedPiece.square), '을')} 피했어요.`);
    if (ft.castle) lines.push('상대가 캐슬링으로 킹을 안전한 곳에 숨겼어요.');
    if (ft.development) lines.push(`상대가 ${j(pk(f.moveType), '을')} 전개했어요.`);
    if (ft.centerPawn) lines.push('상대가 중앙 폰을 전진시켜 가운데를 차지했어요.');
    if (ft.check) lines.push('상대가 체크했어요! 먼저 킹을 지켜야 해요.');
    if (ft.promotion) lines.push(`상대 폰이 ${j(pk(ft.promotion), '로')} 승급했어요.`);
    if (ft.earlyQueen) lines.push('상대가 퀸을 일찍 꺼냈어요. 퀸을 공격하면서 내 기물을 전개할 기회예요.');
  }
  // 상대가 노리는 것
  const th = f.threat;
  if (th && !ft.mate) {
    const what = th.mate ? '체크메이트' : th.captured && th.check ? `체크하면서 내 ${j(pk(th.captured), '을')} 잡는 것` : th.captured ? `내 ${j(pk(th.captured), '을')} 잡는 것` : '체크';
    lines.push(`상대는 다음에 ${th.san} 수로 ${what}${what.endsWith('것') ? '을' : '를'} 노려요.`);
  }
  // 수의 질
  const d = Math.round(myAfter - myBefore);
  if (['mistake', 'blunder'].includes(f.cls)) {
    lines.push(`상대가 ${f.cls === 'blunder' ? '큰 실수' : '실수'}를 했어요! 내 승률이 ${Math.round(myBefore)}%에서 ${Math.round(myAfter)}%로 올랐어요.`);
    if (f.missed?.freeCapture || f.newlyHanging?.length || f.movedHanging) lines.push('공짜로 잡을 수 있는 기물이 있는지 살펴보세요. 막히면 💡 힌트를 눌러요.');
    else lines.push('지금 좋은 기회가 있어요. 찾아보세요! 막히면 💡 힌트를 눌러요.');
  } else if (f.cls === 'inaccuracy') {
    lines.push(`상대가 조금 아쉬운 수를 뒀어요 (내 승률 ${d > 0 ? '+' : ''}${d}%p).`);
  } else {
    lines.push(f.cls === 'best' ? '상대가 정확한 수를 뒀어요. 방심하지 말아요.' : '상대가 괜찮은 수를 뒀어요.');
  }
  return lines;
}

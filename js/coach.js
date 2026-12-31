// 내장 선생님: 상황 요약기의 사실만 가지고 친절한 설명을 만든다.
import { t as _t, LANG } from './i18n.js?v=20261229085707';
import { j, pk, at, pick, moveNoun, moveIf, listWords, PIECE_KO, VALUE } from './korean.js?v=20261229085707';

const KOR = LANG === 'ko';
// [룩, 퀸] -> '룩과 퀸을'
function listObj(targets) {
  const n = targets.map((t) => pk(t.type));
  if (!KOR) return listWords(n);
  const last = n.pop();
  return (n.length ? n.map((x) => j(x, '와')).join(' ') + ' ' : '') + j(last, '을');
}
function listSubj(targets) {
  const n = targets.map((t) => pk(t.type));
  if (!KOR) return listWords(n);
  const last = n.pop();
  return (n.length ? n.map((x) => j(x, '와')).join(' ') + ' ' : '') + j(last, '이');
}

const pct = (x) => Math.round(x);

const HANG_WHY = {
  undefended: _t('c.c41dcbc2'),
  cheaper: _t('c.c5517406'),
  outnumbered: _t('c.6fdda0b8'),
};

const PRAISE_BEST = [_t('c.692d96b4'), _t('c.f2fe97b9'), _t('c.8f79c4ba'), _t('c.890ec9b1')];
const PRAISE_GOOD = [_t('c.58a8df77'), _t('c.2ef62926'), _t('c.a594c66d'), _t('c.42da9573')];
const OK_WORDS = [_t('c.3c03f858'), _t('c.60922613'), _t('c.0c06dece')];

// 좋은 수의 이유 (사실 기반)
function goodReasons(f) {
  const r = [];
  const ft = f.features;
  if (ft.mate) r.push(_t('c.2ab939ca'));
  if (ft.fork.length >= 2) r.push(_t('c.2ad4df8a', j(pk(f.moveType), '로'), listObj(ft.fork)));
  if (ft.capture && !f.movedHanging) r.push(_t('c.0d28c842', j(pk(ft.capture), '을')));
  else if (ft.capture && VALUE[ft.capture] >= VALUE[f.moveType]) r.push(_t('c.dbcf8f27', j(pk(ft.capture), '을')));
  if (f.savedPiece) r.push(_t('c.ce0f24e8', j(at(f.savedPiece.type, f.savedPiece.square), '을')));
  if (ft.castle) r.push(_t('c.0cd51ffb'));
  if (ft.development) r.push(_t('c.7b78f731', j(pk(f.moveType), '을')));
  if (ft.centerPawn) r.push(_t('c.02df46b3'));
  if (ft.check && !ft.mate) r.push(_t('c.7c168d9b'));
  if (ft.promotion) r.push(_t('c.7ea06a08', j(pk(ft.promotion), '로')));
  return r;
}

function cautionNotes(f) {
  const ft = f.features;
  const r = [];
  if (ft.earlyQueen) r.push(_t('c.96bd7ff0'));
  if (ft.kingWalk) r.push(_t('c.701fe326'));
  return r;
}

// 놓친 기회 설명
function missedText(missed) {
  if (!missed) return null;
  const m = missed.move;
  if (missed.mateIn) return _t('c.63638eb6', moveIf(m), missed.mateIn === 1 ? _t('c.a5c61530') : _t('c.6c2c98c2', missed.mateIn));
  if (missed.features.fork.length >= 2) return _t('c.1c127ad4', moveIf(m), listObj(missed.features.fork));
  if (missed.freeCapture) return _t('c.ccd59294', moveIf(m), j(pk(m.captured), '을'));
  if (missed.savesPiece) return _t('c.333d55cf', j(pk(m.piece), '을'), j(moveNoun(m), '이'));
  if (missed.features.castle) return _t('c.6cfc0317', j(moveNoun(m), '이'));
  if (missed.features.development) return _t('c.1ffdcbe4', j(moveNoun(m), '이'));
  return _t('c.322025f1', moveNoun(m));
}

// 실수의 원인
function mistakeCause(f) {
  if (f.oppMate) return _t('c.110e39f7', f.oppMate === 1 ? _t('c.a5c61530') : _t('c.6c2c98c2', f.oppMate));
  if (f.movedHanging && f.oppBest && f.oppBest.to === f.movedHanging.square) {
    const h = f.movedHanging;
    const why = HANG_WHY[h.reason];
    return _t('c.c52e773d', j(at(h.type, h.square), '이'), why, j(pk(f.oppBest.piece), '로'));
  }
  const hang = [...f.newlyHanging, ...f.leftHanging].find((h) => f.oppBest && f.oppBest.to === h.square);
  if (hang) {
    const was = f.leftHanging.includes(hang) ? _t('c.21d7726b') : _t('c.3664db4a');
    return _t('c.a46f579d', j(at(hang.type, hang.square), '이'), was, j(pk(f.oppBest.piece), '로'));
  }
  if (f.oppBestFork.length >= 2 && f.oppBest) {
    return _t('c.32d12af9', moveIf(f.oppBest), listObj(f.oppBestFork));
  }
  if (f.oppBest && f.oppBest.captured) {
    return _t('c.2a67a609', j(pk(f.oppBest.piece), '로'), j(at(f.oppBest.captured, f.oppBest.to), '을'));
  }
  if (f.oppBest && f.oppBest.san.includes('+')) return _t('c.637047ed');
  return null;
}

// 사용자 수에 대한 코멘트
// mode: 'all' = 매 수 코칭, 'key' = 중요한 수만
export function commentUserMove(f, { mode = 'all', moveCount = 0 } = {}) {
  const out = { cls: f.cls, lines: [], arrows: [], marks: [], stop: false, speak: true };
  const reasons = goodReasons(f);
  const cautions = cautionNotes(f);
  const winLine = _t('c.505a7f0d', pct(f.winBefore), pct(f.winAfter));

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
      out.lines.push(pick(OK_WORDS) + _t('c.a9511bce'));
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
      out.lines.push(f.cls === 'blunder' ? _t('c.50e8f4a4') : _t('c.84d5aaec'));
      const cause = mistakeCause(f);
      out.lines.push(cause || _t('c.93661f11'));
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
  const lines = [_t('c.fbf265f2'), _t('c.c38e8e4c')];
  return lines;
}

export function answerText(f) {
  const mt = missedText(f.missed);
  return mt || (f.missed ? _t('c.5bac462f', moveNoun(f.missed.move)) : '');
}

// 상대 수 코멘트 + 3초 점검 경고
export function commentOpponentMove(o, { checkWarn = true } = {}) {
  const out = { lines: [], arrows: [], marks: [], warn: false };
  const ft = o.features;
  if (ft.mate) { out.lines.push(_t('c.851cef86')); return out; }
  if (ft.capture) out.lines.push(_t('c.79c43860', j(pk(ft.capture), '을')));
  if (ft.check) {
    out.lines.push(_t('c.3807c4d0'));
    out.warn = true;
  }
  if (o.fork.length >= 2) {
    out.lines.push(_t('c.79856527', j(pk(o.moveType), '이'), listSubj(o.fork)));
    out.warn = true;
  }
  if (checkWarn && o.myHanging.length && !ft.check) {
    const h = o.myHanging[0];
    out.lines.push(_t('c.e2653d1f', j(at(h.type, h.square), '이'), HANG_WHY[h.reason]));
    out.warn = true;
  }
  for (const h of o.myHanging) out.marks.push([h.square, 'danger']);
  return out;
}

// 힌트 (1단계: 어떤 기물, 2단계: 어디로 + 이유)
export function hintText(bestMove, features, stage) {
  if (!bestMove) return { lines: [_t('c.42d42328')], marks: [], arrows: [] };
  if (stage === 1) {
    return {
      lines: [_t('c.4866fbd1', j(at(bestMove.piece, bestMove.from), '을'))],
      marks: [[bestMove.from, 'hint']], arrows: [],
    };
  }
  const why = [];
  if (features.mate) why.push(_t('c.975ff579'));
  else if (features.fork.length >= 2) why.push(_t('c.557d285e'));
  else if (features.capture) why.push(_t('c.18e7be3d', j(pk(features.capture), '을')));
  else if (features.castle) why.push(_t('c.a419fd63'));
  else if (features.development) why.push(_t('c.d1bdc4fc'));
  else if (features.check) why.push(_t('c.22038ca0'));
  return { lines: [_t('c.da5dfd63', j(moveNoun(bestMove), '을')), ...why], marks: [], arrows: [[bestMove.from, bestMove.to, 'blue']] };
}

export function gameOverText(chess, userColor) {
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return loser === userColor
      ? [_t('c.26a2f2ea'), _t('c.36daf55c')]
      : [_t('c.55e1d850'), _t('c.987908cf')];
  }
  if (chess.isStalemate()) return [_t('c.dff0910f'), _t('c.05767eac')];
  if (chess.isThreefoldRepetition()) return [_t('c.8afb8381')];
  if (chess.isInsufficientMaterial()) return [_t('c.20c3edbb')];
  return [_t('c.76b208bc')];
}

export const GREETING = [
  _t('c.84bb8aa1'),
  _t('c.fb165e68'),
  _t('c.b27e997b'),
];

export const CLS_LABEL = {
  best: _t('c.2b071ee8'), excellent: _t('c.5cd0d95b'), good: _t('c.5cd0d95b'), inaccuracy: _t('c.454facad'), mistake: _t('c.4193cb5a'), blunder: _t('c.e34bfa50'),
};

// ── 🎯 추천 수 해설: 왜 이 수가 1·2·3순위인지 ──
// f: analyzeUserMove 결과(그 후보 수를 뒀다고 가정), rank: 0(초록)·1(파랑)·2(주황), dropFromBest: 최선 대비 승률 차이(%p)
const RANK_NAME = [_t('c.2b071ee8'), _t('c.39ea7855'), _t('c.10ad6f70')];
export function explainCandidate(f, rank, dropFromBest, bestF = null) {
  const lines = [];
  const reasons = goodReasons(f);
  // 이 수가 하는 일
  if (reasons.length) lines.push(...reasons);
  else if (f.savedPiece) lines.push(_t('c.c39fc445', j(at(f.savedPiece.type, f.savedPiece.square), '을')));
  else lines.push(_t('c.0b580f0d'));
  // 이 수가 다음에 노리는 것
  const th = f.threat;
  if (th) {
    const what = th.mate ? _t('c.909a2be8') : th.captured && th.check ? _t('c.4558dbec', j(pk(th.captured), '을')) : th.captured ? _t('c.909b1cc8', j(pk(th.captured), '을')) : _t('c.095acd9a');
    lines.push(_t('c.f476f8af', th.san, what, what.endsWith(_t('c.752f3f56')) ? '을' : '를'));
  }
  // 공격받는 기물을 그냥 두는 수라면, 왜 괜찮은지
  const left = f.leftHanging?.[0];
  if (left && Math.round(dropFromBest) <= 3) {
    lines.push(th
      ? _t('c.5f4c0f0e', j(at(left.type, left.square), '은'), th.san)
      : _t('c.7a8481e4', j(at(left.type, left.square), '은')));
  }
  // 순위 이유
  if (rank === 0) {
    lines.push(_t('c.c1159d2b', pct(f.winAfter)));
  } else {
    const d = Math.max(0, Math.round(dropFromBest));
    lines.push(d <= 1
      ? _t('c.81fbc66b', pct(f.winAfter))
      : _t('c.ef467472', d, RANK_NAME[rank], pct(f.winAfter)));
    // 초록 수에는 있고 이 수에는 없는 장점 / 이 수의 약점
    const weak = mistakeCause(f);
    if (weak && d > 1) lines.push(_t('c.868f3fbe', weak));
    if (bestF) {
      const bestGood = goodReasons(bestF);
      const mine = new Set(reasons);
      const extra = bestGood.filter((x) => !mine.has(x));
      if (extra.length && d > 1) lines.push(_t('c.52e1bab8', extra[0]));
      else if (bestF.savedPiece && !f.savedPiece && d > 1) lines.push(_t('c.93250c82', j(at(bestF.savedPiece.type, bestF.savedPiece.square), '을')));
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
  if (ft.mate) lines.push(_t('c.6d2b9ee1'));
  else {
    if (ft.fork.length >= 2) lines.push(_t('c.33336958', j(pk(f.moveType), '이'), listObj(ft.fork)));
    if (ft.capture) lines.push(_t('c.eb1c2df3', j(pk(ft.capture), '을')));
    if (f.savedPiece) lines.push(_t('c.5dc724d4', j(at(f.savedPiece.type, f.savedPiece.square), '을')));
    if (ft.castle) lines.push(_t('c.baad2ef6'));
    if (ft.development) lines.push(_t('c.24a379c8', j(pk(f.moveType), '을')));
    if (ft.centerPawn) lines.push(_t('c.073b87a9'));
    if (ft.check) lines.push(_t('c.8aef267a'));
    if (ft.promotion) lines.push(_t('c.093fd7cf', j(pk(ft.promotion), '로')));
    if (ft.earlyQueen) lines.push(_t('c.630d707c'));
  }
  // 상대가 노리는 것
  const th = f.threat;
  if (th && !ft.mate) {
    const what = th.mate ? _t('c.909a2be8') : th.captured && th.check ? _t('c.62a2a3e3', j(pk(th.captured), '을')) : th.captured ? _t('c.468eb0ac', j(pk(th.captured), '을')) : _t('c.095acd9a');
    lines.push(_t('c.60b0148d', th.san, what, what.endsWith(_t('c.752f3f56')) ? '을' : '를'));
  }
  // 수의 질
  const d = Math.round(myAfter - myBefore);
  if (['mistake', 'blunder'].includes(f.cls)) {
    lines.push(_t('c.0e8dab95', f.cls === 'blunder' ? _t('c.e34bfa50') : _t('c.4193cb5a'), Math.round(myBefore), Math.round(myAfter)));
    if (f.missed?.freeCapture || f.newlyHanging?.length || f.movedHanging) lines.push(_t('c.5feb9b71'));
    else lines.push(_t('c.02e030f7'));
  } else if (f.cls === 'inaccuracy') {
    lines.push(_t('c.aabdde31', d > 0 ? '+' : '', d));
  } else {
    lines.push(f.cls === 'best' ? _t('c.063f143d') : _t('c.f88a9afd'));
  }
  return lines;
}

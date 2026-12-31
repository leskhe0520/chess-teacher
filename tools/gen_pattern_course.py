"""전술 패턴 사전 생성: js/lessons-patterns.js
오프라인 문제(js/puzzles-data.js)에서 주제별로 예제를 골라, 설명 + 직접 풀기 장면으로 만든다."""
import json, re, chess, random, sys
sys.path.insert(0, 'tools')
from ko import j, js
from ml import TEMPLATES, M, T, join, piece, pdef, moves_n, finalize, save_overlay
from tpl_common import level
import tpl_patterns as TP
from tpl_patterns import INTRO_EN
random.seed(7)
src = open('js/puzzles-data.js').read()
P = json.loads(src[src.index('= [') + 2:src.rindex(']') + 1])
rows = [dict(id=r[0], fen=r[1], last=r[2], lastSan=r[3], sol=r[4].split(), th=r[5].split(','), rating=r[6]) for r in P]

PIECE_KO = {chess.PAWN: '폰', chess.KNIGHT: '나이트', chess.BISHOP: '비숍', chess.ROOK: '룩', chess.QUEEN: '퀸', chess.KING: '킹'}
def san_line(fen, sol):
    b = chess.Board(fen); out = []
    for u in sol:
        m = chess.Move.from_uci(u); out.append(b.san(m)); b.push(m)
    return out

VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
def material(b, color):
    return sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == color)
def explain(fen, sol, sans, is_mate, n):
    """정답 첫 수가 무엇을 하는지 국면에서 직접 읽어 설명한다."""
    b = chess.Board(fen); me = b.turn
    m0 = chess.Move.from_uci(sol[0]); mover = b.piece_at(m0.from_square)
    cap = b.piece_at(m0.to_square)
    parts = []
    san = sans[0]
    b1 = b.copy(); b1.push(m0)
    if b1.is_checkmate(): return T('P_MATE1', san=san)
    what = []
    if b.gives_check(m0): what.append(T('W_CHECK'))
    if cap: what.append(T('W_CAP', piece=piece(cap.piece_type), pd=pdef(cap.piece_type)))
    # 이 기물이 새로 노리는 값진 표적 (포크)
    tg = []
    for sq in b1.attacks(m0.to_square):
        p = b1.piece_at(sq)
        if p and p.color != me and p.piece_type != chess.KING and (VAL[p.piece_type] > VAL[mover.piece_type] or not b1.attackers(not me, sq)):
            tg.append(T('TG', sq=chess.square_name(sq), piece=piece(p.piece_type), pd=pdef(p.piece_type)))
    if b.gives_check(m0) and tg: parts.append(T('P_CHECK_TG', san=san, tg=_tgj(tg[:2], 'TGJ1', ', ')))
    elif len(tg) >= 2: parts.append(T('P_FORK', san=san, tg=_tgj(tg[:3], 'TGJ1', ' · ')))
    elif what: parts.append(T('P_WHAT', san=san, what=join(T('W_AND'), what)))
    elif b1.is_check() is False and not cap: parts.append(T('P_QUIET', san=san))
    if not cap and b1.attackers(not me, m0.to_square) and not b1.attackers(me, m0.to_square) and VAL[mover.piece_type] >= 3:
        parts.append(T('P_SAC', piece=piece(mover.piece_type), pd=pdef(mover.piece_type)))
    end = b.copy()
    for u in sol: end.push(chess.Move.from_uci(u))
    if is_mate: parts.append(T('P_MATEN', n=n, nm=moves_n(n)))
    else:
        gain = (material(end, me) - material(end, not me)) - (material(b, me) - material(b, not me))
        if gain >= 1: parts.append(T('P_GAIN', gain=gain))
        else: parts.append(T('P_POS'))
    return _sp(parts)

def _sp(parts):
    # 한국어·유럽어는 공백, 일본어·중국어는 붙여 쓴다
    out = join(' ', parts)
    return M({l: (''.join(p[l] for p in parts) if l in ('ja', 'zh') else out[l]) for l in out})

def _tgj(items, last_key, ko_sep):
    # 한국어: 구분자로 잇기 / 다른 언어: 'A, B and C'
    sep2 = T('TGJ2'); lastj = T(last_key)
    res = {}
    for l in M.of('').keys():
        xs = [x[l] for x in items]
        if l == 'ko': res[l] = ko_sep.join(xs)
        elif len(xs) == 1: res[l] = xs[0]
        else: res[l] = sep2[l].join(xs[:-1]) + lastj[l] + xs[-1]
    return M(res)

def example(r, theme, k, mixq=False):
    b = chess.Board(r['fen'])
    sans = san_line(r['fen'], r['sol'])
    m0 = chess.Move.from_uci(r['sol'][0])
    n = (len(sans) + 1) // 2
    mate = 'mateIn' in ','.join(r['th']) and chess.Board(r['fen']).copy() is not None
    final = chess.Board(r['fen'])
    for u in r['sol']: final.push(chess.Move.from_uci(u))
    is_mate = final.is_checkmate()
    hint = T('H_' + theme) if ('H_' + theme) in TEMPLATES else T('H_default')
    xhint = T('H_mixq') if mixq else hint
    last = chess.Move.from_uci(r['last']) if r.get('last') else None
    x = T('EX_X', k=k, tm=T('TM_w' if b.turn else 'TM_b'), last=r['lastSan'], hint=xhint)
    ok = T('OK_PRE', line=' '.join(sans)) + explain(r['fen'], r['sol'], sans, is_mate, n)
    st = {'fen': r['fen'], 'seq': ' '.join(sans), 'x': x, 'ok': ok, 'no': hint, 'or': 'w' if b.turn else 'b'}
    if last: st['hb'] = chess.square_name(last.from_square) + ' ' + chess.square_name(last.to_square)
    if is_mate: st['mate'] = True
    return st

THEMES = [
  ('hangingPiece', '공짜 기물 잡기', '지켜지지 않은 기물을 놓치지 않기', '실전에서 가장 많이 나오는 전술은 화려한 희생이 아니라 "공짜 기물"이에요. 상대가 수를 둘 때마다 ① 방금 움직인 기물이 무엇을 비웠는지 ② 지켜지지 않은 기물이 생겼는지를 확인하세요. 상대 기물마다 "누가 지키고 있나"를 세는 습관이 1차 관문이에요.'),
  ('fork', '포크 패턴', '나이트·퀸·폰 포크', '포크는 한 기물이 두 목표를 동시에 노리는 기술이에요. 목표가 될 만한 것은 킹, 지켜지지 않은 기물, 나보다 값진 기물이에요. 나이트 포크는 목표 두 개가 같은 색 칸에 있을 때(나이트는 매번 색이 바뀌니까) 특히 잘 나와요. 체크 포크(로열 포크)는 상대가 피할 수밖에 없어서 가장 강해요.'),
  ('pin', '핀 패턴', '묶고, 공격하고, 잡는다', '핀을 걸었다면 다음 할 일은 묶인 기물을 더 공격하는 거예요. 폰으로 공격하면 특히 좋아요. 묶인 기물은 도망칠 수 없고, 지키는 기물도 줄어들어요. 반대로 내 기물이 핀당하면 바로 풀 방법(킹 옮기기, 사이 막기, 핀한 기물 쫓기)을 찾으세요.'),
  ('skewer', '스큐어 패턴', '앞을 비키게 하고 뒤를 잡는다', '스큐어는 룩·비숍·퀸이 같은 줄에 선 상대 기물 두 개를 꿰는 기술이에요. 앞의 기물이 더 값지면(킹·퀸) 비킬 수밖에 없고 뒤의 기물이 떨어져요. 엔드게임에서 킹과 룩이 같은 줄에 서면 특히 자주 나와요.'),
  ('discoveredAttack', '디스커버드 어택 패턴', '비키면서 공격하기', '앞을 막던 기물이 비켜서면 뒤의 룩·비숍·퀸이 공격하게 돼요. 비키는 기물이 체크나 다른 공격까지 하면 상대는 두 가지를 동시에 막아야 해요. 내 장거리 기물 앞에 내 기물이 하나 서 있다면 늘 이 기회를 찾아보세요.'),
  ('doubleCheck', '더블 체크 패턴', '막을 수 없는 체크', '두 기물이 동시에 체크하면 막거나 잡는 방법으로는 풀 수 없고 킹이 움직여야 해요. 그래서 더블 체크는 상대 킹이 갈 곳이 적을 때 메이트로 이어지기 쉬워요. 디스커버드 체크를 걸 때 움직이는 기물도 체크하게 만들 수 있는지 보세요.'),
  ('backRankMate', '백랭크 메이트 패턴', '마지막 줄의 약점', '캐슬링한 킹 앞의 폰 세 개가 그대로 있고 마지막 줄을 지키는 기물이 없으면, 룩이나 퀸 한 번의 체크로 끝날 수 있어요. 공격할 때는 마지막 줄을 지키는 기물을 먼저 떼어내고(굴절), 수비할 때는 미리 숨구멍(h3·h6)을 만들어 두세요.'),
  ('mateIn1', '한 수 메이트 모음', '보는 순간 찾기', '한 수 메이트는 패턴 인식 훈련이에요. 상대 킹 주변 칸을 하나씩 보면서 "이 칸은 누가 막고 있나"를 세고, 남은 칸을 모두 덮는 체크를 찾으세요. 많이 풀수록 실전에서 메이트를 놓치지 않아요.'),
  ('mateIn2', '두 수 메이트 모음', '첫 수로 응수를 좁힌다', '두 수 메이트의 첫 수는 보통 체크·희생·조용한 그물 수예요. 상대가 둘 수 있는 응수가 하나뿐이거나, 어떤 응수를 해도 메이트가 되는 수를 찾으세요. 첫 수를 찾을 때는 "상대 킹이 도망칠 칸을 하나 더 막는 수"를 떠올려 보세요.'),
  ('mateIn3', '세 수 메이트 모음', '체크로 몰아가기', '세 수 메이트는 체크를 이어 가며 상대 킹을 내 기물이 기다리는 곳으로 몰아가는 경우가 많아요. 희생을 두려워하지 말고, 상대의 모든 응수를 끝까지 확인하세요.'),
  ('sacrifice', '희생 패턴', '주고 더 크게 받는다', '희생은 기물을 내주고 메이트나 더 큰 물질, 결정적인 공격을 얻는 수예요. 희생하기 전에는 ① 상대가 희생을 받으면 어떻게 되나 ② 받지 않으면 어떻게 되나를 둘 다 읽으세요. 상대 킹 주변의 방패(폰·나이트)를 부수는 희생이 가장 흔해요.'),
  ('quietMove', '조용한 결정타', '체크도 잡기도 아닌 수', '강한 선수와 약한 선수를 가르는 수가 조용한 수예요. 상대가 막을 수 없는 위협(메이트·기물 이득)을 두 개 동시에 만들거나, 상대의 유일한 수비를 미리 막는 수예요. 체크·잡기를 다 봤는데 답이 없으면 조용한 수를 찾아보세요.'),
  ('promotion', '승진 전술', '마지막 한 칸', '7번째 줄까지 온 폰은 기물 하나 이상의 가치가 있어요. 승진 칸을 막는 기물을 굴절·유인으로 떼어내거나, 체크로 시간을 벌면서 폰을 밀어요. 상대 폰이 승진 직전이라면 무엇보다 그것부터 막으세요.'),
  ('long', '긴 콤비네이션', '네 수 이상의 수순', '수순이 길어질수록 중간에 상대의 다른 응수를 놓치기 쉬워요. 각 단계마다 "상대가 할 수 있는 가장 강한 수"를 확인하고, 마지막 국면이 정말 유리한지 평가하세요. 머릿속으로 기물을 옮겨 보는 시각화 연습이 돼요.'),
]

used = set()
def pick(theme, n):
    cand = [r for r in rows if theme in r['th'] and r['id'] not in used]
    cand.sort(key=lambda r: r['rating'])
    if len(cand) <= n: chosen = cand
    else:
        idx = [round(i * (len(cand) - 1) / (n - 1)) for i in range(n)]  # 쉬운 것부터 어려운 것까지 고르게
        chosen = [cand[i] for i in sorted(set(idx))]
    for r in chosen: used.add(r['id'])
    return chosen

lessons = []
for theme, title, d, intro in THEMES:
    title = M(TP.THEME_T[theme]); d = M(TP.THEME_D[theme]); intro = M(ko=intro, en=INTRO_EN[theme])
    ex = pick(theme, 5)
    if len(ex) < 3: continue
    steps = [{'mv': '', 'x': intro}]
    steps += [example(r, theme, k + 1) for k, r in enumerate(ex)]
    steps.append({'drill': theme, 'n': 8, 'x': T('DRILL_X', title=title)})
    lessons.append({'id': f'pt-{theme}', 't': title, 'd': d, 's': steps})

# 단계별 종합 문제 (주제를 섞어서)
bands = [('입문', 0, 1000), ('초급', 1000, 1300), ('중급 1', 1300, 1500), ('중급 2', 1500, 1700), ('상급', 1700, 1950), ('마스터', 1950, 9999)]
mix = []
for name, lo, hi in bands:
    name = level(name)
    cand = [r for r in rows if lo <= r['rating'] < hi and r['id'] not in used]
    random.shuffle(cand)
    ex = cand[:6]
    for r in ex: used.add(r['id'])
    if len(ex) < 3: continue
    steps = [{'mv': '', 'x': T('MIX_X', name=name)}]
    for k, r in enumerate(ex):
        steps.append(example(r, 'mix', k + 1, mixq=True))
    mix.append({'id': f'pt-mix-{lo}', 't': T('MIX_T', name=name), 'd': T('MIX_D', name=name, n=len(ex)), 's': steps})

# 전술 문제집: 남은 문제를 주제·난이도별 8문제 묶음으로
WB = [('mateIn1', '한 수 메이트', 4), ('hangingPiece', '공짜 기물', 3), ('fork', '포크', 2), ('pin', '핀', 1), ('discoveredAttack', '디스커버드 어택', 1),
      ('backRankMate', '백랭크 메이트', 2), ('mateIn2', '두 수 메이트', 3), ('mateIn3', '세 수 메이트', 1), ('sacrifice', '희생', 3),
      ('quietMove', '조용한 수', 3), ('long', '긴 수순', 3), ('opening', '오프닝 전술', 3), ('endgame', '엔드게임 전술', 1)]
BAD = ['1r1n1rk1/p1p2p1p/1p1q2p1/6P1/3Bb3/P2Q3R/2P4P/R3KB2', '8/P4r1k/3pNp1b/1N2pP1p/1PqR2PP/6K1/8/R7']
LVN = ['입문', '초급', '중급', '상급', '마스터']
workbook = []
for theme, name, k in WB:
    name = M(TP.WB_NAME[theme])
    cand = sorted([r for r in rows if theme in r['th'] and r['id'] not in used], key=lambda r: r['rating'])
    per = max(5, min(8, len(cand) // k)) if cand else 0
    for i in range(k):
        ex = cand[i * per:(i + 1) * per]
        if len(ex) < 4: break
        ex = [r for r in ex if not any(r['fen'].startswith(b) for b in BAD)]  # 엔진 검사에서 정답이 불안정했던 문제 제외
        for r in ex: used.add(r['id'])
        lo, hi = ex[0]['rating'], ex[-1]['rating']
        lv = level(LVN[min(4, max(0, (sum(r['rating'] for r in ex) // len(ex) - 800) // 300))])
        steps = [{'mv': '', 'x': T('WB_X', name=name, i=i + 1, lv=lv, lo=lo, hi=hi)}]
        steps += [example(r, theme, j + 1) for j, r in enumerate(ex)]
        workbook.append({'id': f'wb-{theme}-{i + 1}', 't': T('WB_T', name=name, i=i + 1), 'd': T('WB_D', lv=lv, n=len(ex)), 's': steps})

secs = [
  {'id': 'patterns', 'title': '19부 · 전술 패턴 사전', 'desc': '주제별 설명과 실제 문제 예제 — 패턴을 눈에 익히기', 'lessons': lessons},
  {'id': 'practice', 'title': '20부 · 단계별 종합 문제', 'desc': '주제를 섞은 실전 문제, 입문부터 마스터까지', 'lessons': mix},
  {'id': 'workbook', 'title': '27부 · 전술 문제집', 'desc': '주제별·난이도별 문제 묶음 — 풀면 수마다 해설', 'lessons': workbook},
]
for sc in secs:
    t, d = TP.SECS[sc['id']]; sc['title'] = M(t); sc['desc'] = M(d)
secs = finalize(secs)
print('overlay', save_overlay('patterns'))
js = '// 전술 패턴 사전 — tools/gen_pattern_course.py 로 만든 파일\n// 예제는 앱의 오프라인 문제(스톡피시로 검증)에서 골랐고, 설명은 새로 썼습니다.\nexport const PATTERN_SECTIONS = ' + json.dumps(secs, ensure_ascii=False, indent=0) + ';\n'
open('js/lessons-patterns.js', 'w').write(js)
print(len(workbook), 'workbook', len(lessons), 'pattern lessons,', len(mix), 'mix lessons,', sum(len(l['s']) for l in lessons + mix), 'steps')

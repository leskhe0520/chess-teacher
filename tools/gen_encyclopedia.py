"""오프닝 백과 강좌: js/lessons-encyclopedia.js
lichess chess-openings(CC0) 수순 + 손으로 쓴 오프닝·변화 설명(opening_vars.py) + 국면 분석 + 수마다 해설(describe.py).
수순은 스톡피시 11(깊이 12)로 한 수라도 150cp 넘게 떨어지면 제외한다."""
import json, sys, chess, chess.engine
sys.path.insert(0, 'tools')
from describe import describe
from ko import j, js
from opening_vars import FAM, V, WORDS

src = open('js/openings-data.js').read()
O = json.loads(src[src.index('= [') + 2:src.rindex(']') + 1])
eng = chess.engine.SimpleEngine.popen_uci('/home/claude/sf11/Stockfish-sf_11/src/stockfish')
eng.configure({'Threads': 2, 'Hash': 64})
import os
CF = '/tmp/enc-cache.json'
cache = json.load(open(CF)) if os.path.exists(CF) else {}
def ev(b):
    k = b.fen()
    if k not in cache:
        i = eng.analyse(b, chess.engine.Limit(depth=12))
        cache[k] = i['score'].pov(b.turn).score(mate_score=100000)
    return cache[k]

def sound(moves):
    b = chess.Board()
    for san in moves:
        before = ev(b)
        m = b.parse_san(san); b.push(m)
        after = -ev(b) if not b.is_game_over() else before
        if before - after > 150: return False
    return True

def ko_sub(s):
    for a, k in WORDS: s = s.replace(a, k)
    return s

PK = {chess.PAWN: '폰', chess.KNIGHT: '나이트', chess.BISHOP: '비숍', chess.ROOK: '룩', chess.QUEEN: '퀸'}
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
def analyze(b):
    """수순 끝 국면의 특징을 2~4문장으로."""
    out = []
    side = {chess.WHITE: '백', chess.BLACK: '흑'}
    def where(c):
        k = b.king(c); f = chess.square_file(k); r = chess.square_rank(k)
        home = 0 if c == chess.WHITE else 7
        if r == home and f >= 6: return 'K'
        if r == home and f <= 2: return 'Q'
        return 'C'
    wk, bk = where(chess.WHITE), where(chess.BLACK)
    dev = {c: sum(1 for t in (chess.KNIGHT, chess.BISHOP) for sq in b.pieces(t, c) if chess.square_rank(sq) != (0 if c == chess.WHITE else 7)) for c in (chess.WHITE, chess.BLACK)}
    out.append(f'가벼운 기물(나이트·비숍)은 백이 {dev[chess.WHITE]}개, 흑이 {dev[chess.BLACK]}개 나왔어요.' + (' 전개는 백이 앞서요.' if dev[chess.WHITE] - dev[chess.BLACK] >= 2 else (' 전개는 흑이 앞서요.' if dev[chess.BLACK] - dev[chess.WHITE] >= 2 else '')))
    if {wk, bk} == {'K', 'Q'}:
        out.append('양쪽이 서로 반대쪽으로 캐슬링했어요. 서로 상대 킹 쪽 폰을 밀어 공격하는 속도 싸움이 돼요.')
    else:
        mid = [c for c in (chess.WHITE, chess.BLACK) if where(c) == 'C']
        if len(mid) == 2: out.append('양쪽 킹이 아직 가운데에 있어요. 다음 몇 수 안에 캐슬링으로 킹을 안전하게 하는 게 우선이에요.')
        elif mid: out.append(f'{side[mid[0]]} 킹만 아직 가운데에 있어요. 상대는 중앙을 열어 그 킹을 노릴 수 있어요.')
        else: out.append('양쪽 모두 캐슬링을 마쳤어요.')
    ten = []
    for sq in b.pieces(chess.PAWN, chess.WHITE):
        for t in b.attacks(sq):
            q = b.piece_at(t)
            if q and q.piece_type == chess.PAWN and q.color == chess.BLACK: ten.append(f'{chess.square_name(sq)}–{chess.square_name(t)}')
    if ten: out.append(f'{"·".join(ten[:2])} 폰이 서로 맞닿아 있어 중앙 긴장이 남아 있어요. 누가 먼저 바꾸느냐가 구조를 정해요.')
    mat = {c: sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == c) for c in (chess.WHITE, chess.BLACK)}
    d = mat[chess.WHITE] - mat[chess.BLACK]
    if d:
        up, down = (chess.WHITE, chess.BLACK) if d > 0 else (chess.BLACK, chess.WHITE)
        out.append(f'{side[up]}이 물질로 {abs(d)}점 앞서고, {side[down]}은 그 대가로 빠른 전개나 활동적인 기물을 얻었어요.'.replace('백이', '백이').replace('흑이', '흑이'))
    for c in (chess.WHITE, chess.BLACK):
        pawns = list(b.pieces(chess.PAWN, c))
        files = [chess.square_file(s) for s in pawns]
        iso = [s for s in pawns if not any(abs(f - chess.square_file(s)) == 1 for f in files)]
        dbl = sorted({chess.square_file(s) for s in pawns if files.count(chess.square_file(s)) > 1})
        if iso and len(out) < 5:
            out.append(f'{side[c]}의 {", ".join(chess.square_name(s) for s in iso[:2])} 폰은 이웃 줄에 같은 편 폰이 없는 고립 폰이에요. 앞 칸이 상대 기물의 좋은 거점이 돼요.')
        if dbl and len(out) < 5:
            out.append(f'{side[c]}에게 {"·".join("abcdefgh"[f] for f in dbl)}줄 겹친 폰이 있어요.')
    bp = {c: len(b.pieces(chess.BISHOP, c)) for c in (chess.WHITE, chess.BLACK)}
    if bp[chess.WHITE] == 2 and bp[chess.BLACK] < 2: out.append('백이 비숍 쌍을 가져서 판이 열릴수록 유리해요.')
    if bp[chess.BLACK] == 2 and bp[chess.WHITE] < 2: out.append('흑이 비숍 쌍을 가져서 판이 열릴수록 유리해요.')
    sp_w = sum(1 for s in b.pieces(chess.PAWN, chess.WHITE) if chess.square_rank(s) >= 4)
    sp_b = sum(1 for s in b.pieces(chess.PAWN, chess.BLACK) if chess.square_rank(s) <= 3)
    if sp_w - sp_b >= 2: out.append('백 폰이 더 앞으로 나와 있어 공간이 넓어요. 좁은 쪽은 기물 교환으로 숨통을 틔워요.')
    if sp_b - sp_w >= 2: out.append('흑 폰이 더 앞으로 나와 있어 공간이 넓어요. 좁은 쪽은 기물 교환으로 숨통을 틔워요.')
    opn = [f for f in range(8) if not any(chess.square_file(s) == f for s in b.pieces(chess.PAWN, chess.WHITE) | b.pieces(chess.PAWN, chess.BLACK))]
    if opn: out.append(f'{"·".join("abcdefgh"[f] for f in opn)}줄이 열려 있어요. 룩을 먼저 세우는 쪽이 그 줄을 차지해요.')
    return ' '.join(out[:5]) if out else '양쪽 모두 전개를 거의 마쳤어요. 이제 폰 구조에 맞는 계획을 세울 차례예요.'

def notes_for(pre, seq):
    b = chess.Board(); prev = None; pc = False
    for san in pre:
        m = b.parse_san(san); pc = b.is_capture(m); prev = m; b.push(m)
    out = []
    for san in seq:
        m = b.parse_san(san); out.append(describe(b, m, prev, pc)); pc = b.is_capture(m); prev = m; b.push(m)
    return out, b

existing = set()
for f in ('js/lessons-openings.js',):
    import re
    existing |= set(re.findall(r'"seq": "([^"]+)"', open(f).read()))

lessons_by_fam = {}
used_titles = set()
nid = 0
skipped = []
for fam, var, side, kvar, desc in V:
    kfam, fdesc = FAM[fam]
    cands = [o for o in O if (o[1] == f'{fam}: {var}' or o[1].startswith(f'{fam}: {var},')) and 8 <= len(o[2].split()) <= 22]
    if not cands: skipped.append((fam, var, 'none')); continue
    cands.sort(key=lambda o: (o[1] != f'{fam}: {var}', len(o[2].split())))
    picks = []
    for o in cands:
        mv = o[2].split()
        if any(len(set(mv) ^ set(p[2].split())) < 4 and abs(len(mv) - len(p[2].split())) < 4 for p in picks): continue
        if ' '.join(mv) in existing: continue
        if not sound(mv): skipped.append((fam, var, o[1])); continue
        picks.append(o)
        if len(picks) >= 2: break
    # 두 번째는 가장 긴 하위 변화로 바꿔 보기
    for o in picks:
        eco, name, line = o
        mv = line.split()
        sub = name.split(': ', 1)[1].split(', ', 1)
        subname = ko_sub(sub[1]) if len(sub) > 1 else ''
        title = f'{kfam} · {kvar}' + (f' ({subname})' if subname else '')
        if title in used_titles: title += ' — 심화 수순'
        used_titles.add(title)
        nid += 1
        oid = f'enc-{nid}'
        demo_n = min(6, len(mv))
        steps = [{'mv': '', 'm': ' '.join(mv[:demo_n]), 'x': f'[{eco}] {kfam} — {kvar}. {desc} ({name})'}]
        if side == 'w':
            notes, endb = notes_for([], mv)
            steps.append({'mv': '', 'seq': ' '.join(mv), 'book': True, 'or': 'w', 'notes': notes,
                          'x': f'백으로 {len(mv) // 2 + len(mv) % 2}수짜리 대표 수순을 직접 둬 보세요. 흑 수는 자동이고, 수마다 그 수가 하는 일을 설명해 줘요.',
                          'no': '이 변화의 수순과 달라요. 💡 힌트로 다음 수를 볼 수 있어요.', 'ok': '수순을 끝까지 뒀어요!'})
        else:
            notes, endb = notes_for(mv[:1], mv[1:])
            steps.append({'mv': mv[0], 'seq': ' '.join(mv[1:]), 'book': True, 'or': 'b', 'notes': notes,
                          'x': f'흑으로 대표 수순을 직접 둬 보세요. 백 수는 자동이고, 수마다 그 수가 하는 일을 설명해 줘요.',
                          'no': '이 변화의 수순과 달라요. 💡 힌트로 다음 수를 볼 수 있어요.', 'ok': '수순을 끝까지 뒀어요!'})
        nxt = ''
        if not endb.is_game_over():
            i = eng.analyse(endb, chess.engine.Limit(depth=14))
            m = i['pv'][0]
            sn = endb.san(m); cop = '이에요' if js(sn, '이').endswith('이') else '예요'
            nxt = f' 이 국면에서 엔진이 추천하는 {"백" if endb.turn else "흑"}의 다음 수는 {sn}{cop}. {describe(endb, m)}'
        steps.append({'x': f'수순이 끝난 국면을 읽어 볼까요? {analyze(endb)}{nxt}'})
        steps.append({'x': f'{kfam}의 큰 그림: {fdesc}'})
        theme = fam.replace("'", '').replace(' ', '_').replace('ü', 'u').replace('é', 'e')
        steps.append({'drill': f'{theme}|opening', 'n': 6, 'x': f'{kfam} 실전 퍼즐이에요. (오프라인 문제는 오프닝 단계 문제로 대신해요.)'})
        lessons_by_fam.setdefault(fam, []).append({'id': oid, 't': title, 'd': f'{eco} · {"백" if side == "w" else "흑"} · {len(mv)}수 반', 's': steps})
eng.quit()
json.dump(cache, open(CF, 'w'))

GROUPS = [
  ('enc-sicilian', '30부 · 오프닝 백과 ① 시실리안', '시실리안의 주요 변화를 수마다 해설과 함께', ['Sicilian Defense']),
  ('enc-e4e5', '31부 · 오프닝 백과 ② 1.e4 e5', '루이 로페즈, 이탈리안, 스카치, 페트로프, 포 나이츠, 비엔나, 킹스 갬빗, 필리도르', ['Ruy Lopez', 'Italian Game', 'Scotch Game', "Petrov's Defense", 'Four Knights Game', 'Vienna Game', "King's Gambit Accepted", 'Philidor Defense']),
  ('enc-e4other', '32부 · 오프닝 백과 ③ 1.e4 반격', '프렌치, 카로칸, 알레킨, 스칸디나비안, 피르크, 모던', ['French Defense', 'Caro-Kann Defense', 'Alekhine Defense', 'Scandinavian Defense', 'Pirc Defense', 'Modern Defense']),
  ('enc-qg', '33부 · 오프닝 백과 ④ 퀸스 갬빗', 'QGD, QGA, 슬라브, 세미 슬라브, 카탈란, 타라시', ["Queen's Gambit Declined", "Queen's Gambit Accepted", 'Slav Defense', 'Semi-Slav Defense', 'Catalan Opening', 'Tarrasch Defense']),
  ('enc-indian', '34부 · 오프닝 백과 ⑤ 인디언과 더치', '킹스·님조·퀸스 인디언, 그륀펠트, 베노니, 보고, 더치', ["King's Indian Defense", 'Nimzo-Indian Defense', "Queen's Indian Defense", 'Grünfeld Defense', 'Benoni Defense', 'Bogo-Indian Defense', 'Dutch Defense']),
  ('enc-flank', '35부 · 오프닝 백과 ⑥ 플랭크 오프닝', '잉글리시, 레티', ['English Opening', 'Réti Opening']),
]
secs = []
for gid, title, desc, fams in GROUPS:
    ls = [l for f in fams for l in lessons_by_fam.get(f, [])]
    if ls: secs.append({'id': gid, 'title': title, 'desc': desc, 'lessons': ls})
open('js/lessons-encyclopedia.js', 'w').write('// 오프닝 백과 — tools/gen_encyclopedia.py 로 만든 파일. 수순: lichess chess-openings(CC0), 해설: 새로 씀\nexport const ENCYCLOPEDIA_SECTIONS = ' + json.dumps(secs, ensure_ascii=False, indent=0) + ';\n')
print('lessons', sum(len(s['lessons']) for s in secs), [len(s['lessons']) for s in secs])
print('skipped', len(skipped)); [print('  ', x) for x in skipped[:40]]

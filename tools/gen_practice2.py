"""엔드게임·메이트 반복 연습: js/lessons-practice2.js
국면은 규칙에 맞게 무작위로 만들고 스톡피시 11(깊이 20)로 이기는지/비기는지 확인해 고른다."""
import json, random, chess, chess.engine
random.seed(2026)
eng = chess.engine.SimpleEngine.popen_uci('/home/claude/sf11/Stockfish-sf_11/src/stockfish')
eng.configure({'Threads': 2, 'Hash': 128})

def score(b, d=20):
    s = eng.analyse(b, chess.engine.Limit(depth=d))['score'].pov(b.turn)
    return s.score(mate_score=100000), s.is_mate()

def place(spec, turn):
    """spec: [(기물기호, 허용 칸 리스트 또는 None)]"""
    for _ in range(500):
        b = chess.Board(None); used = set(); ok = True
        for sym, allowed in spec:
            pool = [s for s in (allowed or chess.SQUARES) if s not in used]
            if sym in 'Pp': pool = [s for s in pool if 0 < chess.square_rank(s) < 7]
            if not pool: ok = False; break
            sq = random.choice(pool); used.add(sq); b.set_piece_at(sq, chess.Piece.from_symbol(sym))
        if not ok: continue
        b.turn = turn
        if b.is_valid() and not b.is_check() and not b.is_game_over(): return b
    return None

def ranks(*rs): return [s for s in chess.SQUARES if chess.square_rank(s) in rs]
def files_ranks(fs, rs): return [s for s in chess.SQUARES if chess.square_file(s) in fs and chess.square_rank(s) in rs]

def collect(spec, turn, want, n, cond=None, depth=20):
    out = []; tries = 0
    while len(out) < n and tries < 400:
        tries += 1
        b = place(spec, turn)
        if not b or (cond and not cond(b)) or b.fen() in [x.fen() for x in out]: continue
        v, m = score(b, depth)
        if want == 'win' and v >= 3000: out.append(b)
        elif want == 'draw' and abs(v) <= 30 and not m: out.append(b)
    return out

def fen(b): return b.fen()
lessons = []
def lesson(id, t, d, intro, boards, play, n, each):
    steps = [{'mv': '', 'x': intro}]
    for i, b in enumerate(boards):
        side = '백' if b.turn else '흑'
        steps.append({'fen': fen(b), 'play': play, 'n': n, 'x': f'{i + 1}번 국면. {side} 차례예요. {each}'})
    lessons.append({'id': id, 't': t, 'd': d, 's': steps})

W, B = chess.WHITE, chess.BLACK
center = files_ranks(range(2, 6), range(2, 6))
# 메이트 반복
lesson('y-kqk', '퀸 메이트 반복 연습', '여러 국면에서 손에 익히기', '퀸 메이트를 여러 국면에서 반복해요. 순서: 퀸으로 상자를 좁히고 → 상대 킹이 가장자리에 닿으면 내 킹을 데려와 → 메이트. 상대 킹이 구석에 있을 때 스테일메이트를 꼭 확인하세요.',
       collect([('K', None), ('Q', None), ('k', center)], W, 'win', 5), 'mate', 12, '12수 안에 메이트하세요.')
lesson('y-krk', '룩 메이트 반복 연습', '마주 보기·기다리는 수', '룩 메이트 반복 연습이에요. 룩으로 줄을 막고, 킹끼리 마주 보게 한 뒤 룩으로 체크해 한 줄씩 밀어내요. 상대 킹이 마주 보기를 피하면 룩으로 기다리는 수를 둬요.',
       collect([('K', None), ('R', None), ('k', center)], W, 'win', 5), 'mate', 25, '25수 안에 메이트하세요.')
lesson('y-kbb', '비숍 두 개 메이트 반복', '벽을 밀어 구석으로', '비숍 두 개를 나란히 세워 벽을 만들고, 내 킹과 함께 상대 킹을 구석으로 몰아요.',
       collect([('K', None), ('B', [s for s in chess.SQUARES if (chess.square_file(s) + chess.square_rank(s)) % 2 == 0]), ('B', [s for s in chess.SQUARES if (chess.square_file(s) + chess.square_rank(s)) % 2 == 1]), ('k', center)], W, 'win', 3), 'mate', 25, '25수 안에 메이트하세요.')
lesson('y-kbn', '비숍과 나이트 메이트 반복', '맞는 색 구석으로', '비숍과 같은 색 구석으로 몰아야 메이트할 수 있어요. 상대 킹이 틀린 구석으로 가면 나이트와 비숍으로 W 모양 길을 만들어 맞는 구석으로 옮겨요.',
       collect([('K', None), ('B', None), ('N', None), ('k', center)], W, 'win', 3, depth=16), 'mate', 40, '40수 안에 메이트하세요.')

# 폰 엔드게임
lesson('y-kpkwin', '킹과 폰 대 킹: 이기기', '핵심 칸으로 먼저 킹을', '킹과 폰 대 킹에서 이기려면 내 킹이 폰의 핵심 칸(폰 두 칸 앞의 세 칸)에 먼저 들어가야 해요. 폰을 서두르지 말고, 마주 보기를 잡거나 돌아 들어가세요. 모든 국면은 엔진이 이긴다고 확인했어요.',
       collect([('K', files_ranks(range(1, 7), range(2, 6))), ('P', files_ranks(range(1, 7), range(1, 4))), ('k', files_ranks(range(1, 7), range(4, 8)))], W, 'win', 6,
               cond=lambda b: abs(chess.square_file(list(b.pieces(chess.PAWN, W))[0]) - chess.square_file(b.king(W))) <= 1 and chess.square_rank(b.king(W)) >= chess.square_rank(list(b.pieces(chess.PAWN, W))[0])), 'promote', 15, '폰을 승진시키되 바로 잡히지 않게 하세요.')
lesson('y-kpkdraw', '킹과 폰 대 킹: 막아내기', '폰 앞을 지키는 수비', '이번엔 흑으로 막아요. 흑 킹은 폰 바로 앞을 지키고, 백 킹과 마주 보기를 유지해요. 물러날 때는 곧장 뒤로, 백 킹이 옆으로 오면 같은 쪽으로 따라가 마주 서세요.',
       collect([('K', files_ranks(range(1, 7), range(1, 5))), ('P', files_ranks(range(1, 7), range(1, 4))), ('k', files_ranks(range(1, 7), range(3, 8)))], B, 'draw', 5,
               cond=lambda b: chess.square_file(b.king(B)) == chess.square_file(list(b.pieces(chess.PAWN, W))[0]) and chess.square_rank(b.king(B)) > chess.square_rank(list(b.pieces(chess.PAWN, W))[0]) + 1), 'draw', 15, '15수를 버티거나 비기면 성공이에요.')

# 루세나·필리도르 여러 줄에서
def lucena(f):
    # 백 킹이 승진 칸, 폰 7랭크, 백 룩이 흑 킹을 한 줄 떨어뜨려 막음, 흑 룩은 옆줄
    if f > 4: f2 = f - 2; rk = f - 1
    else: f2 = f + 2; rk = f + 1
    b = chess.Board(None)
    b.set_piece_at(chess.square(f, 7), chess.Piece.from_symbol('K'))
    b.set_piece_at(chess.square(f, 6), chess.Piece.from_symbol('P'))
    b.set_piece_at(chess.square(rk, 0), chess.Piece.from_symbol('R'))
    b.set_piece_at(chess.square(f2, 6), chess.Piece.from_symbol('k'))
    rf = 0 if f >= 4 else 7
    b.set_piece_at(chess.square(rf if rf != f else 7 - rf, 1), chess.Piece.from_symbol('r'))
    b.turn = W
    return b
luc = [lucena(f) for f in (1, 2, 3, 4, 5, 6)]
luc = [b for b in luc if b.is_valid() and score(b, 22)[0] >= 3000]
lesson('y-lucena', '루세나 국면 여러 줄에서', '다리 놓기를 손에 익히기', '루세나 국면을 여러 줄에서 반복해요. 순서: ① 룩을 4번째 줄로(다리 준비) ② 킹이 밖으로 나와 내려오며 체크를 피하고 ③ 흑 룩의 체크를 내 룩으로 막아요. 엔진이 모두 이기는 국면이라고 확인했어요.',
       luc[:4], 'promote', 15, '다리를 놓고 퀸을 만드세요.')
def philidor(f):
    b = chess.Board(None)
    b.set_piece_at(chess.square(f, 4), chess.Piece.from_symbol('P'))
    b.set_piece_at(chess.square(f - 1 if f > 0 else f + 1, 4), chess.Piece.from_symbol('K'))
    b.set_piece_at(chess.square(f, 7), chess.Piece.from_symbol('k'))
    rf = 7 if f < 4 else 0
    b.set_piece_at(chess.square(rf, 6), chess.Piece.from_symbol('R'))
    b.set_piece_at(chess.square(7 - rf, 5), chess.Piece.from_symbol('r'))
    b.turn = B
    return b
phi = [philidor(f) for f in (2, 3, 4, 5)]
phi = [b for b in phi if b.is_valid() and not b.is_check() and abs(score(b, 22)[0]) <= 60]
lesson('y-philidor', '필리도르 수비 여러 줄에서', '6번째 줄, 그다음 뒤에서 체크', '필리도르 수비를 여러 줄에서 반복해요. 흑 룩은 6번째 줄을 지키다가, 백 폰이 6번째 줄로 올라오면 곧바로 1번째 줄로 내려가 뒤에서 체크해요.',
       phi, 'draw', 20, '20수를 버티면 성공이에요.')

# 퀸 대 폰
qvp = collect([('K', ranks(5, 6, 7)), ('Q', ranks(4, 5, 6, 7)), ('k', ranks(0, 1)), ('p', files_ranks([1, 3, 4, 6], [1]))], W, 'win', 4, depth=22,
              cond=lambda b: chess.square_distance(b.king(B), list(b.pieces(chess.PAWN, B))[0]) == 1)
lesson('y-qvp', '퀸 대 승진 직전 폰 반복', '체크로 킹을 폰 앞에 세우기', '퀸 대 7랭크 폰 반복이에요(b·d·e·g폰은 퀸이 이겨요). 체크와 견제로 흑 킹이 폰 앞에 서게 만들고, 그 틈마다 내 킹이 한 칸씩 다가와요.',
       qvp, 'mate', 35, '폰을 잡고 메이트하세요.')

# 룩 대 폰 (룩 쪽이 이기는 국면)
rvp = collect([('K', ranks(2, 3, 4, 5)), ('R', None), ('k', ranks(2, 3, 4)), ('p', files_ranks(range(1, 7), [3, 4]))], W, 'win', 4, depth=20,
              cond=lambda b: chess.square_distance(b.king(B), list(b.pieces(chess.PAWN, B))[0]) <= 2)
lesson('y-rvp', '룩 대 폰', '킹이 제때 돌아오는가', '룩 대 폰은 내 킹이 폰을 따라잡는 데 몇 수가 걸리는지가 전부예요. 룩으로 상대 킹을 줄 하나로 잘라내 폰과 떼어 놓고, 내 킹을 폰 앞으로 데려오세요. 모두 엔진이 이긴다고 확인한 국면이에요.',
       rvp, 'mate', 30, '폰을 잡고 메이트하세요.')

eng.quit()
secs = [{'id': 'yrepeat', 'title': '37부 · 엔드게임 반복 훈련', 'desc': '메이트·폰·루세나·필리도르·퀸 대 폰·룩 대 폰을 여러 국면에서 엔진 상대로 반복', 'lessons': lessons}]
open('js/lessons-practice2.js', 'w').write('// 엔드게임 반복 훈련 — tools/gen_practice2.py 로 만든 파일 (국면은 스톡피시로 승·무 확인)\nexport const PRACTICE2_SECTIONS = ' + json.dumps(secs, ensure_ascii=False, indent=0) + ';\n')
print([(l['id'], len(l['s']) - 1) for l in lessons])

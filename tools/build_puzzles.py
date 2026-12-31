"""오프라인 연습 문제 묶기: 채굴한 jsonl → js/puzzles-data.js
python3 tools/build_puzzles.py OUT.js IN1.jsonl IN2.jsonl ..."""
import sys, json, chess, hashlib
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
def mat(b, c): return sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == c and p.piece_type != chess.KING)

def retag(fen, sol, kind):
    """해답 수순을 실제로 따라가며 전술 주제를 다시 붙인다."""
    b = chess.Board(fen); me = b.turn; th = set()
    start = mat(b, me) - mat(b, not me)
    n = (len(sol) + 1) // 2
    captured_later = []
    boards = []
    for i, u in enumerate(sol):
        m = chess.Move.from_uci(u)
        boards.append((b.copy(), m))
        if i % 2 == 0 and b.is_capture(m): captured_later.append(m.to_square)
        b.push(m)
    final = b
    if final.is_checkmate():
        th.add({1: 'mateIn1', 2: 'mateIn2', 3: 'mateIn3'}.get(n, 'mateIn4'))
        k = final.king(not me); last = chess.Move.from_uci(sol[-1]); lp = final.piece_at(last.to_square)
        if lp and lp.piece_type in (chess.ROOK, chess.QUEEN) and chess.square_rank(k) in (0, 7) and chess.square_rank(last.to_square) == chess.square_rank(k): th.add('backRankMate')
        if lp and lp.piece_type == chess.KNIGHT and all(final.piece_at(s) and final.piece_at(s).color != me for s in chess.SquareSet(chess.BB_KING_ATTACKS[k])): th.add('smotheredMate')
    low = 0
    for i, (bb, m) in enumerate(boards):
        if i % 2: continue
        piece = bb.piece_at(m.from_square)
        after = bb.copy(); after.push(m)
        if m.promotion: th.add('promotion'); 
        if m.promotion and m.promotion != chess.QUEEN: th.add('underPromotion')
        if after.is_check():
            ch = list(after.checkers())
            if len(ch) >= 2: th.add('doubleCheck')
            elif m.to_square not in ch: th.add('discoveredAttack')
        # 포크: 움직인 기물이 값진 기물 둘 이상(킹 포함)을 동시에 공격하고, 그중 하나를 나중에 잡음
        if piece:
            tg = [s for s in after.attacks(m.to_square) if after.piece_at(s) and after.piece_at(s).color != me and (after.piece_at(s).piece_type == chess.KING or VAL[after.piece_at(s).piece_type] > VAL[piece.piece_type] or (VAL[after.piece_at(s).piece_type] >= 3 and not after.is_attacked_by(not me, s)))]
            if len(tg) >= 2 and any(t in captured_later for t in tg if after.piece_at(t).piece_type != chess.KING): th.add('fork')
            # 핀: 움직인 장거리 기물 때문에 상대 기물이 킹 쪽으로 묶이고, 그 기물을 나중에 잡음
            if piece.piece_type in (chess.BISHOP, chess.ROOK, chess.QUEEN):
                for s2, p2 in after.piece_map().items():
                    if p2.color != me and p2.piece_type != chess.KING and after.is_pinned(not me, s2) and m.to_square in after.attackers(me, s2) | chess.SquareSet(chess.ray(m.to_square, s2)) and s2 in captured_later:
                        th.add('pin'); break
                # 스큐어: 체크로 킹을 비키게 한 뒤 같은 줄 뒤의 기물을 잡음
                if after.is_check() and i + 2 < len(boards) + 1 and i + 2 < len(sol):
                    nxt = chess.Move.from_uci(sol[i + 2])
                    if nxt.from_square == m.to_square and nxt.to_square in captured_later and chess.square_distance(m.to_square, nxt.to_square) > 1:
                        k0 = after.king(not me)
                        if k0 is not None and nxt.to_square in chess.SquareSet(chess.ray(m.to_square, k0)): th.add('skewer')
        if i == 0 and bb.is_capture(m) and not bb.is_attacked_by(not me, m.to_square) and len(sol) <= 2: th.add('hangingPiece')
        # 희생: 이 수 뒤 상대가 잡으면 물질이 시작보다 줄어듦
        if i + 1 < len(sol):
            a2 = after.copy(); a2.push(chess.Move.from_uci(sol[i + 1]))
            low = min(low, (mat(a2, me) - mat(a2, not me)) - start)
    if low <= -2: th.add('sacrifice')
    pcs = len(chess.Board(fen).piece_map())
    th.add('endgame' if pcs <= 12 else 'opening' if chess.Board(fen).fullmove_number <= 12 else 'middlegame')
    if n == 1 and not final.is_checkmate(): th.add('oneMove')
    if n >= 3: th.add('long')
    return th

out, ins = sys.argv[1], sys.argv[2:]
seen, rows = set(), []
for f in ins:
    for line in open(f):
        try: x = json.loads(line)
        except: continue
        key = ' '.join(x['fen'].split()[:4])
        if key in seen: continue
        seen.add(key)
        b = chess.Board(x['fen'])
        # 해답이 합법인지 다시 확인
        ok = True
        for u in x['sol']:
            m = chess.Move.from_uci(u)
            if m not in b.legal_moves: ok = False; break
            b.push(m)
        if not ok: continue
        if x['kind'] == 'mate' and not b.is_checkmate(): continue
        pre = chess.Board(x['pre']); last = chess.Move.from_uci(x['last'])
        if last not in pre.legal_moves: continue
        last_san = pre.san(last)
        th = list(retag(x['fen'], x['sol'], x['kind']))
        n = (len(x['sol']) + 1) // 2
        first = chess.Board(x['fen']); fm = chess.Move.from_uci(x['sol'][0])
        quiet = not first.is_capture(fm) and not first.gives_check(fm)
        if x['kind'] == 'mate': rating = {1: 750, 2: 1250, 3: 1650}.get(n, 1900)
        else: rating = {1: 950, 2: 1400, 3: 1750}.get(n, 2000)
        if 'sacrifice' in th: rating += 250
        if quiet: rating += 150; th.append('quietMove')
        if 'hangingPiece' in th and n == 1: rating -= 150
        # 같은 문제에 늘 같은 id
        pid = 'L' + hashlib.md5(key.encode()).hexdigest()[:7]
        rows.append([pid, x['fen'], x['last'], last_san, ' '.join(x['sol']), ','.join(sorted(set(th))), rating])
rows.sort(key=lambda r: r[6])
js = '// 오프라인 연습 문제 — 스톡피시 11끼리 둔 대국에서 찾아 깊이 15로 정답이 하나뿐인지 검증한 문제들\n// [id, fen, 직전 수, 직전 수 SAN, 정답 수순, 주제, 난이도 점수]\nexport const PUZZLES = ' + json.dumps(rows, separators=(',', ':')) + ';\n'
open(out, 'w').write(js)
from collections import Counter
c = Counter(t for r in rows for t in r[5].split(','))
print(len(rows), 'puzzles', dict(c.most_common(25)))

"""오프닝 수순의 수마다 짧은 한국어 설명을 국면에서 직접 읽어 만든다 (생성 스크립트용)."""
import chess
from ko import j

PK = {chess.PAWN: '폰', chess.KNIGHT: '나이트', chess.BISHOP: '비숍', chess.ROOK: '룩', chess.QUEEN: '퀸', chess.KING: '킹'}
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
CENTER = [chess.D4, chess.E4, chess.D5, chess.E5]
N = chess.square_name

def at(b, sq):
    p = b.piece_at(sq)
    return f'{N(sq)} {PK[p.piece_type]}'

def describe(board, move, prev=None, prev_cap=False):
    b = board; me = b.turn
    p = b.piece_at(move.from_square)
    b2 = b.copy(); b2.push(move)
    t = p.piece_type
    out = []
    if b.is_castling(move):
        if chess.square_file(move.to_square) == 6:
            return '캐슬링으로 킹을 안전한 구석에 숨기고 룩을 중앙 쪽으로 꺼내요.'
        return '퀸사이드 캐슬링이에요. 킹을 숨기면서 룩을 바로 d줄에 세워요.'
    cap = b.piece_at(move.to_square)
    if b.is_en_passant(move):
        out.append('앙파상으로 폰을 잡아요.')
    elif cap:
        if prev is not None and prev.to_square == move.to_square and prev_cap:
            out.append(f'{j(PK[cap.piece_type], "을")} 되잡아 물질을 맞춰요.')
        elif VAL[cap.piece_type] < VAL[t] and b2.attackers(not me, move.to_square):
            out.append(f'{N(move.to_square)}의 {j(PK[cap.piece_type], "을")} 잡아요. 상대가 되잡을 수 있으니 그다음까지 계산한 수예요.')
        elif cap.piece_type == t and t != chess.PAWN:
            out.append(f'{PK[t]}끼리 바꿔요.')
        else:
            out.append(f'{N(move.to_square)}의 {j(PK[cap.piece_type], "을")} 잡아요.')
    # 전개
    start_rank = 0 if me == chess.WHITE else 7
    if t in (chess.KNIGHT, chess.BISHOP) and chess.square_rank(move.from_square) == start_rank and not cap:
        cen = [N(s) for s in CENTER if s in b2.attacks(move.to_square)]
        if t == chess.BISHOP and N(move.to_square) in ('g2', 'b2', 'g7', 'b7'):
            out.append('비숍을 긴 대각선에 세워(피앙케토) 중앙을 멀리서 노려요.')
        elif cen:
            out.append(f'{j(PK[t], "을")} 전개하며 중앙 {"·".join(cen)}에 힘을 보태요.')
        else:
            out.append(f'{j(PK[t], "을")} 꺼내 전개를 이어 가요.')
    if t == chess.PAWN and not cap and not b.is_en_passant(move):
        f = chess.square_file(move.to_square); dist = abs(chess.square_rank(move.to_square) - chess.square_rank(move.from_square))
        name = N(move.to_square)
        hit = [s for s in b2.attacks(move.to_square) if b2.piece_at(s) and b2.piece_at(s).color != me]
        if hit and any(b2.piece_at(s).piece_type != chess.PAWN for s in hit):
            s = next(s for s in hit if b2.piece_at(s).piece_type != chess.PAWN)
            out.append(f'폰으로 {j(at(b2, s), "을")} 공격해 쫓아내요.')
        elif hit:
            out.append(f'{j(at(b2, hit[0]), "을")} 공격해 중앙 폰을 바꾸자고 해요.' if f in (2, 3, 4, 5) else f'{j(at(b2, hit[0]), "을")} 공격해요.')
        elif b2.attackers(not me, move.to_square) and not b2.attackers(me, move.to_square):
            out.append('폰을 내주는 갬빗이에요. 대신 빠른 전개와 열린 줄을 노려요.')
        elif f in (3, 4) and dist == 1 and chess.square_rank(move.to_square) in (2, 5):
            opened = [sq for sq in chess.SquareSet(b.pieces(chess.BISHOP, me)) if len(b2.attacks(sq)) > len(b.attacks(sq))]
            sup = [N(x) for x in CENTER if x in b2.attacks(move.to_square) and b2.piece_at(x) and b2.piece_at(x).color == me]
            bits = []
            if sup: bits.append(f'{j(N(move.to_square), "으로")} {sup[0]} 폰을 받치고')
            else: bits.append(f'{j(N(move.to_square), "으로")} 중앙을 단단히 하고')
            if opened: bits.append(f'{N(opened[0])} 비숍이 나올 길을 열어요.')
            else: bits[-1] = bits[-1].replace('단단히 하고', '단단히 해요.')
            out.append(' '.join(bits))
        elif f in (3, 4) and (dist == 2 or chess.square_rank(move.to_square) in (3, 4)):
            out.append(f'{j(name, "으로")} 중앙을 차지하고 비숍·퀸이 나올 길을 열어요.' if name[1] in '45' else f'{j(name, "으로")} 중앙을 받쳐요.')
        elif name in ('g3', 'b3', 'g6', 'b6'):
            out.append('비숍을 긴 대각선에 세울 준비(피앙케토)예요.')
        elif name in ('a6', 'h6', 'a3', 'h3'):
            sq = {'a6': 'b5', 'h6': 'g5', 'a3': 'b4', 'h3': 'g4'}[name]
            out.append(f'상대 기물이 {sq}에 들어오지 못하게 막는 예방 수예요.')
        elif f in (2, 5):
            cen = [N(x) for x in CENTER if x in b2.attacks(move.to_square)]
            back = chess.square_rank(move.to_square) in ((2,) if me == chess.WHITE else (5,))
            own = [c for c in cen if b2.piece_at(chess.parse_square(c)) and b2.piece_at(chess.parse_square(c)).color == me]
            if own: out.append(f'{j(name, "으로")} {own[0]} 폰을 받쳐요.')
            elif back and cen: out.append(f'{j(name, "으로")} {cen[0]} 전진을 받칠 준비를 해요.')
            elif cen: out.append(f'{j(name, "으로")} 중앙 {cen[0]} 칸을 옆에서 노려요.')
            else: out.append(f'{j(name, "으로")} 공간을 넓혀요.')
        elif chess.square_rank(move.to_square) in ((4, 5) if me == chess.WHITE else (2, 3)):
            out.append('폰을 앞으로 밀어 공간을 넓혀요.')
        else:
            ek = b2.king(not me)
            ahead = chess.square(f, chess.square_rank(move.to_square) + (1 if me == chess.WHITE else -1)) if 0 < chess.square_rank(move.to_square) < 7 else None
            if ahead is not None and b2.piece_at(ahead) and b2.piece_at(ahead).piece_type == chess.PAWN and b2.piece_at(ahead).color != me:
                out.append('상대 폰과 맞서 그 전진을 막아요.')
            elif ek is not None and abs(chess.square_file(ek) - f) <= 2 and dist >= 1 and f in (0, 1, 6, 7):
                out.append('상대 킹 쪽으로 폰을 밀어 공격을 시작해요.')
            else:
                out.append('폰 구조를 정리해요.')
    if t in (chess.QUEEN, chess.ROOK) and not cap:
        if t == chess.ROOK:
            fl = chess.square_file(move.to_square)
            pawns = [s for s in chess.SquareSet(chess.BB_FILES[fl]) if b2.piece_at(s) and b2.piece_at(s).piece_type == chess.PAWN]
            mine = [s for s in pawns if b2.piece_at(s).color == me]
            out.append(f'룩을 {"열린" if not pawns else ("반쯤 열린" if not mine else "")} {"abcdefgh"[fl]}줄로 옮겨요.'.replace('  ', ' '))
        else:
            out.append('퀸을 꺼내요.' if chess.square_rank(move.from_square) == start_rank else '퀸의 자리를 옮겨요.')
    if t in (chess.KNIGHT, chess.BISHOP) and chess.square_rank(move.from_square) != start_rank and not cap:
        if b.attackers(not me, move.from_square):
            out.append(f'공격받던 {j(PK[t], "이")} 자리를 옮겨요.')
        else:
            out.append(f'{j(PK[t], "을")} 더 좋은 칸으로 옮겨요.')
    if t == chess.KING and not cap:
        out.append('킹을 안전한 칸으로 옮겨요.')
    # 체크·핀·위협
    extra = []
    if b2.is_check():
        extra.append('체크예요.')
    if t in (chess.BISHOP, chess.ROOK, chess.QUEEN):
        fr = move.to_square
        for s in chess.SquareSet(b2.attacks(fr)):
            q = b2.piece_at(s)
            if not q or q.color == me or q.piece_type in (chess.KING, chess.PAWN): continue
            df = chess.square_file(s) - chess.square_file(fr); dr = chess.square_rank(s) - chess.square_rank(fr)
            stp = ((df > 0) - (df < 0), (dr > 0) - (dr < 0))
            f, r = chess.square_file(s) + stp[0], chess.square_rank(s) + stp[1]
            beyond = None
            while 0 <= f < 8 and 0 <= r < 8:
                x = chess.square(f, r)
                if b2.piece_at(x): beyond = b2.piece_at(x); break
                f += stp[0]; r += stp[1]
            if beyond and beyond.color != me and (beyond.piece_type == chess.KING or (beyond.piece_type == chess.QUEEN and q.piece_type != chess.QUEEN)):
                extra.append(f'{j(at(b2, s), "을")} {PK[beyond.piece_type]} 쪽으로 핀해요.'); break
    if not any('핀' in e for e in extra) and not cap:
        tg = []
        for s in chess.SquareSet(b2.attacks(move.to_square)):
            q = b2.piece_at(s)
            if q and q.color != me and q.piece_type not in (chess.KING, chess.PAWN) and (VAL[q.piece_type] > VAL[t] or not b2.attackers(not me, s)):
                tg.append(at(b2, s))
        if tg and not any('공격' in o for o in out):
            extra.append(f'{j("·".join(tg[:2]), "을")} 노려요.')
        weak = {chess.WHITE: chess.F7, chess.BLACK: chess.F2}[me]
        if weak in b2.attacks(move.to_square) and t in (chess.BISHOP, chess.QUEEN, chess.KNIGHT):
            extra.append(f'약한 {N(weak)} 칸도 겨눠요.')
    if b.is_check() and t != chess.KING and not cap:
        out.insert(0, '체크를 막으며')
    if t == chess.QUEEN and not cap and not any('노려' in e for e in extra):
        tg = [at(b2, x) for x in chess.SquareSet(b2.attacks(move.to_square)) if b2.piece_at(x) and b2.piece_at(x).color != me and b2.piece_at(x).piece_type != chess.KING]
        if tg: extra.append(f'{j("·".join(tg[:2]), "을")} 압박해요.')
    text = ' '.join(out + extra).strip()
    for nm in ('나이트', '비숍', '퀸', '룩'):
        text = text.replace(f'체크를 막으며 {nm}를 전개하며', f'{nm}로 체크를 막으며 전개하고').replace(f'체크를 막으며 {nm}을 전개하며', f'{nm}으로 체크를 막으며 전개하고')
    text = text.replace('체크를 막으며 비숍을 꺼내 전개를 이어 가요.', '비숍으로 체크를 막으며 전개해요.').replace('체크를 막으며 나이트를 꺼내 전개를 이어 가요.', '나이트로 체크를 막으며 전개해요.')
    return text or '자리를 다지는 수예요.'

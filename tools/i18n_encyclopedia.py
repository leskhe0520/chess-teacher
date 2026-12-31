"""오프닝 백과(js/lessons-encyclopedia.js)의 여러 언어 판을 만든다.
엔진 없이 이미 만든 강의 파일을 읽어, 같은 국면에서 설명을 다시 만들며 언어별 문장을 기록한다.
한국어 문장은 원래와 같아야 한다(다르면 알려 주고 새 문장으로 바꾼다)."""
import json, re, sys, chess
sys.path.insert(0, 'tools')
from ml import M, T, add_templates, finalize, save_overlay
from describe_ml import describe_m
from analyze_ml import analyze_m, sw
from opening_vars import FAM, V, WORDS
from opening_vars_en import FAM_EN, V_EN
from ko import js as kjs

add_templates({
 'E_X0': {'ko': '[{eco}] {kfam} — {kvar}. {desc} ({name})', 'en': '[{eco}] {name}. {desc}'},
 'E_TITLE': {'ko': '{kfam} · {kvar}', 'en': '{fam} · {var}'},
 'E_DEEP': {'ko': ' — 심화 수순', 'en': ' — deeper line', 'ja': ' — 発展手順', 'zh': ' — 深入着法', 'es': ' — línea ampliada', 'pt': ' — linha aprofundada', 'fr': ' — ligne approfondie', 'de': ' — vertiefte Variante', 'ru': ' — углублённый вариант', 'it': ' — linea approfondita', 'tr': ' — derin varyant', 'vi': ' — diễn biến chuyên sâu'},
 'E_D': {'ko': '{eco} · {side} · {n}수 반', 'en': '{eco} · {side} · {n} plies', 'ja': '{eco} · {side} · {n}手（半手）', 'zh': '{eco} · {side} · {n}个半回合', 'es': '{eco} · {side} · {n} medias jugadas', 'pt': '{eco} · {side} · {n} meios-lances', 'fr': '{eco} · {side} · {n} demi-coups', 'de': '{eco} · {side} · {n} Halbzüge', 'ru': '{eco} · {side} · полуходов: {n}', 'it': '{eco} · {side} · {n} semimosse', 'tr': '{eco} · {side} · {n} yarım hamle', 'vi': '{eco} · {side} · {n} nửa nước'},
 'E_PLAYW': {'ko': '백으로 {n}수짜리 대표 수순을 직접 둬 보세요. 흑 수는 자동이고, 수마다 그 수가 하는 일을 설명해 줘요.', 'en': 'Play the main line as White yourself ({nm}). Black\'s moves are played automatically, and every move comes with an explanation of what it does.', 'ja': '白で{n}手の代表的な手順を自分で指してみましょう。黒の手は自動で、一手ごとにその手の役割を説明します。', 'zh': '执白亲手走一遍{n}步的代表性着法。黑方自动应着，每一步都会解释它的作用。', 'es': 'Juega tú la línea principal con blancas ({nm}). Las jugadas negras son automáticas y cada jugada viene con una explicación.', 'pt': 'Jogue você mesmo a linha principal com as brancas ({nm}). Os lances das pretas são automáticos e cada lance vem com uma explicação.', 'fr': 'Jouez vous-même la ligne principale avec les Blancs ({nm}). Les coups noirs sont automatiques et chaque coup est expliqué.', 'de': 'Spiel die Hauptvariante selbst mit Weiß ({nm}). Die schwarzen Züge kommen automatisch, und jeder Zug wird erklärt.', 'ru': 'Разыграйте основной вариант за белых сами ({nm}). Ходы чёрных делаются автоматически, а каждый ход объясняется.', 'it': 'Gioca tu la linea principale con il Bianco ({nm}). Le mosse del Nero sono automatiche e ogni mossa è spiegata.', 'tr': 'Ana varyantı Beyaz ile kendin oyna ({nm}). Siyahın hamleleri otomatik, her hamlenin ne yaptığı açıklanır.', 'vi': 'Hãy tự đi diễn biến chính bằng quân Trắng ({nm}). Nước của Đen tự động, mỗi nước đều có giải thích.'},
 'E_PLAYB': {'ko': '흑으로 대표 수순을 직접 둬 보세요. 백 수는 자동이고, 수마다 그 수가 하는 일을 설명해 줘요.', 'en': 'Play the main line as Black yourself. White\'s moves are played automatically, and every move comes with an explanation of what it does.', 'ja': '黒で代表的な手順を自分で指してみましょう。白の手は自動で、一手ごとにその手の役割を説明します。', 'zh': '执黑亲手走一遍代表性着法。白方自动走棋，每一步都会解释它的作用。', 'es': 'Juega tú la línea principal con negras. Las jugadas blancas son automáticas y cada jugada viene con una explicación.', 'pt': 'Jogue você mesmo a linha principal com as pretas. Os lances das brancas são automáticos e cada lance vem com uma explicação.', 'fr': 'Jouez vous-même la ligne principale avec les Noirs. Les coups blancs sont automatiques et chaque coup est expliqué.', 'de': 'Spiel die Hauptvariante selbst mit Schwarz. Die weißen Züge kommen automatisch, und jeder Zug wird erklärt.', 'ru': 'Разыграйте основной вариант за чёрных сами. Ходы белых делаются автоматически, а каждый ход объясняется.', 'it': 'Gioca tu la linea principale con il Nero. Le mosse del Bianco sono automatiche e ogni mossa è spiegata.', 'tr': 'Ana varyantı Siyah ile kendin oyna. Beyazın hamleleri otomatik, her hamlenin ne yaptığı açıklanır.', 'vi': 'Hãy tự đi diễn biến chính bằng quân Đen. Nước của Trắng tự động, mỗi nước đều có giải thích.'},
 'E_NO': {'ko': '이 변화의 수순과 달라요. 💡 힌트로 다음 수를 볼 수 있어요.', 'en': 'That is not the move of this line. 💡 Use a hint to see the next move.', 'ja': 'この変化の手順と違います。💡 ヒントで次の手を見られます。', 'zh': '这不是该变例的着法。💡 可以用提示查看下一步。', 'es': 'No es la jugada de esta línea. 💡 Usa una pista para ver la siguiente.', 'pt': 'Não é o lance desta linha. 💡 Use uma dica para ver o próximo.', 'fr': 'Ce n\'est pas le coup de cette ligne. 💡 Utilisez un indice pour voir le suivant.', 'de': 'Das ist nicht der Zug dieser Variante. 💡 Mit einem Tipp siehst du den nächsten Zug.', 'ru': 'Это не ход из этого варианта. 💡 Подсказка покажет следующий ход.', 'it': 'Non è la mossa di questa linea. 💡 Usa un suggerimento per vedere la prossima.', 'tr': 'Bu varyantın hamlesi değil. 💡 İpucuyla sonraki hamleyi görebilirsin.', 'vi': 'Đây không phải nước của diễn biến này. 💡 Dùng gợi ý để xem nước tiếp theo.'},
 'E_OK': {'ko': '수순을 끝까지 뒀어요!', 'en': 'You played the whole line!', 'ja': '手順を最後まで指しました！', 'zh': '你走完了整套着法！', 'es': '¡Has jugado toda la línea!', 'pt': 'Você jogou a linha inteira!', 'fr': 'Vous avez joué toute la ligne !', 'de': 'Du hast die ganze Variante gespielt!', 'ru': 'Вы разыграли весь вариант!', 'it': 'Hai giocato tutta la linea!', 'tr': 'Varyantın tamamını oynadın!', 'vi': 'Bạn đã đi hết diễn biến!'},
 'E_READ': {'ko': '수순이 끝난 국면을 읽어 볼까요? {an}{nxt}', 'en': 'Let\'s read the position at the end of the line. {an}{nxt}', 'ja': '手順が終わった局面を読んでみましょう。{an}{nxt}', 'zh': '来解读一下着法结束后的局面。{an}{nxt}', 'es': 'Leamos la posición al final de la línea. {an}{nxt}', 'pt': 'Vamos ler a posição no fim da linha. {an}{nxt}', 'fr': 'Lisons la position à la fin de la ligne. {an}{nxt}', 'de': 'Lesen wir die Stellung am Ende der Variante. {an}{nxt}', 'ru': 'Разберём позицию в конце варианта. {an}{nxt}', 'it': 'Leggiamo la posizione alla fine della linea. {an}{nxt}', 'tr': 'Varyantın sonundaki konumu okuyalım. {an}{nxt}', 'vi': 'Cùng đọc thế cờ ở cuối diễn biến nhé. {an}{nxt}'},
 'E_NEXT': {'ko': ' 이 국면에서 엔진이 추천하는 {s}의 다음 수는 {san}{cop}. {d}', 'en': ' Here the engine recommends {san} as {s}\'s next move. {d}', 'ja': 'この局面でエンジンが勧める{s}の次の手は{san}です。{d}', 'zh': '在这个局面里，引擎推荐{s}下一步走{san}。{d}', 'es': ' Aquí el motor recomienda {san} para {s}. {d}', 'pt': ' Aqui o motor recomenda {san} para {s}. {d}', 'fr': ' Ici, le moteur recommande {san} pour {s}. {d}', 'de': ' Hier empfiehlt die Engine {san} als nächsten Zug für {s}. {d}', 'ru': ' Здесь движок рекомендует {G} ход {san}. {d}', 'it': ' Qui il motore consiglia {san} per il {s2}. {d}', 'tr': ' Bu konumda motorun {s} için önerdiği sonraki hamle {san}. {d}', 'vi': ' Ở thế cờ này, máy gợi ý nước tiếp theo của {s} là {san}. {d}'},
 'E_BIG': {'ko': '{kfam}의 큰 그림: {fdesc}', 'en': 'The big picture of the {fam}: {fdesc}', 'ja': '{fam}の全体像：{fdesc}', 'zh': '{fam}的整体思路：{fdesc}', 'es': 'La idea general ({fam}): {fdesc}', 'pt': 'A ideia geral ({fam}): {fdesc}', 'fr': 'Les grandes idées ({fam}) : {fdesc}', 'de': 'Das große Bild ({fam}): {fdesc}', 'ru': 'Общая картина ({fam}): {fdesc}', 'it': 'Il quadro generale ({fam}): {fdesc}', 'tr': 'Genel resim ({fam}): {fdesc}', 'vi': 'Bức tranh lớn của {fam}: {fdesc}'},
 'E_DRILL': {'ko': '{kfam} 실전 퍼즐이에요. (오프라인 문제는 오프닝 단계 문제로 대신해요.)', 'en': 'Real-game puzzles from the {fam}. (Offline, opening-phase puzzles are used instead.)', 'ja': '{fam}の実戦パズルです。（オフラインではオープニング段階の問題で代わりにします。）', 'zh': '{fam}的实战谜题。（离线时用开局阶段的题目代替。）', 'es': 'Problemas reales ({fam}). (Sin conexión se usan problemas de apertura.)', 'pt': 'Problemas reais ({fam}). (Offline, são usados problemas de abertura.)', 'fr': 'Problèmes réels ({fam}). (Hors ligne, des problèmes d\'ouverture sont utilisés.)', 'de': 'Echte Aufgaben ({fam}). (Offline werden Eröffnungsaufgaben verwendet.)', 'ru': 'Задачи из реальных партий: {fam}. (Офлайн используются дебютные задачи.)', 'it': 'Problemi reali: {fam}. (Offline si usano problemi d\'apertura.)', 'tr': 'Gerçek oyun bulmacaları ({fam}). (Çevrimdışıyken açılış aşaması bulmacaları kullanılır.)', 'vi': 'Câu đố thực chiến của {fam}. (Khi ngoại tuyến sẽ dùng câu đố giai đoạn khai cuộc.)'},
})
# 'the Sicilian Defense' 처럼 관사가 어색한 언어는 이름만
for k in ('E_BIG', 'E_DRILL'):
    pass

SECS_ML = {
 'enc-sicilian': ({'en': 'Part 30 · Opening encyclopedia ① Sicilian', 'ja': '第30部 · オープニング百科 ① シシリアン', 'zh': '第30部分 · 开局百科 ① 西西里', 'es': 'Parte 30 · Enciclopedia de aperturas ① Siciliana', 'pt': 'Parte 30 · Enciclopédia de aberturas ① Siciliana', 'fr': 'Partie 30 · Encyclopédie des ouvertures ① Sicilienne', 'de': 'Teil 30 · Eröffnungslexikon ① Sizilianisch', 'ru': 'Часть 30 · Энциклопедия дебютов ① Сицилианская', 'it': 'Parte 30 · Enciclopedia delle aperture ① Siciliana', 'tr': 'Bölüm 30 · Açılış ansiklopedisi ① Sicilya', 'vi': 'Phần 30 · Bách khoa khai cuộc ① Sicilian'},
                  {'en': 'The main Sicilian variations, with an explanation for every move', 'ja': 'シシリアンの主要変化を一手ごとの解説付きで', 'zh': '西西里防御的主要变例，每步都有讲解', 'es': 'Las principales variantes de la Siciliana, con explicación de cada jugada', 'pt': 'As principais variantes da Siciliana, com explicação de cada lance', 'fr': 'Les grandes variantes de la Sicilienne, chaque coup expliqué', 'de': 'Die wichtigsten Sizilianisch-Varianten mit Erklärung zu jedem Zug', 'ru': 'Главные варианты Сицилианской с объяснением каждого хода', 'it': 'Le principali varianti della Siciliana, con spiegazione di ogni mossa', 'tr': 'Sicilya\'nın ana varyantları, her hamle açıklamalı', 'vi': 'Các biến chính của Sicilian, giải thích từng nước'}),
 'enc-e4e5': ({'en': 'Part 31 · Opening encyclopedia ② 1.e4 e5', 'ja': '第31部 · オープニング百科 ② 1.e4 e5', 'zh': '第31部分 · 开局百科 ② 1.e4 e5', 'es': 'Parte 31 · Enciclopedia de aperturas ② 1.e4 e5', 'pt': 'Parte 31 · Enciclopédia de aberturas ② 1.e4 e5', 'fr': 'Partie 31 · Encyclopédie des ouvertures ② 1.e4 e5', 'de': 'Teil 31 · Eröffnungslexikon ② 1.e4 e5', 'ru': 'Часть 31 · Энциклопедия дебютов ② 1.e4 e5', 'it': 'Parte 31 · Enciclopedia delle aperture ② 1.e4 e5', 'tr': 'Bölüm 31 · Açılış ansiklopedisi ② 1.e4 e5', 'vi': 'Phần 31 · Bách khoa khai cuộc ② 1.e4 e5'},
              {'en': 'Ruy Lopez, Italian, Scotch, Petrov, Four Knights, Vienna, King\'s Gambit, Philidor'}),
 'enc-e4other': ({'en': 'Part 32 · Opening encyclopedia ③ Replies to 1.e4', 'ja': '第32部 · オープニング百科 ③ 1.e4への反撃', 'zh': '第32部分 · 开局百科 ③ 应对1.e4', 'es': 'Parte 32 · Enciclopedia de aperturas ③ Respuestas a 1.e4', 'pt': 'Parte 32 · Enciclopédia de aberturas ③ Respostas a 1.e4', 'fr': 'Partie 32 · Encyclopédie des ouvertures ③ Réponses à 1.e4', 'de': 'Teil 32 · Eröffnungslexikon ③ Antworten auf 1.e4', 'ru': 'Часть 32 · Энциклопедия дебютов ③ Ответы на 1.e4', 'it': 'Parte 32 · Enciclopedia delle aperture ③ Risposte a 1.e4', 'tr': 'Bölüm 32 · Açılış ansiklopedisi ③ 1.e4\'e karşı', 'vi': 'Phần 32 · Bách khoa khai cuộc ③ Đáp lại 1.e4'},
                 {'en': 'French, Caro-Kann, Alekhine, Scandinavian, Pirc, Modern'}),
 'enc-qg': ({'en': 'Part 33 · Opening encyclopedia ④ Queen\'s Gambit', 'ja': '第33部 · オープニング百科 ④ クイーンズギャンビット', 'zh': '第33部分 · 开局百科 ④ 后翼弃兵', 'es': 'Parte 33 · Enciclopedia de aperturas ④ Gambito de dama', 'pt': 'Parte 33 · Enciclopédia de aberturas ④ Gambito da dama', 'fr': 'Partie 33 · Encyclopédie des ouvertures ④ Gambit dame', 'de': 'Teil 33 · Eröffnungslexikon ④ Damengambit', 'ru': 'Часть 33 · Энциклопедия дебютов ④ Ферзевый гамбит', 'it': 'Parte 33 · Enciclopedia delle aperture ④ Gambetto di donna', 'tr': 'Bölüm 33 · Açılış ansiklopedisi ④ Vezir gambiti', 'vi': 'Phần 33 · Bách khoa khai cuộc ④ Gambit Hậu'},
            {'en': 'QGD, QGA, Slav, Semi-Slav, Catalan, Tarrasch'}),
 'enc-indian': ({'en': 'Part 34 · Opening encyclopedia ⑤ Indian defences and the Dutch', 'ja': '第34部 · オープニング百科 ⑤ インディアンとダッチ', 'zh': '第34部分 · 开局百科 ⑤ 印度防御与荷兰防御', 'es': 'Parte 34 · Enciclopedia de aperturas ⑤ Defensas indias y holandesa', 'pt': 'Parte 34 · Enciclopédia de aberturas ⑤ Defesas índias e holandesa', 'fr': 'Partie 34 · Encyclopédie des ouvertures ⑤ Défenses indiennes et hollandaise', 'de': 'Teil 34 · Eröffnungslexikon ⑤ Indische Verteidigungen und Holländisch', 'ru': 'Часть 34 · Энциклопедия дебютов ⑤ Индийские защиты и голландская', 'it': 'Parte 34 · Enciclopedia delle aperture ⑤ Difese indiane e olandese', 'tr': 'Bölüm 34 · Açılış ansiklopedisi ⑤ Hint savunmaları ve Hollanda', 'vi': 'Phần 34 · Bách khoa khai cuộc ⑤ Phòng thủ Ấn Độ và Hà Lan'},
                {'en': 'King\'s Indian, Nimzo-Indian, Queen\'s Indian, Grünfeld, Benoni, Bogo-Indian, Dutch'}),
 'enc-flank': ({'en': 'Part 35 · Opening encyclopedia ⑥ Flank openings', 'ja': '第35部 · オープニング百科 ⑥ フランクオープニング', 'zh': '第35部分 · 开局百科 ⑥ 侧翼开局', 'es': 'Parte 35 · Enciclopedia de aperturas ⑥ Aperturas de flanco', 'pt': 'Parte 35 · Enciclopédia de aberturas ⑥ Aberturas de flanco', 'fr': 'Partie 35 · Encyclopédie des ouvertures ⑥ Ouvertures de flanc', 'de': 'Teil 35 · Eröffnungslexikon ⑥ Flankeneröffnungen', 'ru': 'Часть 35 · Энциклопедия дебютов ⑥ Фланговые дебюты', 'it': 'Parte 35 · Enciclopedia delle aperture ⑥ Aperture di fianco', 'tr': 'Bölüm 35 · Açılış ansiklopedisi ⑥ Kanat açılışları', 'vi': 'Phần 35 · Bách khoa khai cuộc ⑥ Khai cuộc cánh'},
               {'en': 'English, Réti'}),
}


def ko_sub(s):
    for a, k in WORDS: s = s.replace(a, k)
    return s


def side_word(c):  # E_D 의 '백/흑'
    return M(ko='백', en='White', ja='白', zh='白', es='Blancas', pt='Brancas', fr='Blancs', de='Weiß', ru='Белые', it='Bianco', tr='Beyaz', vi='Trắng') if c == 'w' else \
           M(ko='흑', en='Black', ja='黒', zh='黑', es='Negras', pt='Pretas', fr='Noirs', de='Schwarz', ru='Чёрные', it='Nero', tr='Siyah', vi='Đen')


def notes_for(pre, seq):
    b = chess.Board(); prev = None; pc = False
    for san in pre:
        m = b.parse_san(san); pc = b.is_capture(m); prev = m; b.push(m)
    out = []
    for san in seq:
        m = b.parse_san(san); out.append(describe_m(b, m, prev, pc)); pc = b.is_capture(m); prev = m; b.push(m)
    return out, b


from ml import moves_n

src = open('js/lessons-encyclopedia.js').read()
head, body = src.split('export const ENCYCLOPEDIA_SECTIONS = ')
secs = json.loads(body.rstrip().rstrip(';'))
changed = []


def chk(old, m, where):
    if old != m['ko']: changed.append((where, old, m['ko']))


for sec in secs:
    t, d = SECS_ML[sec['id']]
    sec['title'] = M(dict(t, ko=sec['title'])); sec['desc'] = M(dict(d, ko=sec['desc']))
    for les in sec['lessons']:
        s0 = les['s'][0]['x']
        mm = re.match(r'\[(\w+)\] (.+?) — (.+?)\. (.*) \(([^()]*(?:\([^()]*\))?[^()]*)\)$', s0)
        eco, name = mm.group(1), mm.group(5)
        # V 항목 찾기
        vi = None
        for i, (fam, var, side, kvar, desc) in enumerate(V):
            kfam, fdesc = FAM[fam]
            if s0 == f'[{eco}] {kfam} — {kvar}. {desc} ({name})':
                vi = i; break
        assert vi is not None, s0
        fam, var, side, kvar, desc = V[vi]; kfam, fdesc = FAM[fam]
        les['s'][0]['x'] = T('E_X0', eco=eco, kfam=kfam, kvar=kvar, desc=M(ko=desc, en=V_EN[vi]), name=name)
        sub = name.split(': ', 1)[1].split(', ', 1)
        subname = ko_sub(sub[1]) if len(sub) > 1 else ''
        title = T('E_TITLE', kfam=kfam, kvar=kvar, fam=fam, var=var) + (M(ko=f' ({subname})', en=f' ({sub[1]})') if subname else '')
        if les['t'].endswith(' — 심화 수순'): title = title + T('E_DEEP')
        chk(les['t'], title, les['id']); les['t'] = title
        st = les['s'][1]
        mv = ([st['mv']] if st['mv'] else []) + st['seq'].split()
        n = len(mv)
        dd = T('E_D', eco=eco, side=side_word(side), n=n)
        chk(les['d'], dd, les['id']); les['d'] = dd
        if side == 'w':
            notes, endb = notes_for([], mv)
            x = T('E_PLAYW', n=n // 2 + n % 2, nm=moves_n(n // 2 + n % 2))
        else:
            notes, endb = notes_for(mv[:1], mv[1:])
            x = T('E_PLAYB')
        for k, (o, nw) in enumerate(zip(st['notes'], notes)): chk(o, nw, f"{les['id']} note{k}")
        st['notes'] = notes; chk(st['x'], x, les['id']); st['x'] = x; st['no'] = T('E_NO'); st['ok'] = T('E_OK')
        rd = les['s'][2]['x']
        nxt = M.of('')
        m2 = re.search(r' 이 국면에서 엔진이 추천하는 (백|흑)의 다음 수는 (\S+?)(?:이에요|예요)\. ', rd)
        if m2:
            sn = m2.group(2); mvx = endb.parse_san(sn)
            cop = '이에요' if kjs(sn, '이').endswith('이') else '예요'
            sd = sw(endb.turn)
            nxt = T('E_NEXT', s=sd['s'], G=sd['G'], s2=M(ko='', en='', it=('Bianco' if endb.turn else 'Nero')), san=sn, cop=cop, d=describe_m(endb, mvx))
        rdm = T('E_READ', an=analyze_m(endb), nxt=nxt)
        chk(rd, rdm, les['id'] + ' read'); les['s'][2]['x'] = rdm
        big = T('E_BIG', kfam=kfam, fam=fam, fdesc=M(ko=fdesc, en=FAM_EN[fam]))
        chk(les['s'][3]['x'], big, les['id']); les['s'][3]['x'] = big
        dr = T('E_DRILL', kfam=kfam, fam=fam)
        chk(les['s'][4]['x'], dr, les['id']); les['s'][4]['x'] = dr

for c in changed[:20]: print('CHANGED', c)
print('changed', len(changed))
secs = finalize(secs)
print('overlay', save_overlay('encyclopedia'))
open('js/lessons-encyclopedia.js', 'w').write(head + 'export const ENCYCLOPEDIA_SECTIONS = ' + json.dumps(secs, ensure_ascii=False, indent=0) + ';\n')

"""수순이 끝난 국면의 특징 설명 (gen_encyclopedia.analyze 의 여러 언어 판, 한국어는 같다)"""
import chess
from ml import M, T, LANGS, add_templates

CJK = ('ja', 'zh')
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
_S = {  # 문장 첫머리용, 문장 안, 러시아어 생격
 'S': {'w': M(ko='백', en='White', ja='白', zh='白方', es='Las blancas', pt='As brancas', fr='Les Blancs', de='Weiß', ru='Белые', it='Il Bianco', tr='Beyaz', vi='Trắng'),
       'b': M(ko='흑', en='Black', ja='黒', zh='黑方', es='Las negras', pt='As pretas', fr='Les Noirs', de='Schwarz', ru='Чёрные', it='Il Nero', tr='Siyah', vi='Đen')},
 's': {'w': M(ko='백', en='White', ja='白', zh='白方', es='las blancas', pt='as brancas', fr='les Blancs', de='Weiß', ru='белые', it='il Bianco', tr='Beyaz', vi='Trắng'),
       'b': M(ko='흑', en='Black', ja='黒', zh='黑方', es='las negras', pt='as pretas', fr='les Noirs', de='Schwarz', ru='чёрные', it='il Nero', tr='Siyah', vi='Đen')},
 'G': {'w': M(ko='백', en='White', ja='白', zh='白方', es='las blancas', pt='as brancas', fr='les Blancs', de='Weiß', ru='белых', it='il Bianco', tr='Beyaz', vi='Trắng'),
       'b': M(ko='흑', en='Black', ja='黒', zh='黑方', es='las negras', pt='as pretas', fr='les Noirs', de='Schwarz', ru='чёрных', it='il Nero', tr='Siyah', vi='Đen')},
}


def sw(c, pre=''):
    k = 'w' if c == chess.WHITE else 'b'
    return {pre + n: _S[n][k] for n in _S}


add_templates({
 'A_DEV': {'ko': '가벼운 기물(나이트·비숍)은 백이 {w}개, 흑이 {b}개 나왔어요.', 'en': 'Minor pieces (knights and bishops) developed: White {w}, Black {b}.', 'ja': '展開した小駒（ナイト・ビショップ）は白が{w}個、黒が{b}個です。', 'zh': '已出动的轻子（马和象）：白方{w}个，黑方{b}个。', 'es': 'Piezas menores (caballos y alfiles) desarrolladas: blancas {w}, negras {b}.', 'pt': 'Peças menores (cavalos e bispos) desenvolvidas: brancas {w}, pretas {b}.', 'fr': 'Pièces mineures (cavaliers et fous) développées : Blancs {w}, Noirs {b}.', 'de': 'Entwickelte Leichtfiguren (Springer und Läufer): Weiß {w}, Schwarz {b}.', 'ru': 'Развито лёгких фигур (кони и слоны): у белых {w}, у чёрных {b}.', 'it': 'Pezzi minori (cavalli e alfieri) sviluppati: Bianco {w}, Nero {b}.', 'tr': 'Gelişmiş hafif taşlar (at ve fil): Beyaz {w}, Siyah {b}.', 'vi': 'Quân nhẹ (mã và tượng) đã phát triển: Trắng {w}, Đen {b}.'},
 'A_AHEAD': {'ko': ' 전개는 {S}이 앞서요.', 'en': ' {S} is ahead in development.', 'ja': '展開は{S}がリードしています。', 'zh': '出子方面{S}领先。', 'es': ' {S} van por delante en desarrollo.', 'pt': ' {S} estão à frente no desenvolvimento.', 'fr': ' {S} sont en avance de développement.', 'de': ' {S} ist in der Entwicklung voraus.', 'ru': ' {S} опережают в развитии.', 'it': ' {S} è in vantaggio di sviluppo.', 'tr': ' Gelişimde {S} önde.', 'vi': ' {S} đi trước về phát triển.'},
 'A_OPP': {'ko': '양쪽이 서로 반대쪽으로 캐슬링했어요. 서로 상대 킹 쪽 폰을 밀어 공격하는 속도 싸움이 돼요.', 'en': 'The two sides have castled on opposite wings. It becomes a race, each pushing pawns against the other\'s king.', 'ja': '両者が反対側にキャスリングしました。互いに相手キング側のポーンを進めて攻める速度勝負になります。', 'zh': '双方异侧易位。这会变成比速度的对攻：各自向对方王一侧推兵。', 'es': 'Los dos bandos se han enrocado en flancos opuestos. Será una carrera en la que cada uno lanza sus peones contra el rey rival.', 'pt': 'Os dois lados rocaram em alas opostas. Vira uma corrida, cada um avançando peões contra o rei adversário.', 'fr': 'Les deux camps ont roqué de côtés opposés. C\'est une course : chacun lance ses pions contre le roi adverse.', 'de': 'Beide Seiten haben entgegengesetzt rochiert. Es wird ein Wettlauf, in dem jeder seine Bauern gegen den gegnerischen König vorschiebt.', 'ru': 'Стороны рокировали в разные стороны. Начинается гонка: каждый двигает пешки на короля соперника.', 'it': 'I due lati hanno arroccato su ali opposte. Diventa una corsa, ognuno spinge i pedoni contro il re avversario.', 'tr': 'İki taraf ters kanatlara rok yaptı. Herkesin rakip şaha piyon sürdüğü bir hız yarışı olur.', 'vi': 'Hai bên nhập thành ngược cánh. Đây là cuộc đua tốc độ, mỗi bên đẩy tốt vào vua đối phương.'},
 'A_MID2': {'ko': '양쪽 킹이 아직 가운데에 있어요. 다음 몇 수 안에 캐슬링으로 킹을 안전하게 하는 게 우선이에요.', 'en': 'Both kings are still in the centre. The priority over the next few moves is to castle and make the king safe.', 'ja': '両方のキングがまだ中央にいます。数手以内にキャスリングしてキングを安全にするのが最優先です。', 'zh': '双方的王都还在中间。接下来几步的首要任务是易位，让王安全。', 'es': 'Los dos reyes siguen en el centro. Lo prioritario en las próximas jugadas es enrocar y poner al rey a salvo.', 'pt': 'Os dois reis ainda estão no centro. A prioridade nos próximos lances é rocar e deixar o rei seguro.', 'fr': 'Les deux rois sont encore au centre. La priorité des prochains coups est de roquer pour mettre le roi à l\'abri.', 'de': 'Beide Könige stehen noch in der Mitte. In den nächsten Zügen hat die Rochade und die Sicherheit des Königs Vorrang.', 'ru': 'Оба короля ещё в центре. В ближайшие ходы главное — рокировать и обезопасить короля.', 'it': 'Entrambi i re sono ancora al centro. Nelle prossime mosse la priorità è arroccare e mettere il re al sicuro.', 'tr': 'İki şah da hâlâ merkezde. Önümüzdeki birkaç hamlede öncelik rok yapıp şahı güvene almak.', 'vi': 'Cả hai vua vẫn ở giữa. Ưu tiên trong vài nước tới là nhập thành để vua an toàn.'},
 'A_MID1': {'ko': '{s} 킹만 아직 가운데에 있어요. 상대는 중앙을 열어 그 킹을 노릴 수 있어요.', 'en': 'Only {s}\'s king is still in the centre. The opponent can open the centre and go after it.', 'ja': '{s}のキングだけがまだ中央にいます。相手は中央を開いてそのキングを狙えます。', 'zh': '只有{s}的王还在中间。对方可以打开中心去攻击它。', 'es': 'Solo el rey de {s} sigue en el centro. El rival puede abrir el centro e ir a por él.', 'pt': 'Só o rei de {s} ainda está no centro. O adversário pode abrir o centro e ir atrás dele.', 'fr': 'Seul le roi de {s} est encore au centre. L\'adversaire peut ouvrir le centre pour l\'attaquer.', 'de': 'Nur der König von {s} steht noch in der Mitte. Der Gegner kann das Zentrum öffnen und ihn angreifen.', 'ru': 'Только король {G} ещё в центре. Соперник может вскрыть центр и атаковать его.', 'it': 'Solo il re del{s2} è ancora al centro. L\'avversario può aprire il centro e attaccarlo.', 'tr': 'Yalnızca {s} şahı hâlâ merkezde. Rakip merkezi açıp o şaha saldırabilir.', 'vi': 'Chỉ vua {s} còn ở giữa. Đối thủ có thể mở trung tâm để tấn công nó.'},
 'A_CAST': {'ko': '양쪽 모두 캐슬링을 마쳤어요.', 'en': 'Both sides have castled.', 'ja': '両者ともキャスリングを済ませました。', 'zh': '双方都已易位。', 'es': 'Los dos bandos se han enrocado.', 'pt': 'Os dois lados já rocaram.', 'fr': 'Les deux camps ont roqué.', 'de': 'Beide Seiten haben rochiert.', 'ru': 'Обе стороны рокировали.', 'it': 'Entrambi i lati hanno arroccato.', 'tr': 'İki taraf da rok yaptı.', 'vi': 'Cả hai bên đã nhập thành.'},
 'A_TEN': {'ko': '{ten} 폰이 서로 맞닿아 있어 중앙 긴장이 남아 있어요. 누가 먼저 바꾸느냐가 구조를 정해요.', 'en': 'The pawns on {ten} are in contact, so central tension remains. Who exchanges first will decide the structure.', 'ja': '{ten}のポーンが接していて、中央の緊張が残っています。どちらが先に交換するかで形が決まります。', 'zh': '{ten}的兵互相接触，中心仍有张力。谁先兑换将决定兵形。', 'es': 'Los peones de {ten} están en contacto, así que sigue la tensión central. Quien cambie primero decidirá la estructura.', 'pt': 'Os peões em {ten} estão em contato, então a tensão central continua. Quem trocar primeiro decide a estrutura.', 'fr': 'Les pions {ten} sont au contact : la tension centrale demeure. Celui qui échange le premier décidera de la structure.', 'de': 'Die Bauern {ten} berühren sich, die Spannung im Zentrum bleibt. Wer zuerst tauscht, bestimmt die Struktur.', 'ru': 'Пешки {ten} стоят вплотную — напряжение в центре сохраняется. Кто первым разменяет, тот определит структуру.', 'it': 'I pedoni {ten} sono a contatto, quindi la tensione centrale resta. Chi cambia per primo decide la struttura.', 'tr': '{ten} piyonları temas hâlinde, merkezdeki gerilim sürüyor. İlk değişimi kim yaparsa yapıyı o belirler.', 'vi': 'Các tốt {ten} chạm nhau nên trung tâm vẫn căng. Ai đổi trước sẽ quyết định cấu trúc.'},
 'A_MAT': {'ko': '{s}이 물질로 {n}점 앞서고, {o}은 그 대가로 빠른 전개나 활동적인 기물을 얻었어요.', 'en': '{s} is {n} {pts} up in material, and {o} has quick development or active pieces in return.', 'ja': '{s}が駒得で{n}点リードし、{o}はその代わりに素早い展開や活発な駒を得ました。', 'zh': '{s}子力领先{n}分，{o}则获得了快速出子或活跃棋子作为补偿。', 'es': '{S} tienen {n} {pts} más de material, y {o} reciben a cambio desarrollo rápido o piezas activas.', 'pt': '{S} têm {n} {pts} a mais de material, e {o} recebem em troca desenvolvimento rápido ou peças ativas.', 'fr': '{S} ont {n} {pts} de matériel en plus, et {o} obtiennent en échange un développement rapide ou des pièces actives.', 'de': '{S} hat {n} {pts} Material mehr, {o} dafür schnelle Entwicklung oder aktive Figuren.', 'ru': '{S} впереди по материалу на {n} {pts}, а {o} получили взамен быстрое развитие или активные фигуры.', 'it': '{S} ha {n} {pts} di materiale in più, e {o} ottiene in cambio sviluppo rapido o pezzi attivi.', 'tr': '{S} malzemede {n} puan önde, {o} ise karşılığında hızlı gelişim ya da aktif taşlar elde etti.', 'vi': '{S} hơn {n} điểm quân, còn {o} đổi lại có phát triển nhanh hoặc quân hoạt động.'},
 'A_ISO': {'ko': '{s}의 {sqs} 폰은 이웃 줄에 같은 편 폰이 없는 고립 폰이에요. 앞 칸이 상대 기물의 좋은 거점이 돼요.', 'en': '{s}\'s pawn on {sqs} is isolated, with no friendly pawn on a neighbouring file. The square in front of it becomes a good outpost for enemy pieces.', 'ja': '{s}の{sqs}のポーンは、隣の列に味方のポーンがない孤立ポーンです。その前のマスは相手の駒の良い拠点になります。', 'zh': '{s}在{sqs}的兵是孤兵，相邻线上没有己方的兵。它前面的格子会成为对方棋子的好据点。', 'es': 'El peón de {s} en {sqs} está aislado: no hay peones propios en las columnas vecinas. La casilla de delante es un buen puesto para las piezas rivales.', 'pt': 'O peão de {s} em {sqs} está isolado: não há peões aliados nas colunas vizinhas. A casa da frente vira um bom posto para as peças adversárias.', 'fr': 'Le pion de {s} en {sqs} est isolé : aucun pion du même camp sur les colonnes voisines. La case devant lui devient un bon avant-poste pour l\'adversaire.', 'de': 'Der Bauer von {s} auf {sqs} ist isoliert – kein eigener Bauer auf den Nachbarlinien. Das Feld davor wird ein guter Vorposten für gegnerische Figuren.', 'ru': 'Пешка {G} {sqs} изолирована: на соседних вертикалях нет своих пешек. Поле перед ней становится хорошим форпостом для фигур соперника.', 'it': 'Il pedone del{s2} in {sqs} è isolato: nessun pedone amico sulle colonne vicine. La casa davanti diventa un buon avamposto per i pezzi avversari.', 'tr': '{s} tarafının {sqs} piyonu izole: komşu hatlarda kendi piyonu yok. Önündeki kare rakip taşlar için iyi bir ileri karakol olur.', 'vi': 'Tốt {sqs} của {s} là tốt cô lập, cột bên cạnh không có tốt phe mình. Ô phía trước trở thành tiền đồn tốt cho quân đối phương.'},
 'A_DBL': {'ko': '{s}에게 {f}줄 겹친 폰이 있어요.', 'en': '{s} has doubled pawns on the {f}-file.', 'ja': '{s}には{f}列の二重ポーンがあります。', 'zh': '{s}在{f}线上有叠兵。', 'es': '{S} tienen peones doblados en la columna {f}.', 'pt': '{S} têm peões dobrados na coluna {f}.', 'fr': '{S} ont des pions doublés sur la colonne {f}.', 'de': '{S} hat Doppelbauern auf der {f}-Linie.', 'ru': 'У {G} сдвоенные пешки на линии {f}.', 'it': '{S} ha pedoni doppiati sulla colonna {f}.', 'tr': '{S} tarafının {f} hattında çifte piyonu var.', 'vi': '{S} có tốt chồng ở cột {f}.'},
 'A_BP': {'ko': '{s}이 비숍 쌍을 가져서 판이 열릴수록 유리해요.', 'en': '{s} has the bishop pair, which gets stronger as the position opens.', 'ja': '{s}がビショップペアを持っているので、盤面が開くほど有利です。', 'zh': '{s}拥有双象，局面越开放越有利。', 'es': '{S} tienen la pareja de alfiles, que gana fuerza cuanto más se abre la posición.', 'pt': '{S} têm o par de bispos, que fica mais forte quanto mais a posição se abre.', 'fr': '{S} ont la paire de fous, d\'autant plus forte que la position s\'ouvre.', 'de': '{S} hat das Läuferpaar, das umso stärker wird, je offener die Stellung ist.', 'ru': 'У {G} два слона — чем открытее позиция, тем это сильнее.', 'it': '{S} ha la coppia degli alfieri, più forte quanto più la posizione si apre.', 'tr': '{S} fil çiftine sahip; pozisyon açıldıkça bu avantaj büyür.', 'vi': '{S} có cặp tượng, thế cờ càng mở càng có lợi.'},
 'A_SP': {'ko': '{s} 폰이 더 앞으로 나와 있어 공간이 넓어요. 좁은 쪽은 기물 교환으로 숨통을 틔워요.', 'en': '{s}\'s pawns are further advanced, giving more space. The cramped side looks to trade pieces to breathe.', 'ja': '{s}のポーンがより前に出ていて空間が広いです。狭い側は駒の交換で息をつきます。', 'zh': '{s}的兵推得更靠前，空间更大。空间狭小的一方要靠兑子来缓解。', 'es': 'Los peones de {s} están más avanzados y les dan más espacio. El bando apretado busca cambios para respirar.', 'pt': 'Os peões de {s} estão mais avançados e dão mais espaço. O lado apertado busca trocas para respirar.', 'fr': 'Les pions de {s} sont plus avancés et donnent plus d\'espace. Le camp à l\'étroit cherche des échanges pour respirer.', 'de': 'Die Bauern von {s} stehen weiter vorn und bringen mehr Raum. Die beengte Seite sucht Figurentausch, um Luft zu bekommen.', 'ru': 'Пешки {G} продвинуты дальше — у них больше пространства. Стеснённая сторона ищет размены, чтобы освободиться.', 'it': 'I pedoni del{s2} sono più avanzati e danno più spazio. Il lato costretto cerca cambi per respirare.', 'tr': '{s} piyonları daha ileride, bu da daha fazla alan sağlıyor. Sıkışık taraf rahatlamak için taş değişimi arar.', 'vi': 'Tốt của {s} tiến xa hơn nên có nhiều không gian. Bên chật chội tìm cách đổi quân để dễ thở.'},
 'A_OPEN': {'ko': '{f}줄이 열려 있어요. 룩을 먼저 세우는 쪽이 그 줄을 차지해요.', 'en': 'The {f}-file is open. Whoever puts a rook there first will control it.', 'ja': '{f}列が開いています。先にルークを置いた側がその列を握ります。', 'zh': '{f}线是开放的。谁先把车放上去，谁就控制它。', 'es': 'La columna {f} está abierta. Quien coloque antes una torre allí la controlará.', 'pt': 'A coluna {f} está aberta. Quem colocar uma torre ali primeiro vai controlá-la.', 'fr': 'La colonne {f} est ouverte. Le premier à y placer une tour la contrôlera.', 'de': 'Die {f}-Linie ist offen. Wer zuerst einen Turm dorthin stellt, beherrscht sie.', 'ru': 'Линия {f} открыта. Кто первым поставит туда ладью, тот и завладеет ею.', 'it': 'La colonna {f} è aperta. Chi ci mette prima una torre la controllerà.', 'tr': '{f} hattı açık. Oraya önce kale koyan taraf hattı ele geçirir.', 'vi': 'Cột {f} đang mở. Bên nào đặt xe vào trước sẽ chiếm cột đó.'},
 'A_NONE': {'ko': '양쪽 모두 전개를 거의 마쳤어요. 이제 폰 구조에 맞는 계획을 세울 차례예요.', 'en': 'Both sides have nearly finished developing. Now it is time to make a plan that fits the pawn structure.', 'ja': '両者とも展開をほぼ終えました。次はポーンの形に合った計画を立てる番です。', 'zh': '双方都基本完成了出子。现在该根据兵形制定计划了。', 'es': 'Los dos bandos casi han terminado el desarrollo. Ahora toca un plan acorde con la estructura de peones.', 'pt': 'Os dois lados quase terminaram o desenvolvimento. Agora é hora de um plano de acordo com a estrutura de peões.', 'fr': 'Les deux camps ont presque fini leur développement. Place à un plan adapté à la structure de pions.', 'de': 'Beide Seiten haben fast fertig entwickelt. Jetzt braucht es einen Plan, der zur Bauernstruktur passt.', 'ru': 'Обе стороны почти завершили развитие. Пора составить план, исходя из пешечной структуры.', 'it': 'Entrambi i lati hanno quasi finito lo sviluppo. Ora serve un piano adatto alla struttura pedonale.', 'tr': 'İki taraf da gelişimi neredeyse tamamladı. Şimdi piyon yapısına uygun bir plan kurma zamanı.', 'vi': 'Cả hai bên gần xong phát triển. Giờ là lúc lập kế hoạch phù hợp với cấu trúc tốt.'},
})

add_templates({
 'A_ISOP': {'ko': '{s}의 {sqs} 폰은 이웃 줄에 같은 편 폰이 없는 고립 폰이에요. 앞 칸이 상대 기물의 좋은 거점이 돼요.', 'en': '{s}\'s pawns on {sqs} are isolated, with no friendly pawn on a neighbouring file. The squares in front of them become good outposts for enemy pieces.', 'ja': '{s}の{sqs}のポーンは、隣の列に味方のポーンがない孤立ポーンです。その前のマスは相手の駒の良い拠点になります。', 'zh': '{s}在{sqs}的兵是孤兵，相邻线上没有己方的兵。它们前面的格子会成为对方棋子的好据点。', 'es': 'Los peones de {s} en {sqs} están aislados: no hay peones propios en las columnas vecinas. Las casillas de delante son buenos puestos para las piezas rivales.', 'pt': 'Os peões de {s} em {sqs} estão isolados: não há peões aliados nas colunas vizinhas. As casas da frente viram bons postos para as peças adversárias.', 'fr': 'Les pions de {s} en {sqs} sont isolés : aucun pion du même camp sur les colonnes voisines. Les cases devant eux deviennent de bons avant-postes pour l\'adversaire.', 'de': 'Die Bauern von {s} auf {sqs} sind isoliert – kein eigener Bauer auf den Nachbarlinien. Die Felder davor werden gute Vorposten für gegnerische Figuren.', 'ru': 'Пешки {G} {sqs} изолированы: на соседних вертикалях нет своих пешек. Поля перед ними становятся хорошими форпостами для фигур соперника.', 'it': 'I pedoni del{s2} in {sqs} sono isolati: nessun pedone amico sulle colonne vicine. Le case davanti diventano buoni avamposti per i pezzi avversari.', 'tr': '{s} tarafının {sqs} piyonları izole: komşu hatlarda kendi piyonları yok. Önlerindeki kareler rakip taşlar için iyi ileri karakollar olur.', 'vi': 'Các tốt {sqs} của {s} là tốt cô lập, cột bên cạnh không có tốt phe mình. Các ô phía trước trở thành tiền đồn tốt cho quân đối phương.'},
 'A_OPENP': {'ko': '{f}줄이 열려 있어요. 룩을 먼저 세우는 쪽이 그 줄을 차지해요.', 'en': 'The {f} files are open. Whoever puts a rook there first will control them.', 'ja': '{f}列が開いています。先にルークを置いた側がその列を握ります。', 'zh': '{f}线是开放的。谁先把车放上去，谁就控制它们。', 'es': 'Las columnas {f} están abiertas. Quien coloque antes una torre allí las controlará.', 'pt': 'As colunas {f} estão abertas. Quem colocar uma torre ali primeiro vai controlá-las.', 'fr': 'Les colonnes {f} sont ouvertes. Le premier à y placer une tour les contrôlera.', 'de': 'Die {f}-Linien sind offen. Wer zuerst einen Turm dorthin stellt, beherrscht sie.', 'ru': 'Линии {f} открыты. Кто первым поставит туда ладью, тот и завладеет ими.', 'it': 'Le colonne {f} sono aperte. Chi ci mette prima una torre le controllerà.', 'tr': '{f} hatları açık. Oraya önce kale koyan taraf bu hatları ele geçirir.', 'vi': 'Các cột {f} đang mở. Bên nào đặt xe vào trước sẽ chiếm các cột đó.'},
})


def _it(c):
    # 이탈리아어 'del Bianco / del Nero'
    return M({l: ('o' if l != 'it' else ('Bianco' if c == chess.WHITE else 'Nero')) for l in LANGS}).map(lambda s: ' ' + s, ['it'])


def _j(xs, ko_sep, other_sep=', '):
    return M({l: (ko_sep if l == 'ko' else ('、' if l in CJK else other_sep)).join(xs) for l in LANGS})


def _sent(parts):
    return M({l: ''.join(p[l] for p in parts) if l in CJK else ' '.join(p[l] for p in parts) for l in LANGS})


def _pts(n):
    one = n == 1
    ru = 'очко' if n % 10 == 1 and n % 100 != 11 else ('очка' if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14 else 'очков')
    return M({'ko': '점', 'en': 'point' if one else 'points', 'es': 'punto' if one else 'puntos', 'pt': 'ponto' if one else 'pontos', 'fr': 'point' if one else 'points',
              'de': 'Punkt' if one else 'Punkte', 'ru': ru, 'it': 'punto' if one else 'punti', 'ja': '', 'zh': '', 'tr': '', 'vi': ''})


def analyze_m(b):
    out = []
    def where(c):
        k = b.king(c); f = chess.square_file(k); r = chess.square_rank(k)
        home = 0 if c == chess.WHITE else 7
        if r == home and f >= 6: return 'K'
        if r == home and f <= 2: return 'Q'
        return 'C'
    def side(c):
        d = sw(c); d['o'] = sw(not c)['s']; d['s2'] = _it(c); return d
    wk, bk = where(chess.WHITE), where(chess.BLACK)
    dev = {c: sum(1 for t in (chess.KNIGHT, chess.BISHOP) for sq in b.pieces(t, c) if chess.square_rank(sq) != (0 if c == chess.WHITE else 7)) for c in (chess.WHITE, chess.BLACK)}
    s = T('A_DEV', w=dev[chess.WHITE], b=dev[chess.BLACK])
    if dev[chess.WHITE] - dev[chess.BLACK] >= 2: s = s + T('A_AHEAD', **side(chess.WHITE))
    elif dev[chess.BLACK] - dev[chess.WHITE] >= 2: s = s + T('A_AHEAD', **side(chess.BLACK))
    out.append(s)
    if {wk, bk} == {'K', 'Q'}:
        out.append(T('A_OPP'))
    else:
        mid = [c for c in (chess.WHITE, chess.BLACK) if where(c) == 'C']
        if len(mid) == 2: out.append(T('A_MID2'))
        elif mid: out.append(T('A_MID1', **side(mid[0])))
        else: out.append(T('A_CAST'))
    ten = []
    for sq in b.pieces(chess.PAWN, chess.WHITE):
        for t in b.attacks(sq):
            q = b.piece_at(t)
            if q and q.piece_type == chess.PAWN and q.color == chess.BLACK: ten.append(f'{chess.square_name(sq)}–{chess.square_name(t)}')
    if ten: out.append(T('A_TEN', ten=_j(ten[:2], '·')))
    mat = {c: sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == c) for c in (chess.WHITE, chess.BLACK)}
    d = mat[chess.WHITE] - mat[chess.BLACK]
    if d:
        up = chess.WHITE if d > 0 else chess.BLACK
        n = abs(d)
        out.append(T('A_MAT', n=n, pts=_pts(n), **side(up)))
    for c in (chess.WHITE, chess.BLACK):
        pawns = list(b.pieces(chess.PAWN, c))
        files = [chess.square_file(s) for s in pawns]
        iso = [s for s in pawns if not any(abs(f - chess.square_file(s)) == 1 for f in files)]
        dbl = sorted({chess.square_file(s) for s in pawns if files.count(chess.square_file(s)) > 1})
        if iso and len(out) < 5:
            out.append(T('A_ISO' if len(iso[:2]) == 1 else 'A_ISOP', sqs=_j([chess.square_name(s) for s in iso[:2]], ', '), **side(c)))
        if dbl and len(out) < 5:
            out.append(T('A_DBL', f=_j(['abcdefgh'[f] for f in dbl], '·'), **side(c)))
    bp = {c: len(b.pieces(chess.BISHOP, c)) for c in (chess.WHITE, chess.BLACK)}
    if bp[chess.WHITE] == 2 and bp[chess.BLACK] < 2: out.append(T('A_BP', **side(chess.WHITE)))
    if bp[chess.BLACK] == 2 and bp[chess.WHITE] < 2: out.append(T('A_BP', **side(chess.BLACK)))
    sp_w = sum(1 for s in b.pieces(chess.PAWN, chess.WHITE) if chess.square_rank(s) >= 4)
    sp_b = sum(1 for s in b.pieces(chess.PAWN, chess.BLACK) if chess.square_rank(s) <= 3)
    if sp_w - sp_b >= 2: out.append(T('A_SP', **side(chess.WHITE)))
    if sp_b - sp_w >= 2: out.append(T('A_SP', **side(chess.BLACK)))
    opn = [f for f in range(8) if not any(chess.square_file(s) == f for s in b.pieces(chess.PAWN, chess.WHITE) | b.pieces(chess.PAWN, chess.BLACK))]
    if opn: out.append(T('A_OPEN' if len(opn) == 1 else 'A_OPENP', f=_j(['abcdefgh'[f] for f in opn], '·')))
    return _sent(out[:5]) if out else T('A_NONE')

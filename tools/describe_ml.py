"""describe.py 의 여러 언어 판: 수마다 하는 일을 국면에서 직접 읽어 M(언어별 문장)으로 만든다.
한국어 결과는 describe.py 와 같다(받치고로 끝나던 문장만 바로잡음)."""
import chess
from ml import M, T, LANGS, add_templates, piece, pdef

PK = {chess.PAWN: '폰', chess.KNIGHT: '나이트', chess.BISHOP: '비숍', chess.ROOK: '룩', chess.QUEEN: '퀸', chess.KING: '킹'}
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
CENTER = [chess.D4, chess.E4, chess.D5, chess.E5]
N = chess.square_name
CJK = ('ja', 'zh')

add_templates({
 'AT': {'ko': '{sq} {p}', 'en': 'the {p} on {sq}', 'ja': '{sq}の{p}', 'zh': '{sq}的{p}', 'es': '{pd} de {sq}', 'pt': '{pd} em {sq}', 'fr': '{pd} en {sq}', 'de': '{pd} auf {sq}', 'ru': '{pd} на {sq}', 'it': '{pd} in {sq}', 'tr': '{sq} karesindeki {pd}', 'vi': '{p} ở {sq}'},
 'D_OO': {'ko': '캐슬링으로 킹을 안전한 구석에 숨기고 룩을 중앙 쪽으로 꺼내요.', 'en': 'Castling tucks the king away in a safe corner and brings the rook towards the centre.', 'ja': 'キャスリングでキングを安全な隅に隠し、ルークを中央寄りに出します。', 'zh': '通过易位把王藏到安全的角落，同时把车调向中心。', 'es': 'El enroque esconde al rey en una esquina segura y acerca la torre al centro.', 'pt': 'O roque esconde o rei num canto seguro e traz a torre para o centro.', 'fr': 'Le roque met le roi à l\'abri dans un coin et rapproche la tour du centre.', 'de': 'Die Rochade bringt den König in eine sichere Ecke und den Turm Richtung Zentrum.', 'ru': 'Рокировка прячет короля в безопасный угол и выводит ладью ближе к центру.', 'it': 'L\'arrocco mette il re al sicuro in un angolo e avvicina la torre al centro.', 'tr': 'Rok, şahı güvenli bir köşeye saklar ve kaleyi merkeze yaklaştırır.', 'vi': 'Nhập thành đưa vua vào góc an toàn và đưa xe về phía trung tâm.'},
 'D_OOO': {'ko': '퀸사이드 캐슬링이에요. 킹을 숨기면서 룩을 바로 d줄에 세워요.', 'en': 'Queenside castling. The king goes to safety and the rook lands straight on the d-file.', 'ja': 'クイーンサイドキャスリングです。キングを隠しつつ、ルークをすぐd列に置きます。', 'zh': '这是后翼易位。王躲起来的同时，车直接来到d线。', 'es': 'Enroque largo. El rey se pone a salvo y la torre llega directamente a la columna d.', 'pt': 'Roque grande. O rei fica seguro e a torre chega direto à coluna d.', 'fr': 'Grand roque. Le roi se met à l\'abri et la tour arrive directement sur la colonne d.', 'de': 'Lange Rochade. Der König kommt in Sicherheit und der Turm steht sofort auf der d-Linie.', 'ru': 'Длинная рокировка. Король укрыт, а ладья сразу встаёт на линию d.', 'it': 'Arrocco lungo. Il re va al sicuro e la torre arriva subito sulla colonna d.', 'tr': 'Uzun rok. Şah güvenliğe geçer, kale doğrudan d hattına gelir.', 'vi': 'Nhập thành cánh hậu. Vua được che chắn và xe đến ngay cột d.'},
 'D_EP': {'ko': '앙파상으로 폰을 잡아요.', 'en': 'Captures the pawn en passant.', 'ja': 'アンパッサンでポーンを取ります。', 'zh': '吃过路兵。', 'es': 'Captura el peón al paso.', 'pt': 'Captura o peão en passant.', 'fr': 'Prend le pion en passant.', 'de': 'Schlägt den Bauern en passant.', 'ru': 'Берёт пешку на проходе.', 'it': 'Cattura il pedone en passant.', 'tr': 'Piyonu geçerken alır.', 'vi': 'Bắt tốt qua đường.'},
 'D_RECAP': {'ko': '{p|을} 되잡아 물질을 맞춰요.', 'en': 'Recaptures {pd} to restore the material balance.', 'ja': '{p}を取り返して駒の損得を戻します。', 'zh': '吃回{p}，扳平子力。', 'es': 'Recaptura {pd} para igualar el material.', 'pt': 'Recaptura {pd} para igualar o material.', 'fr': 'Reprend {pd} pour rétablir l\'équilibre matériel.', 'de': 'Schlägt {pd} zurück und stellt das Materialgleichgewicht wieder her.', 'ru': 'Отыгрывает {pd}, восстанавливая материальное равновесие.', 'it': 'Riprende {pd} per ristabilire l\'equilibrio materiale.', 'tr': '{pd} geri alarak malzemeyi eşitler.', 'vi': 'Ăn lại {p} để cân bằng quân.'},
 'D_CAPCALC': {'ko': '{sq}의 {p|을} 잡아요. 상대가 되잡을 수 있으니 그다음까지 계산한 수예요.', 'en': 'Takes {pd} on {sq}. The opponent can recapture, so this move is calculated beyond that.', 'ja': '{sq}の{p}を取ります。相手は取り返せるので、その先まで計算した手です。', 'zh': '吃掉{sq}的{p}。对方可以吃回，所以这步棋已经算到了后面。', 'es': 'Captura {pd} de {sq}. El rival puede recapturar, así que la jugada está calculada más allá.', 'pt': 'Captura {pd} em {sq}. O adversário pode recapturar, então o lance foi calculado além disso.', 'fr': 'Prend {pd} en {sq}. L\'adversaire peut reprendre, ce coup est donc calculé au-delà.', 'de': 'Schlägt {pd} auf {sq}. Der Gegner kann zurückschlagen, der Zug ist also weiter berechnet.', 'ru': 'Берёт {pd} на {sq}. Соперник может отыграть, так что ход рассчитан дальше.', 'it': 'Cattura {pd} in {sq}. L\'avversario può riprendere, quindi la mossa è calcolata oltre.', 'tr': '{sq} karesindeki {pd} alır. Rakip geri alabilir, bu yüzden hamle daha ilerisi hesaplanarak oynanır.', 'vi': 'Ăn {p} ở {sq}. Đối thủ có thể ăn lại, nên nước này đã được tính xa hơn.'},
 'D_TRADE': {'ko': '{p}끼리 바꿔요.', 'en': 'Trades {pl}.', 'ja': '{p}同士を交換します。', 'zh': '兑换{p}。', 'es': 'Cambia {pl}.', 'pt': 'Troca {pl}.', 'fr': 'Échange {pl}.', 'de': 'Tauscht {pl}.', 'ru': 'Размен: {p} на {p}.', 'it': 'Cambia {pl}.', 'tr': '{p} değişimi yapar.', 'vi': 'Đổi {p}.'},
 'D_CAP': {'ko': '{sq}의 {p|을} 잡아요.', 'en': 'Takes {pd} on {sq}.', 'ja': '{sq}の{p}を取ります。', 'zh': '吃掉{sq}的{p}。', 'es': 'Captura {pd} de {sq}.', 'pt': 'Captura {pd} em {sq}.', 'fr': 'Prend {pd} en {sq}.', 'de': 'Schlägt {pd} auf {sq}.', 'ru': 'Берёт {pd} на {sq}.', 'it': 'Cattura {pd} in {sq}.', 'tr': '{sq} karesindeki {pd} alır.', 'vi': 'Ăn {p} ở {sq}.'},
 'D_FIAN': {'ko': '비숍을 긴 대각선에 세워(피앙케토) 중앙을 멀리서 노려요.', 'en': 'Puts the bishop on the long diagonal (a fianchetto) to aim at the centre from afar.', 'ja': 'ビショップを長い対角線に置き（フィアンケット）、遠くから中央を狙います。', 'zh': '把象放到长斜线上（侧翼出象），从远处瞄准中心。', 'es': 'Coloca el alfil en la gran diagonal (fianchetto) para apuntar al centro desde lejos.', 'pt': 'Coloca o bispo na grande diagonal (fianqueto) para mirar o centro de longe.', 'fr': 'Place le fou sur la grande diagonale (fianchetto) pour viser le centre de loin.', 'de': 'Stellt den Läufer auf die lange Diagonale (Fianchetto) und zielt aus der Ferne aufs Zentrum.', 'ru': 'Ставит слона на большую диагональ (фианкетто), чтобы издалека нацелиться на центр.', 'it': 'Mette l\'alfiere sulla grande diagonale (fianchetto) per mirare al centro da lontano.', 'tr': 'Fili uzun çapraza yerleştirir (fiyanketo) ve merkezi uzaktan hedefler.', 'vi': 'Đặt tượng lên đường chéo dài (fianchetto) để nhắm trung tâm từ xa.'},
 'D_DEVC': {'ko': '{p|을} 전개하며 중앙 {cen}에 힘을 보태요.', 'en': 'Develops {pd}, adding control of the centre ({cen}).', 'ja': '{p}を展開しながら、中央の{cen}に力を加えます。', 'zh': '出动{p}，加强对中心（{cen}）的控制。', 'es': 'Desarrolla {pd} y suma control sobre el centro ({cen}).', 'pt': 'Desenvolve {pd} e reforça o controle do centro ({cen}).', 'fr': 'Développe {pd} et renforce le contrôle du centre ({cen}).', 'de': 'Entwickelt {pd} und verstärkt die Kontrolle über das Zentrum ({cen}).', 'ru': 'Развивает {pd}, усиливая контроль над центром ({cen}).', 'it': 'Sviluppa {pd} e rafforza il controllo del centro ({cen}).', 'tr': '{pd} geliştirir ve merkezin ({cen}) kontrolünü artırır.', 'vi': 'Phát triển {p}, tăng kiểm soát trung tâm ({cen}).'},
 'D_DEV': {'ko': '{p|을} 꺼내 전개를 이어 가요.', 'en': 'Brings out {pd} and continues development.', 'ja': '{p}を出して展開を続けます。', 'zh': '出动{p}，继续出子。', 'es': 'Saca {pd} y continúa el desarrollo.', 'pt': 'Tira {pd} e continua o desenvolvimento.', 'fr': 'Sort {pd} et poursuit le développement.', 'de': 'Bringt {pd} heraus und setzt die Entwicklung fort.', 'ru': 'Выводит {pd} и продолжает развитие.', 'it': 'Porta fuori {pd} e continua lo sviluppo.', 'tr': '{pd} oyuna sokar ve gelişimi sürdürür.', 'vi': 'Đưa {p} ra và tiếp tục phát triển.'},
 'D_PCHASE': {'ko': '폰으로 {at|을} 공격해 쫓아내요.', 'en': 'Attacks {at} with a pawn to chase it away.', 'ja': 'ポーンで{at}を攻撃して追い払います。', 'zh': '用兵攻击{at}，把它赶走。', 'es': 'Ataca con un peón {at} para echarlo.', 'pt': 'Ataca com um peão {at} para expulsá-lo.', 'fr': 'Attaque {at} avec un pion pour le chasser.', 'de': 'Greift {at} mit einem Bauern an und vertreibt ihn.', 'ru': 'Пешкой нападает на {at}, прогоняя его.', 'it': 'Attacca con un pedone {at} per scacciarlo.', 'tr': 'Bir piyonla {at} saldırıp onu kovar.', 'vi': 'Dùng tốt tấn công {at} để đuổi đi.'},
 'D_PXC': {'ko': '{at|을} 공격해 중앙 폰을 바꾸자고 해요.', 'en': 'Attacks {at}, offering to exchange central pawns.', 'ja': '{at}を攻撃して、中央のポーン交換を迫ります。', 'zh': '攻击{at}，要求兑换中心兵。', 'es': 'Ataca {at} y propone cambiar peones centrales.', 'pt': 'Ataca {at} e propõe trocar peões centrais.', 'fr': 'Attaque {at} et propose d\'échanger les pions centraux.', 'de': 'Greift {at} an und bietet den Tausch der Zentrumsbauern an.', 'ru': 'Нападает на {at}, предлагая размен центральных пешек.', 'it': 'Attacca {at} e propone di cambiare i pedoni centrali.', 'tr': '{at} saldırarak merkez piyonlarının değişimini önerir.', 'vi': 'Tấn công {at}, mời đổi tốt trung tâm.'},
 'D_PX': {'ko': '{at|을} 공격해요.', 'en': 'Attacks {at}.', 'ja': '{at}を攻撃します。', 'zh': '攻击{at}。', 'es': 'Ataca {at}.', 'pt': 'Ataca {at}.', 'fr': 'Attaque {at}.', 'de': 'Greift {at} an.', 'ru': 'Нападает на {at}.', 'it': 'Attacca {at}.', 'tr': '{at} saldırır.', 'vi': 'Tấn công {at}.'},
 'D_GAMBIT': {'ko': '폰을 내주는 갬빗이에요. 대신 빠른 전개와 열린 줄을 노려요.', 'en': 'A gambit that gives up a pawn in return for quick development and open lines.', 'ja': 'ポーンを差し出すギャンビットです。代わりに素早い展開と開いた列を狙います。', 'zh': '这是弃兵开局。换来的是快速出子和开放的线路。', 'es': 'Un gambito que entrega un peón a cambio de desarrollo rápido y líneas abiertas.', 'pt': 'Um gambito que entrega um peão em troca de desenvolvimento rápido e linhas abertas.', 'fr': 'Un gambit qui sacrifie un pion contre un développement rapide et des lignes ouvertes.', 'de': 'Ein Gambit: ein Bauer wird für schnelle Entwicklung und offene Linien gegeben.', 'ru': 'Гамбит: пешка отдаётся за быстрое развитие и открытые линии.', 'it': 'Un gambetto che cede un pedone in cambio di sviluppo rapido e linee aperte.', 'tr': 'Hızlı gelişim ve açık hatlar karşılığında piyon veren bir gambit.', 'vi': 'Một gambit thí tốt để đổi lấy phát triển nhanh và các đường mở.'},
 'D_SUPOB': {'ko': '{sq|으로} {sup} 폰을 받치고 {ob} 비숍이 나올 길을 열어요.', 'en': '{sq} supports the pawn on {sup} and opens a path for the bishop on {ob}.', 'ja': '{sq}で{sup}のポーンを支え、{ob}のビショップの出る道を開きます。', 'zh': '{sq}支撑{sup}的兵，并为{ob}的象打开出路。', 'es': '{sq} apoya el peón de {sup} y abre paso al alfil de {ob}.', 'pt': '{sq} apoia o peão em {sup} e abre caminho para o bispo em {ob}.', 'fr': '{sq} soutient le pion {sup} et ouvre la voie au fou {ob}.', 'de': '{sq} stützt den Bauern auf {sup} und öffnet dem Läufer auf {ob} den Weg.', 'ru': '{sq} поддерживает пешку {sup} и открывает дорогу слону {ob}.', 'it': '{sq} sostiene il pedone in {sup} e apre la strada all\'alfiere in {ob}.', 'tr': '{sq}, {sup} piyonunu destekler ve {ob} filine yol açar.', 'vi': '{sq} hỗ trợ tốt {sup} và mở đường cho tượng {ob}.'},
 'D_SOLOB': {'ko': '{sq|으로} 중앙을 단단히 하고 {ob} 비숍이 나올 길을 열어요.', 'en': '{sq} firms up the centre and opens a path for the bishop on {ob}.', 'ja': '{sq}で中央を固め、{ob}のビショップの出る道を開きます。', 'zh': '{sq}巩固中心，并为{ob}的象打开出路。', 'es': '{sq} refuerza el centro y abre paso al alfil de {ob}.', 'pt': '{sq} reforça o centro e abre caminho para o bispo em {ob}.', 'fr': '{sq} consolide le centre et ouvre la voie au fou {ob}.', 'de': '{sq} festigt das Zentrum und öffnet dem Läufer auf {ob} den Weg.', 'ru': '{sq} укрепляет центр и открывает дорогу слону {ob}.', 'it': '{sq} rinforza il centro e apre la strada all\'alfiere in {ob}.', 'tr': '{sq} merkezi sağlamlaştırır ve {ob} filine yol açar.', 'vi': '{sq} củng cố trung tâm và mở đường cho tượng {ob}.'},
 'D_SUP': {'ko': '{sq|으로} {sup} 폰을 받쳐요.', 'en': '{sq} supports the pawn on {sup}.', 'ja': '{sq}で{sup}のポーンを支えます。', 'zh': '{sq}支撑{sup}的兵。', 'es': '{sq} apoya el peón de {sup}.', 'pt': '{sq} apoia o peão em {sup}.', 'fr': '{sq} soutient le pion {sup}.', 'de': '{sq} stützt den Bauern auf {sup}.', 'ru': '{sq} поддерживает пешку {sup}.', 'it': '{sq} sostiene il pedone in {sup}.', 'tr': '{sq}, {sup} piyonunu destekler.', 'vi': '{sq} hỗ trợ tốt {sup}.'},
 'D_SOL': {'ko': '{sq|으로} 중앙을 단단히 해요.', 'en': '{sq} firms up the centre.', 'ja': '{sq}で中央を固めます。', 'zh': '{sq}巩固中心。', 'es': '{sq} refuerza el centro.', 'pt': '{sq} reforça o centro.', 'fr': '{sq} consolide le centre.', 'de': '{sq} festigt das Zentrum.', 'ru': '{sq} укрепляет центр.', 'it': '{sq} rinforza il centro.', 'tr': '{sq} merkezi sağlamlaştırır.', 'vi': '{sq} củng cố trung tâm.'},
 'D_OCC': {'ko': '{sq|으로} 중앙을 차지하고 비숍·퀸이 나올 길을 열어요.', 'en': '{sq} takes the centre and opens lines for the bishop and queen.', 'ja': '{sq}で中央を占め、ビショップ・クイーンの出る道を開きます。', 'zh': '{sq}占据中心，并为象和后打开出路。', 'es': '{sq} ocupa el centro y abre líneas al alfil y a la dama.', 'pt': '{sq} ocupa o centro e abre linhas para o bispo e a dama.', 'fr': '{sq} occupe le centre et ouvre des lignes au fou et à la dame.', 'de': '{sq} besetzt das Zentrum und öffnet Läufer und Dame die Linien.', 'ru': '{sq} занимает центр и открывает линии слону и ферзю.', 'it': '{sq} occupa il centro e apre linee per alfiere e donna.', 'tr': '{sq} merkezi tutar, fil ve vezire yol açar.', 'vi': '{sq} chiếm trung tâm và mở đường cho tượng và hậu.'},
 'D_BACK': {'ko': '{sq|으로} 중앙을 받쳐요.', 'en': '{sq} supports the centre.', 'ja': '{sq}で中央を支えます。', 'zh': '{sq}支撑中心。', 'es': '{sq} apoya el centro.', 'pt': '{sq} apoia o centro.', 'fr': '{sq} soutient le centre.', 'de': '{sq} stützt das Zentrum.', 'ru': '{sq} поддерживает центр.', 'it': '{sq} sostiene il centro.', 'tr': '{sq} merkezi destekler.', 'vi': '{sq} hỗ trợ trung tâm.'},
 'D_FPREP': {'ko': '비숍을 긴 대각선에 세울 준비(피앙케토)예요.', 'en': 'Prepares to put the bishop on the long diagonal (a fianchetto).', 'ja': 'ビショップを長い対角線に置く準備（フィアンケット）です。', 'zh': '准备把象放到长斜线上（侧翼出象）。', 'es': 'Prepara el fianchetto del alfil en la gran diagonal.', 'pt': 'Prepara o fianqueto do bispo na grande diagonal.', 'fr': 'Prépare le fianchetto du fou sur la grande diagonale.', 'de': 'Bereitet das Fianchetto des Läufers auf der langen Diagonale vor.', 'ru': 'Готовит фианкетто слона на большой диагонали.', 'it': 'Prepara il fianchetto dell\'alfiere sulla grande diagonale.', 'tr': 'Fili uzun çapraza yerleştirmeye (fiyanketo) hazırlanır.', 'vi': 'Chuẩn bị đưa tượng lên đường chéo dài (fianchetto).'},
 'D_PREV': {'ko': '상대 기물이 {sq}에 들어오지 못하게 막는 예방 수예요.', 'en': 'A prophylactic move that keeps enemy pieces off {sq}.', 'ja': '相手の駒が{sq}に入れないようにする予防の手です。', 'zh': '这是预防性的一步，不让对方棋子进入{sq}。', 'es': 'Una jugada profiláctica que impide a las piezas rivales llegar a {sq}.', 'pt': 'Um lance profilático que impede peças adversárias de entrar em {sq}.', 'fr': 'Un coup prophylactique qui empêche les pièces adverses de venir en {sq}.', 'de': 'Ein vorbeugender Zug, der gegnerische Figuren von {sq} fernhält.', 'ru': 'Профилактический ход: фигуры соперника не смогут встать на {sq}.', 'it': 'Una mossa profilattica che tiene i pezzi avversari lontani da {sq}.', 'tr': 'Rakip taşların {sq} karesine girmesini önleyen bir önlem hamlesi.', 'vi': 'Nước phòng ngừa, không cho quân đối phương vào {sq}.'},
 'D_PREPADV': {'ko': '{sq|으로} {c} 전진을 받칠 준비를 해요.', 'en': '{sq} prepares to support an advance to {c}.', 'ja': '{sq}で{c}への前進を支える準備をします。', 'zh': '{sq}准备支持向{c}推进。', 'es': '{sq} prepara el avance a {c}.', 'pt': '{sq} prepara o avanço para {c}.', 'fr': '{sq} prépare l\'avance en {c}.', 'de': '{sq} bereitet den Vorstoß nach {c} vor.', 'ru': '{sq} готовит продвижение на {c}.', 'it': '{sq} prepara l\'avanzata in {c}.', 'tr': '{sq}, {c} ilerleyişini desteklemeye hazırlanır.', 'vi': '{sq} chuẩn bị hỗ trợ việc tiến lên {c}.'},
 'D_SIDE': {'ko': '{sq|으로} 중앙 {c} 칸을 옆에서 노려요.', 'en': '{sq} eyes the central square {c} from the side.', 'ja': '{sq}で中央の{c}を横から狙います。', 'zh': '{sq}从侧面瞄准中心格{c}。', 'es': '{sq} apunta de lado a la casilla central {c}.', 'pt': '{sq} mira de lado a casa central {c}.', 'fr': '{sq} vise de côté la case centrale {c}.', 'de': '{sq} nimmt das Zentrumsfeld {c} von der Seite ins Visier.', 'ru': '{sq} сбоку контролирует центральное поле {c}.', 'it': '{sq} mira di lato alla casa centrale {c}.', 'tr': '{sq} merkezdeki {c} karesini yandan hedefler.', 'vi': '{sq} nhắm ô trung tâm {c} từ bên cạnh.'},
 'D_SPACE': {'ko': '{sq|으로} 공간을 넓혀요.', 'en': '{sq} gains space.', 'ja': '{sq}で空間を広げます。', 'zh': '{sq}扩大空间。', 'es': '{sq} gana espacio.', 'pt': '{sq} ganha espaço.', 'fr': '{sq} gagne de l\'espace.', 'de': '{sq} gewinnt Raum.', 'ru': '{sq} захватывает пространство.', 'it': '{sq} guadagna spazio.', 'tr': '{sq} alan kazanır.', 'vi': '{sq} giành thêm không gian.'},
 'D_PUSH': {'ko': '폰을 앞으로 밀어 공간을 넓혀요.', 'en': 'Pushes the pawn forward to gain space.', 'ja': 'ポーンを前に進めて空間を広げます。', 'zh': '把兵往前推，扩大空间。', 'es': 'Avanza el peón para ganar espacio.', 'pt': 'Avança o peão para ganhar espaço.', 'fr': 'Pousse le pion pour gagner de l\'espace.', 'de': 'Schiebt den Bauern vor und gewinnt Raum.', 'ru': 'Продвигает пешку, захватывая пространство.', 'it': 'Spinge il pedone per guadagnare spazio.', 'tr': 'Piyonu ilerleterek alan kazanır.', 'vi': 'Đẩy tốt lên để giành không gian.'},
 'D_BLOCKP': {'ko': '상대 폰과 맞서 그 전진을 막아요.', 'en': 'Faces the enemy pawn and stops its advance.', 'ja': '相手のポーンと向き合い、その前進を止めます。', 'zh': '与对方的兵顶住，阻止它前进。', 'es': 'Se enfrenta al peón rival y frena su avance.', 'pt': 'Enfrenta o peão adversário e trava seu avanço.', 'fr': 'Fait face au pion adverse et bloque son avance.', 'de': 'Stellt sich dem gegnerischen Bauern entgegen und stoppt ihn.', 'ru': 'Упирается в пешку соперника и останавливает её.', 'it': 'Fronteggia il pedone avversario e ne ferma l\'avanzata.', 'tr': 'Rakip piyonla karşı karşıya gelip ilerleyişini durdurur.', 'vi': 'Đối mặt với tốt đối phương và chặn nó tiến lên.'},
 'D_STORM': {'ko': '상대 킹 쪽으로 폰을 밀어 공격을 시작해요.', 'en': 'Pushes a pawn towards the enemy king to start an attack.', 'ja': '相手キングの方へポーンを進めて攻撃を始めます。', 'zh': '向对方王的一侧推兵，开始进攻。', 'es': 'Avanza un peón hacia el rey rival para iniciar el ataque.', 'pt': 'Avança um peão em direção ao rei adversário para começar o ataque.', 'fr': 'Pousse un pion vers le roi adverse pour lancer l\'attaque.', 'de': 'Schiebt einen Bauern Richtung gegnerischer König und beginnt den Angriff.', 'ru': 'Двигает пешку в сторону короля соперника, начиная атаку.', 'it': 'Spinge un pedone verso il re avversario per iniziare l\'attacco.', 'tr': 'Rakip şaha doğru piyon sürerek saldırıyı başlatır.', 'vi': 'Đẩy tốt về phía vua đối phương để bắt đầu tấn công.'},
 'D_TIDY': {'ko': '폰 구조를 정리해요.', 'en': 'Tidies up the pawn structure.', 'ja': 'ポーンの形を整えます。', 'zh': '整理兵形。', 'es': 'Ordena la estructura de peones.', 'pt': 'Arruma a estrutura de peões.', 'fr': 'Arrange la structure de pions.', 'de': 'Ordnet die Bauernstruktur.', 'ru': 'Приводит в порядок пешечную структуру.', 'it': 'Sistema la struttura pedonale.', 'tr': 'Piyon yapısını düzenler.', 'vi': 'Chỉnh lại cấu trúc tốt.'},
 'D_ROPEN': {'ko': '룩을 열린 {f}줄로 옮겨요.', 'en': 'Moves the rook to the open {f}-file.', 'ja': 'ルークを開いた{f}列に移します。', 'zh': '把车调到开放的{f}线。', 'es': 'Lleva la torre a la columna {f} abierta.', 'pt': 'Leva a torre para a coluna {f} aberta.', 'fr': 'Place la tour sur la colonne {f} ouverte.', 'de': 'Stellt den Turm auf die offene {f}-Linie.', 'ru': 'Ставит ладью на открытую линию {f}.', 'it': 'Porta la torre sulla colonna {f} aperta.', 'tr': 'Kaleyi açık {f} hattına getirir.', 'vi': 'Đưa xe sang cột {f} mở.'},
 'D_RHALF': {'ko': '룩을 반쯤 열린 {f}줄로 옮겨요.', 'en': 'Moves the rook to the half-open {f}-file.', 'ja': 'ルークを半開きの{f}列に移します。', 'zh': '把车调到半开放的{f}线。', 'es': 'Lleva la torre a la columna {f} semiabierta.', 'pt': 'Leva a torre para a coluna {f} semiaberta.', 'fr': 'Place la tour sur la colonne {f} semi-ouverte.', 'de': 'Stellt den Turm auf die halboffene {f}-Linie.', 'ru': 'Ставит ладью на полуоткрытую линию {f}.', 'it': 'Porta la torre sulla colonna {f} semiaperta.', 'tr': 'Kaleyi yarı açık {f} hattına getirir.', 'vi': 'Đưa xe sang cột {f} nửa mở.'},
 'D_RFILE': {'ko': '룩을 {f}줄로 옮겨요.', 'en': 'Moves the rook to the {f}-file.', 'ja': 'ルークを{f}列に移します。', 'zh': '把车调到{f}线。', 'es': 'Lleva la torre a la columna {f}.', 'pt': 'Leva a torre para a coluna {f}.', 'fr': 'Place la tour sur la colonne {f}.', 'de': 'Stellt den Turm auf die {f}-Linie.', 'ru': 'Ставит ладью на линию {f}.', 'it': 'Porta la torre sulla colonna {f}.', 'tr': 'Kaleyi {f} hattına getirir.', 'vi': 'Đưa xe sang cột {f}.'},
 'D_QOUT': {'ko': '퀸을 꺼내요.', 'en': 'Brings the queen out.', 'ja': 'クイーンを出します。', 'zh': '出后。', 'es': 'Saca la dama.', 'pt': 'Tira a dama.', 'fr': 'Sort la dame.', 'de': 'Bringt die Dame ins Spiel.', 'ru': 'Выводит ферзя.', 'it': 'Porta fuori la donna.', 'tr': 'Veziri oyuna sokar.', 'vi': 'Đưa hậu ra.'},
 'D_QMOVE': {'ko': '퀸의 자리를 옮겨요.', 'en': 'Repositions the queen.', 'ja': 'クイーンの位置を変えます。', 'zh': '调整后的位置。', 'es': 'Recoloca la dama.', 'pt': 'Reposiciona a dama.', 'fr': 'Replace la dame.', 'de': 'Stellt die Dame um.', 'ru': 'Перестраивает ферзя.', 'it': 'Riposiziona la donna.', 'tr': 'Vezirin yerini değiştirir.', 'vi': 'Đổi vị trí hậu.'},
 'D_FLEE': {'ko': '공격받던 {p|이} 자리를 옮겨요.', 'en': 'The attacked {p} moves away.', 'ja': '攻撃されていた{p}が移動します。', 'zh': '受到攻击的{p}转移位置。', 'es': 'La pieza atacada ({p}) se retira.', 'pt': 'A peça atacada ({p}) se retira.', 'fr': 'La pièce attaquée ({p}) se met à l\'abri.', 'de': 'Die angegriffene Figur ({p}) weicht aus.', 'ru': 'Атакованная фигура ({p}) уходит.', 'it': 'Il pezzo attaccato ({p}) si sposta.', 'tr': 'Saldırı altındaki {p} kaçar.', 'vi': '{p} đang bị tấn công tránh đi.'},
 'D_BETTER': {'ko': '{p|을} 더 좋은 칸으로 옮겨요.', 'en': 'Moves {pd} to a better square.', 'ja': '{p}をより良いマスに移します。', 'zh': '把{p}调到更好的格子。', 'es': 'Lleva {pd} a una casilla mejor.', 'pt': 'Leva {pd} para uma casa melhor.', 'fr': 'Place {pd} sur une meilleure case.', 'de': 'Bringt {pd} auf ein besseres Feld.', 'ru': 'Переводит {pd} на лучшее поле.', 'it': 'Porta {pd} su una casa migliore.', 'tr': '{pd} daha iyi bir kareye taşır.', 'vi': 'Đưa {p} đến ô tốt hơn.'},
 'D_KSAFE': {'ko': '킹을 안전한 칸으로 옮겨요.', 'en': 'Moves the king to a safer square.', 'ja': 'キングを安全なマスに移します。', 'zh': '把王移到安全的格子。', 'es': 'Lleva al rey a una casilla más segura.', 'pt': 'Leva o rei para uma casa mais segura.', 'fr': 'Met le roi sur une case plus sûre.', 'de': 'Bringt den König auf ein sichereres Feld.', 'ru': 'Уводит короля на более безопасное поле.', 'it': 'Porta il re su una casa più sicura.', 'tr': 'Şahı daha güvenli bir kareye götürür.', 'vi': 'Đưa vua đến ô an toàn hơn.'},
 'D_CHECK': {'ko': '체크예요.', 'en': 'It is check.', 'ja': 'チェックです。', 'zh': '将军。', 'es': 'Es jaque.', 'pt': 'É xeque.', 'fr': 'C\'est échec.', 'de': 'Das ist Schach.', 'ru': 'Это шах.', 'it': 'È scacco.', 'tr': 'Şah!', 'vi': 'Chiếu.'},
 'D_PIN': {'ko': '{at|을} {k} 쪽으로 핀해요.', 'en': 'Pins {at} to the {k}.', 'ja': '{at}を{k}に向けてピンします。', 'zh': '把{at}牵制在{k}前面。', 'es': 'Clava {at} contra {kd}.', 'pt': 'Crava {at} contra {kd}.', 'fr': 'Cloue {at} sur {kd}.', 'de': 'Fesselt {at} an {kd}.', 'ru': 'Связывает {at} (за ним — {k}).', 'it': 'Inchioda {at} contro {kd}.', 'tr': '{at} {k} önünde açmaza sokar.', 'vi': 'Ghim {at} vào {k}.'},
 'D_AIM': {'ko': '{tg|을} 노려요.', 'en': 'Eyes {tg}.', 'ja': '{tg}を狙います。', 'zh': '瞄准{tg}。', 'es': 'Apunta a {tg}.', 'pt': 'Mira {tg}.', 'fr': 'Vise {tg}.', 'de': 'Nimmt {tg} ins Visier.', 'ru': 'Нацеливается на {tg}.', 'it': 'Punta {tg}.', 'tr': '{tg} hedef alır.', 'vi': 'Nhắm vào {tg}.'},
 'D_WEAK': {'ko': '약한 {sq} 칸도 겨눠요.', 'en': 'It also targets the weak {sq} square.', 'ja': '弱い{sq}のマスも狙います。', 'zh': '同时瞄准薄弱的{sq}格。', 'es': 'También apunta a la débil casilla {sq}.', 'pt': 'Também mira a casa fraca {sq}.', 'fr': 'Vise aussi la case faible {sq}.', 'de': 'Zielt auch auf das schwache Feld {sq}.', 'ru': 'Также бьёт по слабому полю {sq}.', 'it': 'Mira anche alla casa debole {sq}.', 'tr': 'Zayıf {sq} karesini de hedefler.', 'vi': 'Còn nhắm vào ô yếu {sq}.'},
 'D_BLOCKCHK': {'ko': '체크를 막아요.', 'en': 'It blocks the check.', 'ja': 'チェックを防ぎます。', 'zh': '挡住将军。', 'es': 'Tapa el jaque.', 'pt': 'Bloqueia o xeque.', 'fr': 'Pare l\'échec.', 'de': 'Deckt das Schach ab.', 'ru': 'Закрывается от шаха.', 'it': 'Para lo scacco.', 'tr': 'Şahı engeller.', 'vi': 'Chặn nước chiếu.'},
 'D_PRESS': {'ko': '{tg|을} 압박해요.', 'en': 'Puts pressure on {tg}.', 'ja': '{tg}に圧力をかけます。', 'zh': '向{tg}施压。', 'es': 'Presiona {tg}.', 'pt': 'Pressiona {tg}.', 'fr': 'Met la pression sur {tg}.', 'de': 'Setzt {tg} unter Druck.', 'ru': 'Давит на {tg}.', 'it': 'Mette pressione su {tg}.', 'tr': '{tg} baskı altına alır.', 'vi': 'Gây sức ép lên {tg}.'},
 'D_DEFAULT': {'ko': '자리를 다지는 수예요.', 'en': 'A consolidating move.', 'ja': '陣形を固める手です。', 'zh': '这是巩固阵地的一步。', 'es': 'Una jugada de consolidación.', 'pt': 'Um lance de consolidação.', 'fr': 'Un coup de consolidation.', 'de': 'Ein festigender Zug.', 'ru': 'Укрепляющий ход.', 'it': 'Una mossa di consolidamento.', 'tr': 'Pekiştirici bir hamle.', 'vi': 'Một nước củng cố thế trận.'},
 'AND': {'ko': '·', 'en': ' and ', 'ja': '・', 'zh': '和', 'es': ' y ', 'pt': ' e ', 'fr': ' et ', 'de': ' und ', 'ru': ' и ', 'it': ' e ', 'tr': ' ve ', 'vi': ' và '},
})

# 복수형 (같은 기물끼리 바꾸기)
PL = {'en': {'n': 'knights', 'b': 'bishops', 'r': 'rooks', 'q': 'queens'}, 'es': {'n': 'caballos', 'b': 'alfiles', 'r': 'torres', 'q': 'damas'},
      'pt': {'n': 'cavalos', 'b': 'bispos', 'r': 'torres', 'q': 'damas'}, 'fr': {'n': 'les cavaliers', 'b': 'les fous', 'r': 'les tours', 'q': 'les dames'},
      'de': {'n': 'die Springer', 'b': 'die Läufer', 'r': 'die Türme', 'q': 'die Damen'}, 'it': {'n': 'i cavalli', 'b': 'gli alfieri', 'r': 'le torri', 'q': 'le donne'}}


def plural(t):
    k = ' pnbrqk'[t]
    from ml import PIECES
    return M({l: (PL[l][k] if l in PL and k in PL[l] else PIECES[l][k]) for l in LANGS})


def pp(t):
    return dict(p=piece(t), pd=pdef(t))


def at(b, sq):
    p = b.piece_at(sq)
    return T('AT', sq=N(sq), **pp(p.piece_type))


def jlist(items, ko_sep):
    """한국어는 ko_sep 로, 다른 언어는 'A, B and C' 로"""
    a = T('AND')
    res = {}
    for l in LANGS:
        xs = [x[l] if isinstance(x, M) else str(x) for x in items]
        if l == 'ko': res[l] = ko_sep.join(xs)
        elif len(xs) <= 2: res[l] = a[l].join(xs)
        else: res[l] = (', ' if l not in CJK else '、').join(xs[:-1]) + a[l] + xs[-1]
    return M(res)


def sentences(parts):
    res = {}
    for l in LANGS:
        xs = [p[l] for p in parts]
        res[l] = ''.join(xs) if l in CJK else ' '.join(xs)
    return M(res)


def describe_m(board, move, prev=None, prev_cap=False):
    b = board; me = b.turn
    p = b.piece_at(move.from_square)
    b2 = b.copy(); b2.push(move)
    t = p.piece_type
    out = []
    if b.is_castling(move):
        return T('D_OO') if chess.square_file(move.to_square) == 6 else T('D_OOO')
    cap = b.piece_at(move.to_square)
    if b.is_en_passant(move):
        out.append(T('D_EP'))
    elif cap:
        if prev is not None and prev.to_square == move.to_square and prev_cap:
            out.append(T('D_RECAP', **pp(cap.piece_type)))
        elif VAL[cap.piece_type] < VAL[t] and b2.attackers(not me, move.to_square):
            out.append(T('D_CAPCALC', sq=N(move.to_square), **pp(cap.piece_type)))
        elif cap.piece_type == t and t != chess.PAWN:
            out.append(T('D_TRADE', p=piece(t), pl=plural(t)))
        else:
            out.append(T('D_CAP', sq=N(move.to_square), **pp(cap.piece_type)))
    start_rank = 0 if me == chess.WHITE else 7
    if t in (chess.KNIGHT, chess.BISHOP) and chess.square_rank(move.from_square) == start_rank and not cap:
        cen = [N(s) for s in CENTER if s in b2.attacks(move.to_square)]
        if t == chess.BISHOP and N(move.to_square) in ('g2', 'b2', 'g7', 'b7'):
            out.append(T('D_FIAN'))
        elif cen:
            out.append(T('D_DEVC', cen=jlist(cen, '·'), **pp(t)))
        else:
            out.append(T('D_DEV', **pp(t)))
    if t == chess.PAWN and not cap and not b.is_en_passant(move):
        f = chess.square_file(move.to_square); dist = abs(chess.square_rank(move.to_square) - chess.square_rank(move.from_square))
        name = N(move.to_square)
        hit = [s for s in b2.attacks(move.to_square) if b2.piece_at(s) and b2.piece_at(s).color != me]
        if hit and any(b2.piece_at(s).piece_type != chess.PAWN for s in hit):
            s = next(s for s in hit if b2.piece_at(s).piece_type != chess.PAWN)
            out.append(T('D_PCHASE', at=at(b2, s)))
        elif hit:
            out.append(T('D_PXC', at=at(b2, hit[0])) if f in (2, 3, 4, 5) else T('D_PX', at=at(b2, hit[0])))
        elif b2.attackers(not me, move.to_square) and not b2.attackers(me, move.to_square):
            out.append(T('D_GAMBIT'))
        elif f in (3, 4) and dist == 1 and chess.square_rank(move.to_square) in (2, 5):
            opened = [sq for sq in chess.SquareSet(b.pieces(chess.BISHOP, me)) if len(b2.attacks(sq)) > len(b.attacks(sq))]
            sup = [N(x) for x in CENTER if x in b2.attacks(move.to_square) and b2.piece_at(x) and b2.piece_at(x).color == me]
            if sup and opened: out.append(T('D_SUPOB', sq=name, sup=sup[0], ob=N(opened[0])))
            elif opened: out.append(T('D_SOLOB', sq=name, ob=N(opened[0])))
            elif sup: out.append(T('D_SUP', sq=name, sup=sup[0]))
            else: out.append(T('D_SOL', sq=name))
        elif f in (3, 4) and (dist == 2 or chess.square_rank(move.to_square) in (3, 4)):
            out.append(T('D_OCC', sq=name) if name[1] in '45' else T('D_BACK', sq=name))
        elif name in ('g3', 'b3', 'g6', 'b6'):
            out.append(T('D_FPREP'))
        elif name in ('a6', 'h6', 'a3', 'h3'):
            out.append(T('D_PREV', sq={'a6': 'b5', 'h6': 'g5', 'a3': 'b4', 'h3': 'g4'}[name]))
        elif f in (2, 5):
            cen = [N(x) for x in CENTER if x in b2.attacks(move.to_square)]
            back = chess.square_rank(move.to_square) in ((2,) if me == chess.WHITE else (5,))
            own = [c for c in cen if b2.piece_at(chess.parse_square(c)) and b2.piece_at(chess.parse_square(c)).color == me]
            if own: out.append(T('D_SUP', sq=name, sup=own[0]))
            elif back and cen: out.append(T('D_PREPADV', sq=name, c=cen[0]))
            elif cen: out.append(T('D_SIDE', sq=name, c=cen[0]))
            else: out.append(T('D_SPACE', sq=name))
        elif chess.square_rank(move.to_square) in ((4, 5) if me == chess.WHITE else (2, 3)):
            out.append(T('D_PUSH'))
        else:
            ek = b2.king(not me)
            ahead = chess.square(f, chess.square_rank(move.to_square) + (1 if me == chess.WHITE else -1)) if 0 < chess.square_rank(move.to_square) < 7 else None
            if ahead is not None and b2.piece_at(ahead) and b2.piece_at(ahead).piece_type == chess.PAWN and b2.piece_at(ahead).color != me:
                out.append(T('D_BLOCKP'))
            elif ek is not None and abs(chess.square_file(ek) - f) <= 2 and dist >= 1 and f in (0, 1, 6, 7):
                out.append(T('D_STORM'))
            else:
                out.append(T('D_TIDY'))
    if t in (chess.QUEEN, chess.ROOK) and not cap:
        if t == chess.ROOK:
            fl = chess.square_file(move.to_square)
            pawns = [s for s in chess.SquareSet(chess.BB_FILES[fl]) if b2.piece_at(s) and b2.piece_at(s).piece_type == chess.PAWN]
            mine = [s for s in pawns if b2.piece_at(s).color == me]
            out.append(T('D_ROPEN' if not pawns else ('D_RHALF' if not mine else 'D_RFILE'), f='abcdefgh'[fl]))
        else:
            out.append(T('D_QOUT') if chess.square_rank(move.from_square) == start_rank else T('D_QMOVE'))
    if t in (chess.KNIGHT, chess.BISHOP) and chess.square_rank(move.from_square) != start_rank and not cap:
        out.append(T('D_FLEE', **pp(t)) if b.attackers(not me, move.from_square) else T('D_BETTER', **pp(t)))
    if t == chess.KING and not cap:
        out.append(T('D_KSAFE'))
    extra = []
    if b2.is_check():
        extra.append(T('D_CHECK'))
    pinned = False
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
                extra.append(T('D_PIN', at=at(b2, s), k=piece(beyond.piece_type), kd=pdef(beyond.piece_type))); pinned = True; break
    aimed = False
    if not pinned and not cap:
        tg = []
        for s in chess.SquareSet(b2.attacks(move.to_square)):
            q = b2.piece_at(s)
            if q and q.color != me and q.piece_type not in (chess.KING, chess.PAWN) and (VAL[q.piece_type] > VAL[t] or not b2.attackers(not me, s)):
                tg.append(at(b2, s))
        if tg and not any('공격' in o['ko'] for o in out):
            extra.append(T('D_AIM', tg=jlist(tg[:2], '·'))); aimed = True
        weak = {chess.WHITE: chess.F7, chess.BLACK: chess.F2}[me]
        if weak in b2.attacks(move.to_square) and t in (chess.BISHOP, chess.QUEEN, chess.KNIGHT):
            extra.append(T('D_WEAK', sq=N(weak)))
    blocking = b.is_check() and t != chess.KING and not cap
    if t == chess.QUEEN and not cap and not aimed:
        tg = [at(b2, x) for x in chess.SquareSet(b2.attacks(move.to_square)) if b2.piece_at(x) and b2.piece_at(x).color != me and b2.piece_at(x).piece_type != chess.KING]
        if tg: extra.append(T('D_PRESS', tg=jlist(tg[:2], '·')))
    parts = out + extra
    if not parts and not blocking: return T('D_DEFAULT')
    if not parts: return T('D_BLOCKCHK')
    res = sentences([T('D_BLOCKCHK')] + parts) if blocking else sentences(parts)
    # 한국어는 원래 방식대로 '체크를 막으며 ...' 로 자연스럽게 잇는다
    ko = ' '.join((['체크를 막으며'] if blocking else []) + [x['ko'] for x in parts]).strip()
    for nm in ('나이트', '비숍', '퀸', '룩'):
        ko = ko.replace(f'체크를 막으며 {nm}를 전개하며', f'{nm}로 체크를 막으며 전개하고').replace(f'체크를 막으며 {nm}을 전개하며', f'{nm}으로 체크를 막으며 전개하고')
    ko = ko.replace('체크를 막으며 비숍을 꺼내 전개를 이어 가요.', '비숍으로 체크를 막으며 전개해요.').replace('체크를 막으며 나이트를 꺼내 전개를 이어 가요.', '나이트로 체크를 막으며 전개해요.')
    res['ko'] = ko or '자리를 다지는 수예요.'
    return res

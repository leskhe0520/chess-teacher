"""오프닝 강좌 생성: js/lessons-openings.js
각 강의 = ① 첫 수순 시연 ② 대표 수순 직접 두기(내 쪽 수만, 상대 수는 자동) ③ 계획과 흔한 실수 ④ 리체스/오프라인 연습.
수순은 표준 이론(사람이 쓴 것)이며 check_lessons.mjs가 합법성과 큰 실수 여부를 엔진으로 검사한다."""
import json, sys, chess
sys.path.insert(0, 'tools')
from describe_ml import describe_m as describe
from ml import M, T, add_templates, finalize, save_overlay
from opening_course_en import OC_EN
import i18n_oc_tpl

# (id, 제목, ECO, 한 줄 설명, 내 색 'w'|'b', 대표 수순, 소개, 계획·주의점, 연습 주제)
O = [
 # ── 백: 1.e4 e5 ──
 ('ob-giuoco', '지우오코 피아노', 'C53', '이탈리안의 고전 본선', 'w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 Qb3',
  '"조용한 게임"이라는 이름과 달리, c3–d4로 중앙을 한꺼번에 차지하는 적극적인 체계예요. 흑이 체크로 비숍을 바꾸면 백은 넓은 중앙을 얻어요.',
  '백은 Qb3로 d5 나이트와 f7을 동시에 압박하고, O-O·Rfe1로 e줄을 써요. 흑은 …Nce7이나 …Na5로 d5를 지키며 고립된 d4 폰을 노려요. 흑이 너무 늦게 캐슬링하면 Bxd5와 Qxf7 같은 전술이 나와요.', 'Italian_Game|opening'),
 ('ob-evans', '에반스 갬빗', 'C51', '폰 하나로 사는 시간', 'w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7 cxd4 d5 exd5 Nxd5 Ba3',
  'b4 폰을 내주고 c3·d4로 빠르게 중앙을 여는 낭만주의 시대의 갬빗이에요. 안데르센의 "늘푸른 게임"도 이 오프닝이었어요.',
  '백은 Ba3로 흑 킹의 캐슬링을 막고, Qb3·Re1로 f7과 e줄을 노려요. 흑은 폰을 돌려주더라도 킹을 빨리 안전하게 하는 게 중요해요. 욕심내서 폰을 더 잡으러 가면 전개가 크게 뒤처져요.', 'Italian_Game|opening'),
 ('ob-twoknights', '투 나이츠: 4.Ng5', 'C59', 'f7을 노리는 가장 직접적인 길', 'w', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5',
  '흑이 3…Nf6로 반격하면 백은 Ng5로 바로 f7을 공격해요. 흑은 폰을 내주는 4…d5 뒤 5…Na5로 비숍을 쫓는 게 정석이에요(5…Nxd5는 프라이드 리버 공격을 당해요).',
  '백은 폰 하나를 더 가졌지만 나이트가 e5·g5를 오가며 시간을 썼어요. 흑은 빠른 전개와 열린 줄로 보상을 얻어요. 백은 d4·Nc3로 안정시키고, 흑은 …Bd6·…O-O·…Qc7로 압박해요.', 'Italian_Game|opening'),
 ('ob-ruyclosed', '루이 로페즈 클로즈드', 'C92', '가장 깊은 기동전', 'w', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4',
  '루이 로페즈의 본선이에요. 백은 c3·h3로 d4를 준비하고, 흑은 …b5·…Na5·…c5로 퀸사이드에서 공간을 얻어요. 100년 넘게 최고 수준에서 연구된 국면이에요.',
  '백의 대표 계획은 Nbd2–f1–g3로 나이트를 킹사이드로 옮기고 d5로 중앙을 잠근 뒤 킹사이드를 공격하는 거예요. 흑은 c줄을 열어 반격해요. h3는 흑 비숍이 g4로 오는 것을 막는 중요한 예방 수예요.', 'Ruy_Lopez|opening'),
 ('ob-ruyexch', '루이 로페즈 익스체인지', 'C69', '일찍 바꾸고 엔드게임을 노린다', 'w', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4 c5 Nb3 Qxd1 Rxd1',
  '백이 비숍을 c6 나이트와 바꿔 흑에게 겹친 c폰을 남겨요. 흑은 비숍 쌍을 얻는 대신, 퀸사이드 폰 다수가 사실상 통과한 폰을 만들 수 없게 돼요.',
  '백의 계획은 퀸을 바꾸고 킹사이드 폰 다수(4 대 3)로 엔드게임에서 통과한 폰을 만드는 거예요. 흑은 비숍 쌍을 살려 판을 열고 활동적으로 둬야 해요. 피셔가 즐겨 쓴 무기예요.', 'Ruy_Lopez|opening'),
 ('ob-scotch', '스카치 게임', 'C45', '3수 만에 중앙을 여는 길', 'w', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4',
  '백이 3.d4로 바로 중앙을 열어요. 카스파로프가 최고 무대에서 되살린 오프닝이에요. 4…Nf6 본선에서는 백이 e5로 흑 나이트를 쫓아요.',
  '백은 c4로 d5 나이트를 쫓고 공간을 얻어요. 흑은 …Ba6로 c4 폰을 압박하고, 겹친 c폰 대신 열린 b줄을 써요. 퀸이 e줄에서 마주 보고 있어 디스커버드 체크 전술에 조심해야 해요.', 'Scotch_Game|opening'),
 ('ob-fourknights', '포 나이츠 스패니시', 'C49', '대칭 속의 작은 우위', 'w', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5',
  '양쪽이 나이트 네 개를 먼저 꺼내는 가장 원칙적인 오프닝이에요. 4.Bb5로 루이 로페즈처럼 c6 나이트를 압박해요.',
  '대칭 국면에서는 먼저 둔 쪽의 한 박자가 커요. 백은 Bg5로 f6 나이트를 핀하고, Nd5로 흑 킹사이드를 압박해요. 흑이 백을 그대로 따라 하면(…Bg4) 핀 전술에 걸리기 쉬워요.', 'Four_Knights_Game|opening'),
 ('ob-kingsgambit', '킹스 갬빗 (키제리츠키)', 'C39', '낭만주의 공격', 'w', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6 d4',
  '백은 f폰을 내주고 f줄과 중앙을 열어 빠르게 공격해요. 흑이 g5로 폰을 지키면, 백은 h4로 흑 폰 사슬을 흔들어요.',
  '이 오프닝은 수순 하나가 승부를 가를 만큼 날카로워요. 백은 d4·Bxf4로 폰을 되찾고 빠른 전개로 흑 킹을 노리고, 흑은 …d5로 중앙을 반격해요. 연습 대국에서 공격 감각을 기르기에 아주 좋아요.', 'Kings_Gambit_Accepted|opening'),
 ('ob-vienna', '비엔나 게임', 'C29', 'Nc3 뒤의 f4', 'w', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3',
  '2.Nc3로 시작해 킹스 갬빗을 더 안전하게 준비하는 오프닝이에요. 흑이 3…d5로 바로 반격하는 게 가장 좋은 대답이에요.',
  '백은 e5 폰으로 공간을 얻고 Bd3·O-O로 킹사이드 공격을 준비해요. 흑은 e4 나이트를 중심으로 …f6나 …c5로 백 중앙을 허물어요. 백이 d4를 늦게 두면 흑 나이트가 너무 강해져요.', 'Vienna_Game|opening'),
 ('ob-danish', '데니시 갬빗', 'C21', '폰 두 개를 주고 비숍 두 개를 연다', 'w', 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2',
  '백은 폰 두 개를 내주고 c4·b2의 두 비숍이 흑 킹사이드를 겨누는 무서운 국면을 만들어요.',
  '흑은 …d5!로 폰 하나를 돌려주며 비숍의 대각선을 막는 게 정석 수비예요. 그대로 폰을 지키려고 하면 Bxf7+·Qb3 같은 공격에 무너지기 쉬워요. 공격하는 쪽에서는 빠른 전개와 f7 공격을 기억하세요.', 'Danish_Gambit|opening'),
 # ── 백: 시실리안·반개방 상대 ──
 ('ob-englishattack', '시실리안 상대 오픈 시실리안', 'B90', '잉글리시 어택으로 공격하기', 'w', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4',
  '나이도르프에 대한 가장 공격적인 대응이에요. 백은 Be3·f3·Qd2·O-O-O로 진을 친 뒤 g4–g5로 킹사이드 폰을 밀어요.',
  '반대로 캐슬링한 국면이라 속도가 전부예요. 백은 g5로 f6 나이트를 쫓고 Nd5로 들어가며, 흑은 …b5–b4로 c3 나이트를 쫓아 백 킹을 노려요. 한 수라도 수비에 쓰면 상대 공격이 먼저 와요.', 'Sicilian_Defense|opening'),
 ('ob-smithmorra', '스미스–모라 갬빗', 'B21', '시실리안에 폰 하나로 맞서기', 'w', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1',
  '시실리안 상대로 폰 하나를 주고 빠른 전개와 열린 c·d줄을 얻는 갬빗이에요. 아마추어 대국에서 특히 강력해요.',
  '백은 Rd1·Bf4·Rac1로 d6 폰과 c줄을 압박하고, Nd5나 e5 돌파 같은 전술을 노려요. 흑은 …a6·…Qc7로 단단히 지키고 캐슬링을 서둘러야 해요. 흑이 흔히 걸리는 함정은 …Nf6 뒤 e5 돌파예요.', 'Sicilian_Defense|opening'),
 ('ob-alapin', '알라핀 (2.c3)', 'B22', '이론을 피하는 튼튼한 중앙', 'w', 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 Bg4 Be2 e6 O-O Nc6 Be3',
  '2.c3로 d4를 준비해 시실리안의 복잡한 이론을 피하는 체계예요. 흑은 2…d5나 2…Nf6로 바로 중앙에 도전해요.',
  '백은 고립된 d4 폰을 가진 국면이 자주 나와요. 활동적인 기물로 킹사이드를 노리고, 흑은 d4를 봉쇄하며 기물을 바꿔요. 퀸이 일찍 나온 흑은 Nc3로 쫓길 때를 대비해야 해요.', 'Sicilian_Defense|opening'),
 ('ob-closedsic', '클로즈드 시실리안', 'B26', '킹사이드 진군의 체계', 'w', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 f4 e6 Nf3 Nge7 O-O O-O',
  '백이 d4를 두지 않고 g3·Bg2·f4로 킹사이드에 진을 치는 체계예요. 스파스키가 즐겨 썼어요.',
  '백은 f5나 g4–g5 같은 킹사이드 폰 진군과 Be3·Qd2·Bh6로 흑 킹을 노리고, 흑은 퀸사이드에서 …Rb8·…b5–b4로 반격해요. 중앙이 닫혀 있어 측면 공격이 서로 빨라요.', 'Sicilian_Defense|opening'),
 ('ob-frenchadv', '프렌치 어드밴스 (백)', 'C02', 'e5로 공간을 잡는다', 'w', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Bd7 b4 cxd4 cxd4 Rc8 Bb2',
  '백이 3.e5로 공간을 얻고 흑 c8 비숍을 가두는 체계예요. 흑은 …c5·…Nc6·…Qb6로 사슬의 밑동 d4를 집중 공격해요.',
  '백은 a3·b4로 퀸사이드 공간을 넓히고 d4를 단단히 지켜요. 흑은 …Nge7–f5로 d4를 한 번 더 노리고, …f6로 사슬 앞머리도 흔들어요. d4가 무너지면 백의 공간 우위도 사라져요.', 'French_Defense|opening'),
 ('ob-frenchtarr', '프렌치 타라시 (백)', 'C09', '고립 폰을 만들어 공략', 'w', 'e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6 Bb5 Bd6 dxc5 Bxc5 O-O Nge7 Nb3 Bd6',
  '3.Nd2로 위나워의 핀을 피하는 체계예요. 흑이 …c5로 반격하면 흑에게 고립된 d5 폰이 생기는 경우가 많아요.',
  '백은 Nb3–d4로 d5 폰 앞을 막고(봉쇄), 기물을 바꿔 엔드게임에서 고립 폰을 노려요. 흑은 활동적인 기물로 킹사이드 공격이나 …d4 돌파를 노려요. 12부의 고립 폰 강의를 함께 보세요.', 'French_Defense|opening'),
 ('ob-ckadv', '카로칸 어드밴스 (백)', 'B12', '공간과 빠른 c4', 'w', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 cxd4 Nxd4 Ne7 c4',
  '백이 e5로 공간을 얻는 카로칸의 현대적 본선이에요. 흑 비숍이 f5로 먼저 나온 덕분에 프렌치보다 흑이 편해요.',
  '백은 c4로 d5를 흔들고, Nc3·Qb3로 b7과 d5를 압박해요. 흑은 …Nbc6·…Ng6로 e5 폰을 노려요. 백이 너무 많은 폰을 밀면 그 폰들이 약점이 돼요.', 'Caro-Kann_Defense|opening'),
 ('ob-panov', '카로칸 파노프 어택', 'B14', '고립 폰 구조로 이끈다', 'w', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3',
  '백이 c4로 카로칸을 퀸스 갬빗 같은 열린 구조로 바꿔요. 백에게 고립된 d4 폰이 생겨요.',
  '고립 폰 쪽인 백은 기물을 활발하게: O-O·Re1·Bc2·Qd3로 h7을 노리고 d4–d5 돌파를 준비해요. 흑은 d5 칸에 나이트를 세우고 기물을 바꿔 엔드게임으로 가면 좋아요.', 'Caro-Kann_Defense|opening'),
 ('ob-vsscandi', '스칸디나비안 상대하기', 'B01', '퀸을 쫓으며 전개', 'w', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Qe2',
  '흑 퀸이 일찍 나오는 스칸디나비안에서는 퀸을 쫓으며 시간을 버는 게 백의 원칙이에요.',
  '백은 Bd2·Qe2·O-O-O로 빠르게 전개하고, Nd5 같은 전술로 a5 퀸을 노려요. 흑은 단단한 c6·e6 구조로 버티며 …Bb4·…Nbd7로 따라잡아요. 백이 서두르면 오히려 d4 폰이 약해져요.', 'Scandinavian_Defense|opening'),
 ('ob-austrian', '피르크 오스트리안 어택', 'B09', '폰 세 개로 중앙을 덮는다', 'w', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6 O-O c5 d5',
  '피르크 디펜스에 대해 e4·d4·f4 세 폰으로 중앙을 장악하는 가장 날카로운 대응이에요.',
  '백은 e5 돌파와 Qe1–h4 킹사이드 공격을 노리고, 흑은 …c5·…b5로 백의 큰 중앙을 옆에서 허물어요. 백 폰이 너무 앞서 나가면 그 뒤의 칸들이 약해지니 기물이 받쳐 줘야 해요.', 'Pirc_Defense|opening'),
 ('ob-vsalekhine', '알레킨 디펜스 상대하기', 'B05', '쫓긴 폰을 잘 지키기', 'w', 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6 Nc3 O-O Be3',
  '흑 나이트가 백 폰을 쫓아 앞으로 끌어내는 알레킨에서, 백은 넓어진 공간을 지키며 차분히 전개하는 게 좋아요.',
  '백의 핵심은 e5·d4·c4 폰을 기물로 받쳐 주는 거예요. 흑은 …d5나 …dxe5로 백 폰 구조를 깨고, …Nc6·…f6로 e5를 노려요. 폰을 더 밀기보다 기물을 먼저 꺼내세요.', 'Alekhine_Defense|opening'),
 # ── 흑: 1.e4 상대 ──
 ('ob-najdorf', '시실리안 나이도르프 (흑)', 'B92', '최강의 반격 오프닝', 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Be3 Be6',
  '피셔와 카스파로프의 무기였던 오프닝이에요. 5…a6은 b5 칸을 막고 …e5나 …b5를 준비하는 다목적 수예요.',
  '흑은 …e5로 d4 칸에서 백 나이트를 쫓아내고, d5 칸을 …Be6으로 지켜요. d5 칸이 약점이 되지 않게 지키는 것이 핵심이에요. 이후 …Nbd7·…Rc8·…b5로 퀸사이드 반격을 시작해요.', 'Sicilian_Defense|opening'),
 ('ob-dragon', '시실리안 드래곤 (흑)', 'B76', '긴 대각선의 용', 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8',
  '흑 폰 모양(d6·e7·f7·g6·h7)이 용의 별자리를 닮았다고 해서 붙은 이름이에요. g7 비숍이 긴 대각선을 따라 백 퀸사이드를 겨눠요.',
  '유고슬라브 어택과의 경주예요. 흑은 c줄에서 …Ne5–c4, …Rxc3 익스체인지 희생으로 백 킹을 노리고, 백은 h4–h5로 h줄을 열어요. g7 비숍을 Bh6로 바꾸게 두면 흑 킹이 위험해져요.', 'Sicilian_Defense|opening'),
 ('ob-accdragon', '가속 드래곤 (흑)', 'B35', '…d6를 아껴 …d5를 노린다', 'b', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3 d6 f3 Bd7 Qd2',
  '…d6를 미루고 …g6를 먼저 두어, 기회가 되면 …d5를 한 번에 두는 드래곤이에요. 백의 c4 마로치 구조에도 대비할 수 있어요.',
  '흑은 …Na5로 b3 비숍을 없애고, …Rc8·…Qa5로 c줄을 압박해요. 백이 반대 캐슬링으로 공격하면 드래곤처럼 경주가 되고, 조용히 두면 흑이 편하게 균형을 잡아요.', 'Sicilian_Defense|opening'),
 ('ob-taimanov', '시실리안 타이마노프 (흑)', 'B48', '유연한 퀸 c7', 'b', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Bd3 Nf6 O-O',
  '흑이 기물 배치를 늦게 정하는 유연한 체계예요. 퀸이 c7에서 e5와 c줄을 함께 봐요.',
  '흑은 …Ne5나 …b5·…Bb7으로 퀸사이드를 넓히고, 상황에 따라 …Bd6나 …Be7을 골라요. 백은 f4·Qe1–g3로 킹사이드를 노려요. 흑 킹이 오래 중앙에 있으면 Nd5 희생 같은 전술을 조심하세요.', 'Sicilian_Defense|opening'),
 ('ob-sveshnikov', '시실리안 스베시니코프 (흑)', 'B33', '약점을 받아들이고 활동성을 산다', 'b', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Bxf6 gxf6 Nd5 f5',
  '흑이 d5 칸과 d6 폰이라는 약점을 일부러 받아들이고, 비숍 쌍과 활동적인 기물을 얻는 현대 오프닝이에요.',
  '흑은 …f5로 백 중앙(e4)을 공격하고, …Bg7·…Be6으로 d5 나이트를 견제해요. 백은 c3–Nc2로 나이트를 재배치하고 a4로 퀸사이드를 흔들어요. 12부의 "뒤처진 폰과 약한 칸" 강의와 함께 보세요.', 'Sicilian_Defense|opening'),
 ('ob-winawer', '프렌치 위나워 (흑)', 'C18', '독이 든 폰 변화', 'b', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7 Qxg7 Rg8 Qxh7 cxd4',
  '흑이 g7·h7 폰을 내주는 대신 중앙을 허물고 백 킹을 노리는, 체스에서 가장 날카로운 변화 중 하나예요.',
  '흑은 열린 g줄과 c줄, …Nbc6·…Bd7·…O-O-O로 반격해요. 백은 h폰을 밀어 통과한 폰을 만들어요. 서로 킹이 위험한 국면이라 정확한 수 읽기가 필요해요. 안전하게 두고 싶다면 7…O-O 같은 다른 길도 있어요.', 'French_Defense|opening'),
 ('ob-frenchclassic', '프렌치 클래시컬 스타이니츠 (흑)', 'C11', '사슬 밑동을 두 번 공격', 'b', 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3 a6 Qd2 b5',
  '백이 e5·f4로 큰 폰 사슬을 만들면, 흑은 …c5와 …Nc6로 사슬 밑동 d4를 집중 공격해요.',
  '흑은 …b5–b4로 퀸사이드를 밀고, 때로 …f6로 사슬 앞머리를 흔들어요. 백은 dxc5로 c5 칸을 열거나 f5 돌파로 킹사이드를 노려요. 흑의 c8 비숍은 …b5 뒤 …Bb7로 살아나요.', 'French_Defense|opening'),
 ('ob-ckclassic', '카로칸 클래시컬 (흑)', 'B19', '가장 단단한 1.e4 수비', 'b', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
  '흑이 f5 비숍을 먼저 꺼내고 단단한 c6·e6 구조로 버티는 오프닝이에요. 카르포프가 즐겨 썼어요.',
  '백이 h4–h5로 비숍을 쫓으면 흑은 비숍을 h7로 물려 바꾸고, …Ngf6·…Be7·…Qc7·…O-O-O로 안전하게 전개해요. 흑은 서두르지 말고 …c5 돌파 시기를 기다려요.', 'Caro-Kann_Defense|opening'),
 ('ob-scandi', '스칸디나비안 (흑)', 'B01', '첫 수부터 중앙 도전', 'b', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6',
  '흑이 첫 수에 e4 폰을 바로 공격해요. 퀸이 일찍 나오지만 a5에서 안전하게 자리 잡아요.',
  '흑은 …c6·…e6·…Bf5의 단단한 구조로 전개하고, …Bb4·…Nbd7·…O-O로 마무리해요. 백의 Nd5 전술(퀸 공격)과 Bd2–Nd5 디스커버드를 늘 조심하세요.', 'Scandinavian_Defense|opening'),
 ('ob-pirc', '피르크 (흑)', 'B08', '하이퍼모던 반격', 'b', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6 a4 Nbd7',
  '흑이 백에게 중앙을 먼저 내주고 g7 비숍과 …e5·…c5로 나중에 반격하는 오프닝이에요.',
  '흑은 …e5로 중앙에 도전하는 게 핵심 계획이에요. 백이 조용히 두면 흑은 …Qc7·…e5로 균형을 잡고, 백이 공격적으로(f4·Qd2·Bh6) 나오면 흑은 …b5로 퀸사이드에서 맞서요.', 'Pirc_Defense|opening'),
 ('ob-petrov', '페트로프 (흑)', 'C42', '대칭의 단단함', 'b', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4',
  '흑이 백 나이트를 따라 e4 폰을 공격하는 단단한 오프닝이에요. 3…d6로 먼저 나이트를 쫓는 순서가 중요해요(4장 함정 참고).',
  '흑은 e4 나이트를 중심으로 활발하게 두며, …Nb4로 d3 비숍을 바꾸려 해요. 백은 c4로 d5를 흔들어요. 대칭이라 무승부가 많지만, 정확히 두면 흑이 거의 지지 않아요.', 'Petrovs_Defense|opening'),
 ('ob-berlin', '베를린 디펜스 (흑)', 'C67', '베를린 장벽', 'b', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8',
  '크람니크가 카스파로프를 상대로 세계 챔피언전에서 쓴 수비예요. 퀸이 일찍 바뀌는 엔드게임으로 가요.',
  '흑은 비숍 쌍과 단단한 구조로 버티고, 킹을 c8이나 e8로 옮겨 룩을 연결해요. 백은 킹사이드 폰 다수(e5·f·g·h)로 통과한 폰을 노려요. 흑은 …h6·…Ke8·…Be6로 차분히 둬요.', 'Ruy_Lopez|opening'),
 ('ob-marshall', '마셜 어택 (흑)', 'C89', '폰을 주고 킹을 친다', 'b', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6 d4 Bd6 Re1 Qh4 g3 Qh3',
  '마셜이 1918년 카파블랑카를 상대로 처음 쓴 갬빗이에요. 흑은 폰 하나를 주고 백 킹사이드를 집중 공격해요.',
  '흑은 …Bg4·…Rae8·…f5로 기물을 몰아 백 킹을 노리고, 백은 Be3·Nd2·Qf1으로 수비하며 폰을 지켜요. 최고 수준에서도 지금까지 쓰이는, 보상이 확실한 갬빗이에요.', 'Ruy_Lopez|opening'),
 ('ob-2knightsb', '투 나이츠 디펜스 (흑)', 'C59', 'f7 공격을 견디는 법', 'b', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5 Bd6',
  '흑이 4.Ng5에 폰을 내주고 빠른 전개로 맞서는 정석 길이에요. 5…Na5가 중요한 수예요(5…Nxd5는 위험).',
  '흑은 …Bd6·…O-O·…Qc7·…c5로 활발하게 두고, 백 나이트가 e5에서 쫓겨나게 만들어요. 폰 하나가 적지만 열린 줄과 전개 우위로 충분히 보상받아요.', 'Italian_Game|opening'),
 # ── 백: 1.d4·측면 ──
 ('ob-qgdortho', '퀸스 갬빗 거절 오소독스', 'D63', '고전적인 1.d4 본선', 'w', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5 Bxe7 Qxe7 O-O Nxc3 Rxc3 e5',
  '카파블랑카 시대부터 이어진 퀸스 갬빗의 본선이에요. 흑은 기물을 바꿔 답답함을 풀고 …e5로 해방돼요.',
  '백은 Bg5·Rc1로 압박하고, 흑은 …Nd5로 기물을 바꾼 뒤 …e5나 …c5로 중앙을 열어 c8 비숍을 살려요. 흑의 c8 비숍을 언제 살리느냐가 이 오프닝의 핵심 문제예요.', 'Queens_Gambit_Declined|opening'),
 ('ob-qgdexch', '퀸스 갬빗 익스체인지', 'D36', '소수 공격의 고향', 'w', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 Qc2 Be7 e3 Nbd7 Bd3 O-O Nge2 Re8 O-O Nf8 Rab1',
  '백이 일찍 d5를 바꿔 구조를 정해 버리는 체계예요. 흑의 c8 비숍은 자유로워지지만 백은 분명한 계획을 얻어요.',
  '백의 대표 계획은 Rab1·b4–b5의 소수 공격으로 흑 퀸사이드에 약점을 만드는 거예요(5부 소수 공격 강의). 흑은 …Ne4·…Bf5나 킹사이드 기물 이동으로 반격해요.', 'Queens_Gambit_Declined|opening'),
 ('ob-qga', '퀸스 갬빗 수락', 'D27', '폰을 받고 돌려주는 흑', 'w', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 dxc5 Qxd1 Rxd1 Bxc5',
  '흑이 c4 폰을 받지만 지키려 하지 않고, 그 사이 빠르게 전개하는 오프닝이에요. 백은 비숍으로 폰을 되찾아요.',
  '퀸이 일찍 바뀌는 엔드게임이나, 백의 고립된 d폰 국면이 자주 나와요. 백은 활동적인 기물과 e4 돌파를, 흑은 …b5·…Bb7으로 긴 대각선을 노려요.', 'Queens_Gambit_Accepted|opening'),
 ('ob-london', '런던 시스템', 'D02', '어떤 대답에도 같은 진', 'w', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3',
  '백이 Bf4·e3·c3·Nd2·Ngf3·Bd3의 같은 진을 치는 체계예요. 외울 것이 적고 단단해요.',
  '백은 Ne5·f4·Qf3로 킹사이드 공격을 노리고, 흑의 …Qb6(b2 공격)에는 Qb3나 Qc2로 대비해요. 흑의 …Bd6로 비숍을 바꾸러 오면 Bg3로 물려 h줄을 열어 줄 수도 있어요.', 'London_System|Queens_Pawn_Game|opening'),
 ('ob-colle', '콜레 시스템', 'D05', 'e4 돌파 하나로 승부', 'w', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O dxc5 Bxc5 e4',
  'c3·e3·Bd3·Nbd2로 진을 친 뒤 e3–e4 돌파를 노리는 단순하고 강력한 체계예요.',
  'e4가 성공하면 d3 비숍과 퀸이 h7을 노리는 고전적인 킹사이드 공격이 시작돼요(그릭 기프트 Bxh7+). 흑은 …b6·…Bb7으로 e4 칸을 견제하며 맞서요.', 'Queens_Pawn_Game|opening'),
 ('ob-tromp', '트롬포브스키 어택', 'A45', '2.Bg5로 상대 이론을 피한다', 'w', 'd4 Nf6 Bg5 Ne4 Bf4 d5 e3 c5 Bd3 Nf6 c3 Nc6 Nd2',
  '1…Nf6 뒤 바로 Bg5로 나이트를 압박해, 상대가 준비한 인디언 오프닝 이론을 피하는 체계예요.',
  '흑이 …Ne4로 비숍을 쫓으면 Bf4로 물러나 단단히 두고, 흑 나이트가 너무 나오면 f3로 쫓아요. Bxf6로 바꿔 흑에게 겹친 폰을 남기는 길도 있어요.', 'Trompowsky_Attack|opening'),
 ('ob-catalan', '카탈란 오프닝', 'E05', 'g2 비숍의 긴 압박', 'w', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7 Bd2',
  '퀸스 갬빗에 g3·Bg2를 더해 긴 대각선으로 흑 퀸사이드를 압박해요. 크람니크와 카를센이 즐겨 써요.',
  '백은 폰을 서둘러 되찾지 않고 Qc2·Bd2·Rc1로 c줄과 대각선을 활용해요. 흑은 …c5로 해방하려 하고, …Nbd7·…Rc8로 전개해요. g2 비숍이 살아 있는 한 백이 오래 편해요.', 'Catalan_Opening|opening'),
 ('ob-vskid', '킹스 인디언 상대 클래시컬', 'E97', '퀸사이드 공격의 경주', 'w', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 Nd3 f5 Bd2',
  '킹스 인디언 본선에서 백은 d5로 중앙을 잠그고 퀸사이드로 진군해요. 흑은 …f5–f4로 킹사이드를 공격해요.',
  '백의 계획: c5로 d6 폰을 공격하고 c줄을 열어 c7으로 침투. 흑의 계획: …f4·…g5·…g4로 백 킹을 노려요. 서로 반대쪽 공격이라 한 수가 승부를 갈라요(12부 폰 사슬 강의).', 'Kings_Indian_Defense|opening'),
 ('ob-vsnimzo', '님조인디언 상대 루빈시테인', 'E54', '3.e3로 단단히', 'w', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7',
  '님조인디언에 e3·Bd3·Nf3·O-O로 차분히 전개하는 체계예요. 흑이 c3 나이트를 잡으면 백은 비숍 쌍과 중앙 폰을 얻어요.',
  '백은 e4 돌파로 중앙을 장악하고 비숍 쌍을 살리려 해요. 흑은 …e5나 …b6로 백의 겹친 c폰을 노려요. 백은 a3로 흑 비숍에게 결정을 강요하는 게 중요해요.', 'Nimzo-Indian_Defense|opening'),
 ('ob-vsgrunfeld', '그륀펠트 상대 익스체인지', 'D87', '큰 중앙을 지켜라', 'w', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be2 O-O O-O Nc6 Be3 Bg4 d5',
  '그륀펠트에서 백이 c3·d4·e4의 큰 중앙을 받는 가장 원칙적인 길이에요.',
  '백은 d5로 중앙을 밀어 흑 기물을 쫓고, Rc1·Qd2로 중앙을 받쳐요. 흑은 g7 비숍과 …c5·…Qa5·…Rd8로 d4를 계속 압박해요. 중앙이 무너지지 않게 지키는 게 백의 숙제예요.', 'Grunfeld_Defense|opening'),
 ('ob-vsdutch', '더치 디펜스 상대하기', 'A87', 'g3 피앙케토로 대응', 'w', 'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Qe8 d5 Na6',
  '더치는 …f5로 e4를 막고 킹사이드 공격을 노리는 오프닝이에요. 백은 g3·Bg2로 흑의 약해진 대각선(e8–h5, a8–h1)을 노려요.',
  '백은 d5로 공간을 얻고, Rb1·b4–b5로 퀸사이드를 밀어요. 흑이 …e5 돌파에 성공하면 킹사이드가 위험해지니 e4 칸을 계속 견제하세요.', 'Dutch_Defense|opening'),
 ('ob-english', '잉글리시 오프닝', 'A29', '거꾸로 된 시실리안', 'w', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O',
  '1.c4는 측면에서 d5를 노리는 오프닝이에요. 흑이 …e5로 받으면 색이 바뀐 시실리안이 되고, 백은 한 수를 더 가진 셈이에요.',
  '백은 g2 비숍과 Rb1·b4–b5의 퀸사이드 진군으로 흑을 압박하고, 흑은 중앙(…e5·…f5)과 킹사이드 공간으로 맞서요. 중앙을 서둘러 차지하지 않고 상대를 끌어들이는 게 잉글리시의 맛이에요.', 'English_Opening|opening'),
 ('ob-kia', '킹스 인디언 어택', 'A07', '어떤 대답에도 같은 진', 'w', 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5 e4 Nc6 Re1',
  'Nf3·g3·Bg2·O-O·d3·Nbd2·e4로 킹스 인디언 디펜스를 백이 한 수 먼저 두는 체계예요. 피셔도 즐겨 썼어요.',
  '백은 e5로 공간을 얻고 Nf1–h2–g4, h4–h5 같은 킹사이드 공격을 준비해요. 흑은 퀸사이드에서 …b5–b4로 반격해요. 프렌치형 구조가 자주 나와요.', 'Kings_Indian_Attack|opening'),
 # ── 흑: 1.d4·1.c4 상대 ──
 ('ob-slav', '슬라브 디펜스 (흑)', 'D17', 'c8 비숍을 살리는 퀸스 갬빗', 'b', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O',
  '…c6로 d5를 지켜서 c8 비숍이 막히지 않게 한 퀸스 갬빗 수비예요. 가장 단단한 1.d4 대응 중 하나예요.',
  '흑은 …Bf5를 먼저 꺼낸 뒤 …e6·…Bb4·…Nbd7로 전개해요. 백의 e4 돌파를 막는 게 핵심이고, …Qe7·…Rd8·…e5나 …c5로 중앙을 풀어요.', 'Slav_Defense|opening'),
 ('ob-meran', '세미 슬라브 메란 (흑)', 'D47', '…b5로 퀸사이드 공간', 'b', 'd4 d5 c4 c6 Nc3 Nf6 e3 e6 Nf3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 Bb7 O-O a6',
  '슬라브와 퀸스 갬빗 거절을 합친 구조에서 흑이 …dxc4·…b5로 공간을 얻는 변화예요.',
  '흑은 …c5로 해방하고 b7 비숍으로 긴 대각선을 차지해요. 백은 e4–e5로 중앙을 밀어 흑 나이트를 쫓아요. 날카로운 이론이 많지만 계획은 분명해요: …c5, …Bb7, …Qb6.', 'Semi-Slav_Defense|opening'),
 ('ob-qgdblack', '퀸스 갬빗 거절 (흑)', 'D58', '타르타코버 체계', 'b', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6',
  '흑이 …h6로 비숍에게 결정을 묻고 …b6·…Bb7로 c8 비숍 문제를 해결하는 단단한 체계예요.',
  '흑은 …Bb7·…Nbd7·…c5로 중앙을 풀고, 필요하면 …dxc4로 b7 비숍의 대각선을 열어요. 걸린 폰(c5·d5) 구조가 자주 나와요.', 'Queens_Gambit_Declined|opening'),
 ('ob-nimzo', '님조인디언 (흑)', 'E32', 'e4를 막는 핀', 'b', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 f3 h6 Bh4 d5',
  '님조비치가 만든 오프닝이에요. Bb4로 c3 나이트를 핀해서 백의 e4를 막아요.',
  '흑은 비숍을 나이트와 바꿔 백에게 비숍 쌍을 주는 대신, 빠른 전개와 e4 칸 장악을 얻어요. …b6·…Bb7·…d5나 …c5로 맞서고, 백이 e4를 두는 순간을 늘 견제하세요.', 'Nimzo-Indian_Defense|opening'),
 ('ob-qid', '퀸스 인디언 (흑)', 'E15', 'e4 칸을 대각선으로', 'b', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7 Bg2 c6 Bc3 d5',
  '백이 3.Nf3로 님조인디언을 피하면, 흑은 …b6·…Ba6/Bb7으로 e4 칸을 대각선으로 지켜요.',
  '…Ba6로 c4 폰을 압박해 백에게 b3를 강요하고, 다시 …Bb4+로 비숍을 바꾸는 기술이 유명해요. 흑은 …c6·…d5로 단단히 두고 …Nbd7·…c5로 마무리해요.', 'Queens_Indian_Defense|opening'),
 ('ob-kid', '킹스 인디언 (흑)', 'E97', '…f5로 킹사이드 공격', 'b', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 f3 f5',
  '피셔와 카스파로프의 무기였던 공격적인 수비예요. 흑은 백에게 중앙을 내주고 나중에 …e5와 …f5로 반격해요.',
  '흑의 계획은 …f4·…g5·…g4로 폰을 밀어 백 킹을 직접 노리는 거예요. 백은 퀸사이드에서 c5로 맞서요. 흑은 퀸사이드를 일부 내주더라도 킹사이드 공격의 속도를 늦추면 안 돼요.', 'Kings_Indian_Defense|opening'),
 ('ob-grunfeld', '그륀펠트 (흑)', 'D85', '큰 중앙을 겨냥', 'b', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5 Qd2 O-O Rc1',
  '백에게 큰 중앙을 주고, g7 비숍·…c5·…Qa5로 그 중앙을 옆에서 공격하는 역동적인 수비예요.',
  '흑은 …Nc6·…Rd8·…Bg4로 d4를 계속 압박하고, 필요하면 퀸을 바꿔 퀸사이드 폰 다수로 엔드게임을 노려요. 백의 d5 진군에는 …e6로 맞서요.', 'Grunfeld_Defense|opening'),
 ('ob-benoni', '모던 베노니 (흑)', 'A70', '불균형으로 이기러 간다', 'b', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8',
  '흑이 중앙 폰을 바꿔 퀸사이드 폰 다수와 긴 대각선 비숍을 얻는 오프닝이에요. 백은 중앙 폰 다수를 가져요.',
  '흑은 …a6·…b5로 퀸사이드를 밀고, …Re8·…Nbd7–e5로 e4를 압박해요. 백은 e4–e5 돌파와 f4로 흑을 몰아붙여요. 흑의 d6 폰과 e5 칸이 늘 싸움의 중심이에요.', 'Benoni_Defense|opening'),
 ('ob-benko', '벤코 갬빗 (흑)', 'A58', '폰 하나로 열린 a·b줄', 'b', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 g6 Nc3 Bxa6 e4 Bxf1 Kxf1 d6',
  '흑이 b폰을 내주고 열린 a·b줄과 긴 대각선으로 오래가는 압박을 얻는 갬빗이에요. 엔드게임까지도 보상이 이어져요.',
  '흑은 …Bg7·…O-O·…Nbd7·…Qa5·…Rfb8로 룩을 a·b줄에 겹쳐 백의 a·b폰을 노려요. 백은 킹을 g2로 옮기고 단단히 지켜야 해요.', 'Benko_Gambit|opening'),
 ('ob-leningrad', '더치 레닌그라드 (흑)', 'A88', '…f5와 g7 비숍', 'b', 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3 O-O O-O d6 Nc3 Qe8',
  '…f5에 킹스 인디언식 …g6·…Bg7을 더한 더치예요. 흑은 …e5 돌파와 킹사이드 공격을 노려요.',
  '흑은 …Qe8–h5나 …Qf7, …e5로 중앙을 열고 f줄을 써요. 백의 d5·Rb1·b4 퀸사이드 진군에는 …a5·…Na6–c5로 맞서요.', 'Dutch_Defense|opening'),
 ('ob-bogo', '보고 인디언 (흑)', 'E11', '체크 한 번으로 단순하게', 'b', 'd4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6 Nc3 Bxc3 Bxc3 Ne4',
  '님조인디언을 피한 백에게 …Bb4+로 체크하며 기물을 바꾸는 간단하고 단단한 수비예요.',
  '흑은 …Ne4·…d6·…e5로 어두운 칸을 장악하고, 비숍을 바꾼 대가로 단단한 구조를 얻어요. 백은 비숍 쌍을 살리려 판을 열려고 해요.', 'Bogo-Indian_Defense|opening'),
 ('ob-budapest', '부다페스트 갬빗 (흑)', 'A52', '1.d4에 대한 기습', 'b', 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5',
  '흑이 e5 폰을 내주고 …Ng4로 바로 되찾으려는 기습 오프닝이에요. 상대가 대비하지 않았을 때 위력적이에요.',
  '흑은 …Bb4+·…Qe7로 e5 폰을 되찾고 빠르게 전개해요. 백이 a3로 비숍을 쫓을 때 …Bxd2+로 바꾸는 타이밍이 중요해요. 백이 욕심내 폰을 지키면 흑의 전개가 빨라져요.', 'Budapest_Defense|opening'),
]

def notes_for(pre, seq):
    b = chess.Board(); prev = None; pc = False
    for san in pre:
        m = b.parse_san(san); pc = b.is_capture(m); prev = m; b.push(m)
    out = []
    for san in seq:
        m = b.parse_san(san); out.append(describe(b, m, prev, pc)); pc = b.is_capture(m); prev = m; b.push(m)
    return out

def lesson(o):
    oid, t, eco, d, side, line, intro, plan, drill = o
    te, de, ie, pe = OC_EN[oid]
    t = M(ko=t, en=te); d = M(ko=d, en=de); intro = M(ko=intro, en=ie); plan = M(ko=plan, en=pe)
    mv = line.split()
    demo_n = min(6, len(mv))
    steps = []
    steps.append({'mv': '', 'm': ' '.join(mv[:demo_n]), 'x': T('OC_X0', eco=eco, intro=intro)})
    if side == 'w':
        steps.append({'mv': '', 'seq': ' '.join(mv), 'book': True, 'or': 'w',
                      'x': T('OC_PW'), 'no': T('OC_NO'), 'ok': T('OC_OK'), 'notes': notes_for([], mv)})
    else:
        steps.append({'mv': mv[0], 'seq': ' '.join(mv[1:]), 'book': True, 'or': 'b',
                      'x': T('OC_PB'), 'no': T('OC_NO'), 'ok': T('OC_OK'), 'notes': notes_for(mv[:1], mv[1:])})
    steps.append({'x': T('OC_PLAN', plan=plan)})
    steps.append({'drill': drill, 'n': 6, 'x': T('OC_DRILL', t=t)})
    return {'id': oid, 't': t, 'd': T('OC_D', eco=eco, d=d), 's': steps}

groups = [
  ('ocourse-e4w', '15부 · 오프닝 강좌 ①', '백으로 두는 1.e4 — 이탈리안·루이 로페즈·스카치·갬빗, 그리고 시실리안·프렌치·카로칸 상대법', [o for o in O if o[4] == 'w' and o[5].startswith('e4')]),
  ('ocourse-e4b', '16부 · 오프닝 강좌 ②', '흑으로 1.e4 받기 — 시실리안 나이도르프·드래곤·스베시니코프, 프렌치, 카로칸, 베를린·마셜', [o for o in O if o[4] == 'b' and o[5].startswith('e4')]),
  ('ocourse-d4w', '17부 · 오프닝 강좌 ③', '백으로 두는 1.d4·1.c4·1.Nf3 — 퀸스 갬빗, 런던, 카탈란, 잉글리시, 인디언 상대법', [o for o in O if o[4] == 'w' and not o[5].startswith('e4')]),
  ('ocourse-d4b', '18부 · 오프닝 강좌 ④', '흑으로 1.d4 받기 — 슬라브, 세미 슬라브, 님조·퀸스·킹스 인디언, 그륀펠트, 베노니, 벤코, 더치', [o for o in O if o[4] == 'b' and not o[5].startswith('e4')]),
]
secs = [{'id': gid, 'title': M(i18n_oc_tpl.SEC[gid][0], ko=title), 'desc': M(i18n_oc_tpl.SEC[gid][1], ko=desc), 'lessons': [lesson(o) for o in arr]} for gid, title, desc, arr in groups]
secs = finalize(secs)
print('overlay', save_overlay('openings'))
js = '// 오프닝 강좌 — tools/gen_opening_course.py 로 만든 파일 (직접 고치지 말고 생성기를 고치세요)\n// 수순은 표준 이론, 해설은 이 앱을 위해 새로 쓴 것입니다.\nexport const OPENING_SECTIONS = ' + json.dumps(secs, ensure_ascii=False, indent=0) + ';\n'
open('js/lessons-openings.js', 'w').write(js)
print(sum(len(s['lessons']) for s in secs), 'lessons', [len(s['lessons']) for s in secs])

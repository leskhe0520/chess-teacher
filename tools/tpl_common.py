"""여러 생성 스크립트가 함께 쓰는 언어별 틀"""
from ml import M, add_templates

# 단계 이름 (앱 화면의 단계 이름과 같게)
LEVELS = {
    '입문': M(ko='입문', en='Beginner', ja='入門', zh='入门', es='Inicial', pt='Iniciante', fr='Débutant', de='Einsteiger', ru='Начальный', it='Base', tr='Başlangıç', vi='Nhập môn'),
    '초급': M(ko='초급', en='Novice', ja='初級', zh='初级', es='Novato', pt='Novato', fr='Novice', de='Anfänger', ru='Новичок', it='Principiante', tr='Acemi', vi='Sơ cấp'),
    '중급': M(ko='중급', en='Intermediate', ja='中級', zh='中级', es='Intermedio', pt='Intermediário', fr='Intermédiaire', de='Fortgeschritten', ru='Средний', it='Intermedio', tr='Orta', vi='Trung cấp'),
    '상급': M(ko='상급', en='Advanced', ja='上級', zh='高级', es='Avanzado', pt='Avançado', fr='Avancé', de='Erfahren', ru='Продвинутый', it='Avanzato', tr='İleri', vi='Nâng cao'),
    '마스터': M(ko='마스터', en='Master', ja='マスター', zh='大师', es='Maestro', pt='Mestre', fr='Maître', de='Meister', ru='Мастер', it='Maestro', tr='Usta', vi='Kiện tướng'),
}


def level(name):
    """'중급 1' 처럼 숫자가 붙은 이름도 처리"""
    base, _, num = name.partition(' ')
    m = LEVELS[base]
    return m + (' ' + num if num else '')


add_templates({
    'TM_w': {'ko': '백 차례예요.', 'en': 'White to move.', 'ja': '白番です。', 'zh': '白方走。', 'es': 'Juegan las blancas.', 'pt': 'Jogam as brancas.', 'fr': 'Les Blancs jouent.', 'de': 'Weiß am Zug.', 'ru': 'Ход белых.', 'it': 'Muove il Bianco.', 'tr': "Sıra Beyaz'da.", 'vi': 'Trắng đi.'},
    'TM_b': {'ko': '흑 차례예요.', 'en': 'Black to move.', 'ja': '黒番です。', 'zh': '黑方走。', 'es': 'Juegan las negras.', 'pt': 'Jogam as pretas.', 'fr': 'Les Noirs jouent.', 'de': 'Schwarz am Zug.', 'ru': 'Ход чёрных.', 'it': 'Muove il Nero.', 'tr': "Sıra Siyah'ta.", 'vi': 'Đen đi.'},
})

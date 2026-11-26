"""Второй проход: `Авто`-строки, где проход/провал завязан на одно действие или на отсутствие варианта."""
import glob
import io
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
GATE = ['провал', 'ошибк', 'не начал', 'не выполнил', 'не пошёл', 'не пошел', 'не смотр', 'нельзя',
        '== 0', '> 0', 'доля', 'обязан', 'запрещ', 'только если', 'только при', 'не должен', 'не может']
LABELS = ['Ситуация', 'Места и роли', 'Старт', 'Знание', 'Триггер', 'Варианты', 'Ошибка A',
          'Правильно B', 'Авто', 'Визуал', 'Механики', 'Числа', 'Статус']


def card_rows(block):
    rows = {}
    for ln in block:
        if not ln.startswith('|'):
            continue
        cells = [c.strip() for c in ln.strip().strip('|').split('|')]
        if len(cells) >= 2 and cells[0] in LABELS:
            rows[cells[0]] = cells[1]
    return rows


def main():
    out = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'docs', 'scenarios', '[0-9][0-9]_*.md'))):
        lines = io.open(p, encoding='utf-8').read().split('\n')
        block = []
        card = ''
        for ln in lines:
            m = re.match(r'^###\s+(.+)$', ln)
            if m:
                card = m.group(1).strip()
                block = []
                continue
            block.append(ln)
            if ln.startswith('| Статус') and card:
                rows = card_rows(block)
                auto = rows.get('Авто', '')
                low = auto.lower()
                hits = [g for g in GATE if g in low]
                if hits:
                    out.append({'файл': os.path.basename(p), 'карточка': card,
                                'слова': hits, 'ситуация': rows.get('Ситуация', '')[:120],
                                'авто': auto})
        # хвост файла без статуса игнорируем
    with io.open(os.path.join(ROOT, '.tmp', 'scen_work', 'out', 'auto_gate.json'), 'w',
                 encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('карточек с гейтом на действие:', len(out))


if __name__ == '__main__':
    main()

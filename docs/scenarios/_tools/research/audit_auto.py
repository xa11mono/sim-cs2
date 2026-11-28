"""Выгрузка жёстких формулировок из строк `Авто` карточек (для аудита _CHECK_AUDIT.md)."""
import glob
import io
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
HARD = ['обязан', 'обязана', 'обязаны', 'запрещ', 'должен', 'должна', 'должно', 'истинно', 'всегда',
        'никогда', 'ровно', '100%', 'не может', 'не должен', 'только если', 'только при']


def main():
    out = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'docs', 'scenarios', '[0-9][0-9]_*.md'))):
        lines = io.open(p, encoding='utf-8').read().split('\n')
        card = ''
        for ln in lines:
            m = re.match(r'^###\s+(.+)$', ln)
            if m:
                card = m.group(1).strip()
                continue
            if ln.startswith('| Авто'):
                cells = [c.strip() for c in ln.strip().strip('|').split('|')]
                text = cells[1] if len(cells) > 1 else ''
                hits = [h for h in HARD if h in text.lower()]
                if hits:
                    out.append({'файл': os.path.basename(p), 'карточка': card, 'слова': hits,
                                'текст': text[:600]})
    with io.open(os.path.join(ROOT, '.tmp', 'scen_work', 'out', 'auto_hard.json'), 'w',
                 encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('карточек с жёсткими словами:', len(out))


if __name__ == '__main__':
    main()

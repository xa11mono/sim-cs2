#!/usr/bin/env python3
"""Выложить результаты прогона на ПК в ветку pc-results/<номер прогона> (один коммит, сжато), чтобы их можно было забрать из
облака (артефакты GitHub из облака недоступны). Запускает .github/workflows/measure.yml после прогона. Игру не меняет.
Забрать: git fetch origin pc-results/<N> && git archive FETCH_HEAD | tar -x -C <папка>; файлы — <метка>/rec_<m>.json.gz"""
import os, sys, json, gzip, shutil, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
if os.environ.get('SIMCS2_SKIP'):   # (28.11, H-20) задание не запускалось (request.json не менялся в пуше) — публиковать нечего
    print('публикация: задание пропущено (request.json не менялся в пуше)'); sys.exit(0)
req = json.load(open(os.path.join(HERE, 'request.json'), encoding='utf-8'))
run_no = os.environ.get('GITHUB_RUN_NUMBER', 'local'); repo = os.environ.get('GITHUB_REPOSITORY', 'xa11mono/sim-cs2')
# (05.11, ранний стоп) --part=<имя>: промежуточная выкладка во время прогона (engine/walk_run.py, половина матчей) — в pc-results/<N>-<имя>;
# готовые записи — те, что уже закрыты (идущие матчи ещё пишутся — их файл пропускается, если не читается как JSON)
PART = next((a.split('=', 1)[1] for a in sys.argv[1:] if a.startswith('--part=')), None)
tok = os.environ['GITHUB_TOKEN']
# (12.11, владелец: «место на диске C кончается») раньше временная папка выкладки (pcres_*: сжатые записи + свой git) оставалась после
# каждого прогона — >200 штук. Теперь: свою — удалить после выкладки (finally ниже); прошлые pcres_* / simbuild_* и профили браузера
# playwright — удалить все: прогоны на ПК идут строго по одному (concurrency measure), к выкладке матчи кончились и браузеры закрыты
import time, stat
def rmdir(p):   # на Windows файлы .git только для чтения — снять признак и удалить
    def fix(f, pth, e):
        try: os.chmod(pth, stat.S_IWRITE); f(pth)
        except Exception: pass
    shutil.rmtree(p, onerror=fix)
TMPROOT = tempfile.gettempdir()
for d in os.listdir(TMPROOT):
    pth = os.path.join(TMPROOT, d)
    try:
        if d.startswith(('pcres_', 'simbuild_', 'playwright_chromiumdev_profile-', 'playwright_firefoxdev_profile-', 'playwright_webkitdev_profile-', 'playwright-artifacts-')) and os.path.isdir(pth):
            rmdir(pth)
    except Exception: pass
tmp = tempfile.mkdtemp(prefix='pcres_')
try:
    n = 0
    # (27.11, прогон 339: виды wkm и mass не попали в публикацию — их не было в перечне) все виды задания с меткой, а не перечень
    labels = [j for k, L in req.items() if isinstance(L, list) for j in L if isinstance(j, dict) and j.get('label')]
    missing = []
    for j in labels:
        src = os.path.join(HERE, 'runs', j['label'])
        if not os.path.isdir(src): missing.append(j['label']); continue
        os.makedirs(os.path.join(tmp, j['label']))
        for f in sorted(os.listdir(src)):
            if f.endswith(('.png', '.txt', '.md', '.html')):   # standalone release pages are retained with their acceptance run
                shutil.copy(os.path.join(src, f), os.path.join(tmp, j['label'], f)); n += 1
            elif f.endswith('.json'):
                if PART:
                    try: json.load(open(os.path.join(src, f), encoding='utf-8'))
                    except Exception: continue
                with open(os.path.join(src, f), 'rb') as a, gzip.open(os.path.join(tmp, j['label'], f + '.gz'), 'wb') as b: shutil.copyfileobj(a, b); n += 1
    shutil.copy(os.path.join(HERE, 'request.json'), tmp)
    # проверка публикации: метка задания без папки результатов — в отчёт публикации (файл missing.txt и вывод), а не молча
    with open(os.path.join(tmp, 'published.txt'), 'w', encoding='utf-8') as fo:
        fo.write('меток в задании %d, опубликовано %d, без результатов %d%s\n' % (len(labels), len(labels) - len(missing), len(missing), (': ' + ', '.join(missing)) if missing else ''))
    print('публикация: меток %d, без результатов %d %s' % (len(labels), len(missing), ' '.join(missing)))
    L = os.path.join(os.path.expanduser('~'), 'simcs2_run.log')
    if os.path.exists(L): shutil.copy(L, os.path.join(tmp, 'run.log'))
    g = lambda *a: subprocess.run(['git'] + list(a), cwd=tmp, check=True)
    g('init', '-q'); g('-c', 'core.autocrlf=false', 'add', '-A')
    g('-c', 'user.name=pc-runner', '-c', 'user.email=pc-runner@users.noreply.github.com', 'commit', '-q', '-m', 'результаты прогона %s (%d файлов)' % (run_no, n))
    g('push', '-q', '--force', 'https://x-access-token:%s@github.com/%s' % (tok, repo), 'HEAD:refs/heads/pc-results/%s' % (run_no + ('-' + PART if PART else '')))
    print('pushed pc-results/%s, files %d' % (run_no + ('-' + PART if PART else ''), n))
finally:
    rmdir(tmp)

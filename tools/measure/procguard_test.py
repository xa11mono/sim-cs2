"""(26.11) Тест адаптивной параллельности сторожа (tools/measure/procguard.py) — память и размер процессов поддельные, матчи — короткие
процессы sleep. Повод: прогоны 329–332 — par 8 падал до 4 при нехватке и до 1 после повтора снятых, и не возвращался (в 332 — во всех
следующих фазах). Сценарии:
  1. оценка пика занижена (est 500 МБ при пике 2000): первая волна переполняет память → снятие, cap ниже; потом cap восстанавливается
     (память позволяет), снятые переигрываются по одному, после фазы cap = par;
  2. следующая фаза — матчи меньше: фактическая параллельность снова доходит до par (ограничение прошлой фазы не переносится);
  3. Firefox с верной оценкой пика: ни одного снятия, прогноз держит запас.
Запуск: python tools/measure/procguard_test.py"""
import os, sys, time, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import procguard as G

TOTAL, BASE = 16000, 2000          # МБ: всего, занято системой
GROW_S = 1.5                       # матч растёт до пика за столько секунд
MATCHES = {}                       # pid → процесс, пик памяти и начало матча
def fake_mem():
    used = BASE + sum(row[1] for row in fake_procs().values())
    return TOTAL, TOTAL - used
def fake_procs():
    now = time.monotonic()
    return {pid: (1, int(peak * min(1.0, 0.3 + 0.7 * (now - start) / GROW_S)), '')
            for pid, (process, peak, start) in MATCHES.items() if process.poll() is None}
G.mem_mb, G.procs = fake_mem, fake_procs
_Popen = subprocess.Popen
class P2(_Popen):
    def __init__(self, cmd, **kw):
        super().__init__(cmd, **kw)
        peak = (kw.get('env') or {}).get('FAKE_PEAK')
        if peak is not None:
            MATCHES[self.pid] = self, int(peak), time.monotonic()
G.subprocess.Popen = P2
import tempfile
TEMP = tempfile.TemporaryDirectory(prefix='procguard-test-')
G.STATE = os.path.join(TEMP.name, 'state.json')

LOG = []
def pool(par, est, engine='chromium'):
    cfg = {'reserve_mb': 3000, 'critical_mb': 1500, 'critical_polls': 2, 'poll_s': 0.05, 'tree_s': 0.1, 'recover_s': 0.6, 'log_s': 1000,
           'job': False, 'est_mb': {engine: est}, 'match_timeout_min': 5}
    return G.Pool(par, cfg, None, log=LOG.append)
def task(i, secs, peak, tag, engine='chromium'):
    g = os.path.join(TEMP.name, '%s_%d.json' % (tag, i))
    return {'name': '%s m%d' % (tag, i), 'cmd': [sys.executable, '-I', '-S', '-c', 'import time; time.sleep(%g)' % secs], 'engine': engine, 'est_key': engine + ':' + tag,
            'env': dict(os.environ, FAKE_PEAK=str(peak)), 'guard': g}, g
import json
def guards(G_):
    return [json.load(open(g)) for g in G_]
fails = []
def check(c, msg):
    print(('  ✓ ' if c else '  ✗ ') + msg)
    if not c: fails.append(msg)

# 1 + 2: занижена оценка, затем фаза малых матчей
P = pool(8, 500)
P._learn({'est_key': 'chromium:ph1'}, 500, complete=True)  # история занизила пик, первая волна теперь имеет право идти параллельно
gs = []
for i in range(10): t, g = task(i, 3.0, 2000, 'ph1'); P.add(t); gs.append(g)
P.wait_all(); R1 = guards(gs)
stopped = [l for l in LOG if 'СНЯТ: lowmem' in l]   # отчёт снятого перезаписывает его повтор — снятые по журналу
check(any('мало памяти' in c[2] for c in P.cap_log), 'фаза 1: нехватка памяти снизила cap (защита работает): ' + str([c[1] for c in P.cap_log]))
check(any('память позволяет' in c[2] for c in P.cap_log), 'фаза 1: cap восстанавливался, когда память позволяла')
check(all(r['ok'] for r in R1 if not r['stopped']) and len(stopped) > 0 and sum(1 for r in R1 if r['retry'] and r['ok']) == len(stopped), 'фаза 1: снятые (%d) переиграны и годны' % len(stopped))
check(all(r['par_seen_max'] == 1 for r in R1 if r['retry']), 'фаза 1: повтор снятых — по одному')
check(P.cap == 8, 'после фазы 1 cap = par (%d)' % P.cap)
gs2 = []
for i in range(9): t, g = task(i, 2.0, 400, 'ph2'); P.add(t); gs2.append(g)
P.wait_all(); R2 = guards(gs2)
check(max(r['par_seen_max'] for r in R2) == 8, 'фаза 2: фактическая параллельность снова 8 (была %d)' % max(r['par_seen_max'] for r in R2))
check(all(r['ok'] for r in R2), 'фаза 2: все годны')
# 3: строгий допуск Firefox с верным прогнозом пика держит запас без снятий
P3 = pool(8, 2000, 'firefox'); gs3 = []
for i in range(8): t, g = task(i, 2.5, 2000, 'ph3', 'firefox'); P3.add(t); gs3.append(g)
P3.wait_all(); R3 = guards(gs3)
check(not any(r['stopped'] for r in R3), 'фаза 3 (оценка = пик): снятий нет')
mx = max(r['par_seen_max'] for r in R3)
check(mx <= (TOTAL - BASE - 3000) // 2000, 'фаза 3: одновременно %d — не больше, чем позволяет память (запас 3000 МБ)' % mx)
print('итог: ' + ('всё прошло' if not fails else 'НЕ прошло: %d' % len(fails)))
sys.exit(1 if fails else 0)

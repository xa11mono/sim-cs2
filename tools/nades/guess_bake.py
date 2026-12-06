#!/usr/bin/env python3
# (v512) Подборы бросков лайнапов заранее: python3 tools/nades/guess_bake.py --map <карта> → data/maps/<карта>/nadeguess.json
# g хранит полные подборы с отпечатком v, pre — узкие с отпечатком vp и ценой первого запроса.
# Оба набора считает игра в headless. При обновлении pre действующие полные подборы сохраняются.
import json, os, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'src'))
import mapset
name, argv = mapset.map_arg(sys.argv[1:])
out = os.path.join(mapset.MAPS, name, 'nadeguess.json')
version = mapset.nade_hash(name)
previous = {}
if os.path.isfile(out):
    with open(out) as file:
        previous = json.load(file)
regular = previous.get('g') if previous.get('v') == version else None
# (17.11) старый файл не удаляется: сборка внутри пересчёта (NADEGUESS_BAKING) и так идёт без него (src/mapset.py); новый пишется только
# при успехе — сборка упала (было 15.11: остановил запрет владения) или подбор не посчитался — прежний файл на месте
sim = os.path.join(tempfile.mkdtemp(), 'sim.html')
rb = subprocess.run([sys.executable, os.path.join(ROOT, 'src', 'build.py'), '--map', name, sim], stdout=subprocess.DEVNULL,
                    env=dict(os.environ, NADEGUESS_BAKING='1'))   # (15.11) сборка внутри пересчёта не пересчитывает сама
if rb.returncode: sys.exit('ошибка: сборка для пересчёта подбора не удалась (код %s) — прежний nadeguess.json не тронут' % rb.returncode)
js = 'freshMatch(3);\n'
if regular is None:
    js += 'NADE_PRECALC_N = 1e9; while(NADE_PRECALC_I < allLineups().length) nadePrecalcTick();\n'
js += r'''
var normal = Object.assign({}, nadeGuessStore.all()), pre = {};
if(!NAV_GRID) navGridBuild();
function lineupSupportLevels(x,y){
  var levels = new Set(), a = navAt(x,y,null);
  if(a) levels.add(a.z);
  // navAtLevel проверяет участок под точкой и полы до 12 px по осям.
  // Перебираем уровни соседних ячеек и оставляем те, которые он принимает.
  for(var j=Math.floor((y-12)/NAV_GRID_C);j<=Math.floor((y+12)/NAV_GRID_C);j++){
    for(var i=Math.floor((x-12)/NAV_GRID_C);i<=Math.floor((x+12)/NAV_GRID_C);i++){
      for(var index of NAV_GRID[i+","+j] || []){
        var z = NAVAREAS[index].z;
        if(!levels.has(z) && navAtLevel(x,y,z)?.z === z) levels.add(z);
      }
    }
  }
  return levels;
}
// Попытка с безопасной дистанции до точки лайнапа использует узкий
// подбор для своей гранаты. Он отличается от полного подбора на месте.
allLineups().forEach(function(lu){
  if(!lu || !lu.from || !lu.to) return;
  var type = nadeCanonType(lu.type);
  if(!NADE[type]) return;
  var x=lu.from.x,y=lu.from.y,tx=lu.to.x,ty=lu.to.y;
  for(var z of lineupSupportLevels(x,y)){
    var key=nadeGuessKey(type,x,y,z,tx,ty,false,false);
    if(key in pre) continue;
    var g=nadeGuess(type,x,y,z,tx,ty,false,false);
    pre[key]=[g,nadeGuess.rt[key]];
  }
});
var bad = 0, s = JSON.stringify({g:normal,pre:pre}, function(k, v){ if(typeof v === "number" && !isFinite(v)) bad++; return v; });
bad ? "BAD " + bad : s'''
f = os.path.join(tempfile.mkdtemp(), 'bake.js'); open(f, 'w').write(js)
_np = [os.environ.get('NODE_PATH', ''), os.path.join(ROOT, 'tools', 'rebuild', 'node_modules'), os.path.join(ROOT, 'node_modules')]
if os.environ.get('APPDATA'):
    _np.append(os.path.join(os.environ['APPDATA'], 'npm', 'node_modules', '@playwright', 'cli', 'node_modules'))
    _np.append(os.path.join(os.environ['APPDATA'], 'npm', 'node_modules'))
_env = dict(os.environ, NODE_PATH=os.pathsep.join(p for p in _np if p))
r = subprocess.run(['node', os.path.join(ROOT, 'src', 'q.js'), sim, '@' + f], capture_output=True, text=True, timeout=3600, env=_env)
txt = r.stdout.strip()
if not txt.startswith('{'):
    sys.exit('ошибка: ' + (txt or r.stderr)[-500:])
data = json.loads(txt)
if regular is not None:
    data['g'] = regular
json.dump({'v': version, 'vp': mapset.nade_pre_hash(version), **data}, open(out, 'w'), separators=(',', ':'))
print(json.dumps({'map': name, 'guesses': len(data['g']), 'precomputed': len(data['pre']), 'bytes': os.path.getsize(out)}))

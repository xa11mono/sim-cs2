// [хозяева: —] (Scenario Lab S-1, владелец 28.11: «для каждой ситуации своя картинка») Схемы карточек лаборатории: у каждой карточки —
// свой рисунок ситуации (игроки, стрелки, гранаты, бомба, взгляд) поверх района карты, нарисованного из набора карты (навмеш, сайты,
// спавны). Не кадр игры и не данные матча — только показ. Точка: якорь A | B | mid | tspawn | ctspawn и сдвиг «вдоль,поперёк» в единицах
// карты по направлению атаки T (от спавна T к якорю; минус «вдоль» — сторона T), так одна схема годится для любой карты.
// Знаки: T p / C p — игрок T / CT; X p — погибший; G p — где видели (старое знание); t / c p q [r…] — путь T / CT; tf / cf — задуманный
// или ложный путь (пунктир); g p q — бросок; S / M / F / H p — дым / огонь / флеш / HE; B p — бомба; E p q — взгляд из p на q;
// W p q — стена; O p — звук; R p [радиус] — район; Q p текст — подпись; L текст — плашка. Точка «@x,y» — координата карты (маршруты розыгрышей).
var LAB_SCHEMES = {
  "SL-01-01": "t tspawn A:-60,0; T A:-60,0; T A:-95,20; C A:10,-20; E A:-95,20 A:10,-20; L размен",
  "SL-01-02": "T A:-80,0; E A:-80,0 A:0,0; C A:0,0; c A:0,0 A:40,25; W A:30,12 A:55,12; L отход CT",
  "SL-01-03": "t tspawn A:-70,0; T A:-70,-8; T A:-75,7; T A:-64,12; T A:-82,0; C A:15,0; E A:15,0 A:-70,0; L толпа на выходе",
  "SL-01-04": "C A:0,-35; C A:0,35; T A:-80,0; E A:0,-35 A:-80,0; E A:0,35 A:-80,0; L кроссфайр",
  "SL-01-05": "T A:-70,0; T A:-95,25; C A:10,-25; C A:15,30; E A:-70,0 A:10,-25; E A:-95,25 A:15,30; L смена цели",
  "SL-01-06": "t tspawn A:-60,0; T A:-60,0; T A:-80,12; B A:-80,12; tf tspawn B:-80,0; T B:-80,0; Q B:-80,0 люркер; L роли",
  "SL-02-01": "t tspawn mid:-20,0; T mid:-20,0; T mid:-38,6; T mid:-55,-6; W mid:-6,-18 mid:-6,18; L очередь в окно",
  "SL-02-02": "t mid:-70,0 mid:-35,-25 mid:0,0; T mid:0,0; Q mid:-35,-25 прыжок; R mid:0,0 14; L приземление",
  "SL-02-03": "t B:-90,0 B:-45,-30; T B:-45,-30; W B:-75,-12 B:-52,-38; Q B:-70,-30 лестница; L лестница",
  "SL-02-04": "W mid:-10,-40 mid:-10,40; T mid:-55,0; C mid:35,0; tf mid:-55,0 mid:35,0; t mid:-55,0 mid:-30,55 mid:35,45 mid:35,10; L путь ≠ прямая",
  "SL-02-05": "t tspawn B:-120,0; T B:-120,0; M B:-85,0; tf B:-120,0 B:0,0; L огонь на пути",
  "SL-02-06": "T A:-50,0; R A:-50,0 16; C A:20,30; E A:20,30 A:-20,0; Q A:-50,-22 стоит?; L застрял / держит",
  "SL-02-07": "t mid:-90,0 mid:0,0; T mid:0,0; Q mid:-70,-15 бег; Q mid:-20,-15 шаг; L шаг и бег",
  "SL-02-08": "t tspawn mid; tf mid A:-60,0; t mid B:-60,0; T mid; L смена маршрута",
  "SL-02-09": "T A:-40,-25; C A:20,5; Q A:-40,-42 верх; Q A:20,-12 низ; E A:20,5 A:-40,-25; L этажи",
  "SL-03-01": "T mid; E mid mid:50,0; E mid mid:-50,0; t mid:-40,0 mid:0,0; Q mid:0,-28 360°; L взгляд в прыжке",
  "SL-03-02": "W A:-20,-35 A:-20,10; T A:-65,0; E A:-65,0 A:-20,10; C A:20,30; L взгляд у укрытия",
  "SL-03-03": "C A:30,0; E A:30,0 A:-45,-40; E A:30,0 A:-45,40; tf tspawn A:-45,-40; tf mid A:-45,40; L два входа",
  "SL-03-04": "T A:-30,0; E A:-30,0 A:40,0; C A:-85,25; Q A:-85,10 сзади; L враг за спиной",
  "SL-03-05": "C mid:40,0; T mid:-40,-30; T mid:-40,30; E mid:40,0 mid:-40,-30; E mid:40,0 mid:-40,30; L два контакта",
  "SL-03-06": "C B:20,0; E B:20,0 B:-40,0; W B:-30,-25 B:-30,5; T B:-60,15; L префайр",
  "SL-03-07": "C A:10,0; c A:10,0 A:10,20; T A:-70,0; E A:-70,0 A:10,0; L присед",
  "SL-04-01": "C mid:20,0; T mid:-55,0; E mid:-55,0 mid:20,0; Q mid:20,-16 перезарядка; L открытое место",
  "SL-04-02": "T A:-70,0; C A:10,0; c A:10,0 A:32,22; W A:25,12 A:45,12; Q A:10,-16 −60 HP; L микроукрытие",
  "SL-04-03": "C mid:90,0; E mid:90,0 mid:-60,0; T mid:-60,0; T mid:25,22; Q mid:90,-16 AWP; L дистанция",
  "SL-04-04": "T B:-40,0; t B:-40,-18 B:-40,18; C B:30,0; E B:30,0 B:-40,0; L контрстрейф",
  "SL-04-05": "T A:-40,0; X A:20,0; C A:30,32; E A:-40,0 A:20,0; L после фрага",
  "SL-04-06": "C A:10,0; g A:-70,0 A:-15,10; H A:-15,10; T A:-70,0; L оружие или граната",
  "SL-04-07": "C mid:30,0; T mid:-40,0; t mid:-40,0 mid:-58,16; t mid:-58,16 mid:-42,4; Q mid:-40,-16 −45 HP; L повторный пик",
  "SL-04-08": "T A:-30,0; X A:20,-22; X A:25,15; X A:45,0; L хайлайт",
  "SL-04-09": "T mid:-40,0; X mid:20,0; E mid:-40,0 mid:20,0; Q mid:20,-16 урон; L киллфид",
  "SL-05-01": "T mid:-80,0; g mid:-80,0 mid:20,0; S mid:20,0; Q mid:-80,-16 ×N; L один бросок",
  "SL-05-02": "T A:-80,0; W A:-30,-40 A:-10,-40; g A:-80,0 A:-20,-36; g A:-20,-36 A:0,10; S A:0,10; L стена и потолок",
  "SL-05-03": "T A:-90,10; g A:-90,10 A:0,0; S A:0,0; Q A:0,-26 высота; L отскок",
  "SL-05-04": "T B:-70,0; W B:-20,-25 B:-20,25; g B:-70,0 B:12,0; H B:12,0; C B:18,12; L HE за стеной",
  "SL-05-05": "T A:-70,0; g A:-70,0 A:-10,-20; F A:-10,-20; C A:22,0; C A:20,42; W A:12,28 A:32,28; L флеш",
  "SL-05-06": "g B:-60,0 B:0,0; M B:0,0; g B:40,20 B:8,6; S B:8,6; L тушение",
  "SL-05-07": "S mid; Q mid:0,-30 18 с; R mid 30; L жизнь дыма",
  "SL-06-01": "T tspawn; g tspawn mid; S mid; L бросок со спавна",
  "SL-06-02": "T A:-120,0; T A:-132,16; g mid A:-10,-20; S A:-10,-20; Q A:-125,-22 ждут; L далёкий дым",
  "SL-06-03": "S mid:20,0; T mid:-70,0; Q mid:-70,-18 стоит; L дым без выхода",
  "SL-06-04": "T A:-70,0; T A:-88,16; g A:-88,16 A:-10,-10; F A:-10,-10; t A:-70,0 A:-12,2; C A:22,10; L командная флеш",
  "SL-06-05": "T B:-40,0; T B:-62,12; M B:-40,0; L граната под своим",
  "SL-06-06": "T A:-100,0; g A:-100,0 A:0,0; Q A:0,0 ✕; C A:-40,30; L лайнап отменён",
  "SL-06-07": "C mid:40,0; g mid:40,0 mid:-30,0; M mid:-30,0; T mid:-75,0; L задержка выхода",
  "SL-06-08": "H A:-10,0; S A:22,15; T A:-60,0; C A:10,-15; c A:10,-15 A:32,-38; L реакция на гранату",
  "SL-06-09": "B A; C A:5,5; S A:-28,0; C A:32,22; Q A:32,38 флешку!; L дым под дефуз",
  "SL-07-01": "C A:20,0; T A:-50,0; W A:-15,-22 A:-15,22; Q A:20,-18 ?; L истина скрыта",
  "SL-07-02": "T B:-60,0; O B:-60,0; C B:30,0; E B:30,0 B:-60,0; L шаги",
  "SL-07-03": "C mid:30,0; T mid:-40,0; Q mid:30,-18 колл; cf mid:30,0 A; cf mid:30,0 B; L колл и радар",
  "SL-07-04": "G B:-60,0; T B:-95,-32; Q B:-60,-16 10 с назад; C B:30,0; L старая информация",
  "SL-07-05": "S A:0,0; T A:-40,0; C A:40,0; E A:40,0 A:-40,0; L край дыма",
  "SL-07-06": "C mid:40,0; E mid:40,0 mid:-40,10; T mid:-40,10; T mid:-35,-45; L видит не всё",
  "SL-07-07": "C A:20,0; C A:-10,32; Q A:20,-18 «двое A»; T A:-70,0; L войс",
  "SL-07-08": "T tspawn:20,0; Q tspawn:20,-18 $?; C mid:60,0; E mid:60,0 mid:-30,0; L закуп врага",
  "SL-07-09": "G mid:-40,0; C mid:30,0; Q mid:-5,-25 матч = демо; L знание в режимах",
  "SL-08-01": "T tspawn:-10,-25; T tspawn:10,25; tf tspawn:-10,-25 A; t tspawn:10,25 B; L спавн и план",
  "SL-08-02": "t tspawn mid:-40,0; tf tspawn A:-90,0; tf tspawn B:-90,0; T mid:-40,0; T A:-90,0; T B:-90,0; L дефолт",
  "SL-08-03": "t tspawn A:-80,-30 A:-10,-10; t tspawn mid A:-10,30; S A:20,0; L сплит A",
  "SL-08-04": "t tspawn B:0,0; t tspawn:10,12 B:10,14; t tspawn:-10,-12 B:-8,-14; L раш B",
  "SL-08-05": "t tspawn A:-90,0; X A:-90,0; t A:-110,6 mid B:-50,0; L перекол",
  "SL-08-06": "T B:-60,0; Q B:-60,-16 лёркер; t tspawn A:-60,0; C B:20,0; cf B:20,0 A; L ложное чтение",
  "SL-08-07": "g tspawn A:-20,0; S A:-20,0; F A:-20,22; tf tspawn A:-90,0; t tspawn B:-50,0; L фейк A → B",
  "SL-08-08": "tf tspawn A:-80,0; Q A:-80,-16 ✕; t mid B:-60,0; T mid; L смена плана",
  "SL-08-09": "G A:30,-20; Q A:30,-36 прошлый раунд; T A:-70,0; E A:-70,0 A:30,-20; L память о сопернике",
  "SL-09-01": "c ctspawn A:20,0; c ctspawn A:30,25; c ctspawn mid:40,0; c ctspawn B:20,0; c ctspawn B:30,-20; L расстановка CT",
  "SL-09-02": "C mid:40,0; c mid:40,0 B:20,0; T B:-70,0; L ротация с мида",
  "SL-09-03": "C B:20,0; T B:-60,-12; T B:-70,10; T B:-55,26; S B:-20,0; L опорник 1 против 3",
  "SL-09-04": "C A:20,-22; C A:25,22; E A:20,-22 A:-50,0; E A:25,22 A:-50,0; L двое на один вход",
  "SL-09-05": "S B:-20,0; F B:-32,10; cf A:20,0 B:20,0; T A:-90,0; L ротация на фейк",
  "SL-09-06": "c mid:40,0 mid:-20,0; Q mid:-20,-16 ✕; c mid:-20,4 mid:40,12; L поджим и отмена",
  "SL-09-07": "X A:20,0; c ctspawn A:30,22; c B:20,0 mid:40,0; L перебаланс",
  "SL-09-08": "C ctspawn; C ctspawn:10,16; C ctspawn:-10,16; Q ctspawn:0,-25 пауза; L план тренера",
  "SL-10-01": "B A; T A:-40,-30; T A:-50,32; T A:-95,0; E A:-40,-30 A:0,0; E A:-50,32 A:0,0; L позиции постпланта",
  "SL-10-02": "B A; T A:-85,0; Q A:0,-18 0:25; c ctspawn A:30,0; L игра на время",
  "SL-10-03": "B A; C A:5,5; Q A:5,-12 тап; T A:-60,22; E A:-60,22 A:5,5; L фейк-дефуз",
  "SL-10-04": "B A; X A:-40,-30; T A:-50,32; T A:-95,-10; E A:-50,32 A:20,0; E A:-95,-10 A:20,0; L кроссфайр после потери",
  "SL-10-05": "B A; S A:12,0; C A:12,0; Q A:12,-18 20 HP; T A:-60,0; L выход из дыма",
  "SL-10-06": "B A; R A 70; T A:-30,0; t A:-30,0 A:-150,0; Q A:-150,-16 безопасно; L отход до взрыва",
  "SL-11-01": "B A; T A:-10,-25; T A:-20,25; T A:-50,0; c ctspawn A:40,-10; c mid A:-10,42; L ретейк 2v3",
  "SL-11-02": "B A; T A:-10,-25; T A:-20,25; T A:-50,0; T A:12,30; C ctspawn; C ctspawn:10,12; L 2v4",
  "SL-11-03": "B B; T B:-20,0; C B:70,10; C B:75,-10; c ctspawn B:78,0; Q B:72,-26 сбор; L сбор перед входом",
  "SL-11-04": "B A; c ctspawn A:40,0; cf ctspawn mid A:-10,30; Q A:40,-16 хороший путь; L путь ретейка",
  "SL-11-05": "Q B:-10,-20 ?; Q B:22,16 ?; C B:60,0; E B:60,0 B:-10,-20; E B:60,0 B:22,16; L где бомба",
  "SL-11-06": "B A; C A:5,5; C A:40,-12; E A:40,-12 A:-60,0; T A:-60,0; L прикрытие дефуза",
  "SL-11-07": "B B; c ctspawn B:60,0; cf B:60,0 ctspawn:20,0; T B:-20,0; T B:-10,22; L ретейк ↔ сейв",
  "SL-12-01": "B A; T A:-20,0; T A:-30,22; T A:10,16; C A:80,0; c A:80,0 ctspawn; L ранний сейв",
  "SL-12-02": "T B:-60,0; C B:40,0; c B:40,0 B:80,40 ctspawn; E B:-60,0 B:40,0; L маршрут сейва",
  "SL-12-03": "C mid:30,0; E mid:30,0 mid:-30,12; T mid:-30,12; c mid:30,0 ctspawn; L сейв с глазами",
  "SL-12-04": "T B:0,0; t B:0,0 mid:20,0 ctspawn:20,0; C ctspawn; L охота T",
  "SL-12-05": "B A; R A 70; C ctspawn; Q ctspawn:0,-20 сейв; L взрыв",
  "SL-12-06": "T mid:-20,0; C mid:30,0; Q mid:5,-25 раунд окончен; L после раунда",
  "SL-13-01": "X mid:-30,0; B mid:-22,9; C mid:40,0; E mid:40,0 mid:-22,9; L бомба выбита",
  "SL-13-02": "B mid:-20,0; T mid:-42,12; t mid:-42,12 mid:-22,2; T mid:-50,-22; E mid:-50,-22 mid:30,0; C mid:30,0; L подбор с прикрытием",
  "SL-13-03": "T tspawn:10,10; B tspawn:10,10; t tspawn:10,10 B:-40,0 B:0,0; L носитель бомбы",
  "SL-13-04": "Q A:-18,-16 ●; Q A:16,12 ●; B A:16,12; T A:10,6; E A:-60,0 A:16,12; L точка планта",
  "SL-13-05": "B B; T B:5,5; C B:60,10; E B:60,10 B:5,5; Q B:5,-12 ✕; L плант прерван",
  "SL-13-06": "T mid:-30,0; T mid:20,10; g mid:-30,0 mid:20,10; B mid:20,10; L пас бомбы",
  "SL-13-07": "B A; R A 70; Q A:0,-22 0:00; L таймер",
  "SL-14-01": "T tspawn; Q tspawn:0,-20 $800; C ctspawn; Q ctspawn:0,-20 $800; L пистолетный",
  "SL-14-02": "T tspawn; Q tspawn:0,-20 $1400; t tspawn mid; L эко",
  "SL-14-03": "T tspawn; Q tspawn:0,-20 форс; C ctspawn; Q ctspawn:0,-20 фулл; L форс и фулл-бай",
  "SL-14-04": "T tspawn:-15,0; T tspawn:15,0; g tspawn:-15,0 tspawn:15,0; Q tspawn:15,-16 AK; L дроп",
  "SL-14-05": "X mid:0,0; Q mid:0,-16 AWP; t mid:-40,12 mid:-4,2; T mid:-40,12; L подбор с земли",
  "SL-14-06": "T tspawn; C ctspawn; cf tspawn:0,10 ctspawn:0,10; tf ctspawn:0,-10 tspawn:0,-10; L смена сторон",
  "SL-14-07": "t tspawn mid:-20,-16; tf tspawn mid:-55,16; Q mid:-20,-32 нож; Q mid:-55,32 AWP; L скорость оружия",
  "SL-14-08": "C ctspawn; Q ctspawn:0,-20 эко T?; T tspawn; L знание закупа",
  "SL-15-01": "T B:-50,0; C B:30,10; Q B:30,-6 ?; E B:-50,0 B:30,10; L 1v1",
  "SL-15-02": "C A:30,0; T A:-50,-30; T A:-50,30; E A:30,0 A:-50,-30; L 1v2",
  "SL-15-03": "C B:30,0; Q B:30,-16 15 HP; T B:-40,-30; T B:-50,0; T B:-40,30; L 1v3",
  "SL-15-04": "cf mid:30,0 A; c mid:30,0 B:10,0; Q mid:30,-18 !; T B:-50,0; L новая информация",
  "SL-15-05": "R A:0,0 22; Q A:0,-28 отметка; T A:-30,0; C A:20,10; L повтор отметки",
  "SL-15-06": "T mid:-30,0; C mid:30,0; E mid:-30,0 mid:30,0; Q mid:0,-22 демо = песочница; L клатч",
  "SL-15-07": "t mid:-60,0 mid:40,0; Q mid:-60,-16 ×1; Q mid:40,-16 ×8; L скорость показа",
  "SL-15-08": "T tspawn; C ctspawn; Q mid:0,0 матч N = матч N; L независимость матчей",
  "SL-15-09": "X A:0,0; T A:-40,0; E A:-40,0 A:0,0; Q A:0,-16 событие; L визуал",
  "SL-15-10": "t tspawn mid A:0,0; Q mid:0,-16 след; R A:0,0 20; L причинный след"
};
// подложка карты — один раз на карту: проходимые области навмеша (выше этаж — светлее), сайты A / B; цвета — токены DESIGN.md
function labSchemeBase(){
  var A = MAP && MAP.navmesh && MAP.navmesh.areas, m = (MAP && MAP.name || "").toLowerCase(); if(!A || typeof SITES === "undefined") return null;
  var Z = LABV.thumbs || (LABV.thumbs = {}); if(Z["base:" + m]) return Z["base:" + m];
  var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; A.forEach(function(a){ a.points.forEach(function(p){ x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }); });
  var k = 1.6, cv = document.createElement("canvas"); cv.width = Math.ceil((x1 - x0)*k) + 2; cv.height = Math.ceil((y1 - y0)*k) + 2; var g = cv.getContext("2d");
  var poly = function(pts){ g.beginPath(); pts.forEach(function(p, i){ g[i ? "lineTo" : "moveTo"]((p.x - x0)*k, (p.y - y0)*k); }); g.closePath(); };
  var zs = A.map(function(a){ return a.z; }).sort(function(p, q){ return p - q; }), z0 = zs[Math.floor(zs.length*0.05)], z1 = zs[Math.floor(zs.length*0.95)] || z0 + 1;
  A.slice().sort(function(p, q){ return p.z - q.z; }).forEach(function(a){ var t = Math.max(0, Math.min(1, (a.z - z0) / (z1 - z0 || 1))), v = Math.round(36 + t*32);
    g.fillStyle = "rgb(" + v + "," + Math.round(v*1.12) + "," + Math.round(v*0.9) + ")"; poly(a.points); g.fill(); });
  ["A", "B"].forEach(function(s){ var S = SITES[s]; if(S && S.poly){ g.fillStyle = "rgba(179,205,99,0.2)"; poly(S.poly); g.fill(); } });
  return (Z["base:" + m] = {cv: cv, x0: x0, y0: y0, k: k});
}
// схема карточки 320×180: подложка в рамке по всем точкам схемы, затем знаки схемы
function labSchemeDraw(card){
  var B = labSchemeBase(), src = card.scheme || LAB_SCHEMES[card.id]; if(!B || !src) return null;
  var tsp = T_SPAWN, an = {A: SITES.A, B: SITES.B, mid: typeof GEO !== "undefined" && GEO.ctMid || {x: (SITES.A.x + SITES.B.x)/2, y: (SITES.A.y + SITES.B.y)/2}, tspawn: T_SPAWN, ctspawn: CT_SPAWN};
  var pt = function(s){ if(s.charAt(0) === "@"){ var q = s.slice(1).split(",").map(Number); return {x: q[0], y: q[1]}; } var p = s.split(":"), a = an[p[0]]; if(!a) return null; var d = (p[1] || "0,0").split(",").map(Number), to = p[0] === "tspawn" ? an.mid : a, ux = to.x - tsp.x, uy = to.y - tsp.y, L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    return {x: a.x + d[0]*ux - d[1]*uy, y: a.y + d[0]*uy + d[1]*ux}; };
  var ops = src.split(";").map(function(s){ var w = s.trim().split(" "); return {k: w[0], w: w.slice(1)}; }), all = [];
  ops.forEach(function(o){ if(o.k === "L") return; (o.k === "Q" ? o.w.slice(0, 1) : o.w).forEach(function(s){ var p = pt(s); if(p) all.push(p); }); });
  if(!all.length) return null;
  var W = 320, H = 180, bx0 = Math.min.apply(null, all.map(function(p){ return p.x; })), bx1 = Math.max.apply(null, all.map(function(p){ return p.x; })), by0 = Math.min.apply(null, all.map(function(p){ return p.y; })), by1 = Math.max.apply(null, all.map(function(p){ return p.y; }));
  var sc = Math.max(W/5000, Math.min(W/340, Math.min((W - 70) / (bx1 - bx0 || 1), (H - 60) / (by1 - by0 || 1)))), cx = (bx0 + bx1)/2, cy = (by0 + by1)/2;
  var cv = document.createElement("canvas"); cv.width = W*2; cv.height = H*2; var g = cv.getContext("2d"); g.scale(2, 2);
  var X = function(p){ return W/2 + (p.x - cx)*sc; }, Y = function(p){ return H/2 + (p.y - cy)*sc + 6; };
  g.fillStyle = "#0c0f0b"; g.fillRect(0, 0, W, H);
  g.drawImage(B.cv, (cx - B.x0)*B.k - W/2/sc*B.k, (cy - 6/sc - B.y0)*B.k - H/2/sc*B.k, W/sc*B.k, H/sc*B.k, 0, 0, W, H);
  ["A", "B"].forEach(function(s){ var S = SITES[s]; if(S){ g.fillStyle = "rgba(179,205,99,.75)"; g.font = "700 14px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, X(S), Y(S) - 22); } });
  var col = {T: "#d9a24a", C: "#5a9bd9"}, P = function(w){ return w.map(pt).filter(Boolean); };
  var arrow = function(L, c, dash){ if(L.length < 2) return; g.strokeStyle = c; g.lineWidth = 2.2; g.setLineDash(dash ? [6, 4] : []); g.beginPath(); g.moveTo(X(L[0]), Y(L[0]));
    for(var i = 1; i < L.length; i++){ var a = L[i-1], b = L[i], mx = (X(a) + X(b))/2, my = (Y(a) + Y(b))/2, nx = -(Y(b) - Y(a))*0.12, ny = (X(b) - X(a))*0.12; g.quadraticCurveTo(mx + nx, my + ny, X(b), Y(b)); } g.stroke(); g.setLineDash([]);
    var a2 = L[L.length-2], b2 = L[L.length-1], an2 = Math.atan2(Y(b2) - Y(a2), X(b2) - X(a2)) - 0.12; g.fillStyle = c; g.beginPath(); g.moveTo(X(b2), Y(b2));
    g.lineTo(X(b2) - 9*Math.cos(an2 - 0.45), Y(b2) - 9*Math.sin(an2 - 0.45)); g.lineTo(X(b2) - 9*Math.cos(an2 + 0.45), Y(b2) - 9*Math.sin(an2 + 0.45)); g.closePath(); g.fill(); };
  var dot = function(p, c, r){ g.fillStyle = c; g.beginPath(); g.arc(X(p), Y(p), r, 0, 7); g.fill(); g.strokeStyle = "#0b0f0b"; g.lineWidth = 1.5; g.stroke(); };
  var order = {W: 0, R: 1, S: 2, M: 2, O: 2, E: 3, t: 4, tf: 4, c: 4, cf: 4, g: 5, F: 6, H: 6, B: 7, G: 8, X: 8, T: 9, C: 9, Q: 10, L: 11};
  ops.slice().sort(function(a, b){ return (order[a.k] || 0) - (order[b.k] || 0); }).forEach(function(o){ var L = o.k === "Q" ? P(o.w.slice(0, 1)) : P(o.w), p = L[0];
    if(o.k === "T" || o.k === "C") dot(p, col[o.k], 5.5);
    else if(o.k === "G"){ g.strokeStyle = "#d9a24a"; g.lineWidth = 1.5; g.setLineDash([2, 2]); g.beginPath(); g.arc(X(p), Y(p), 5.5, 0, 7); g.stroke(); g.setLineDash([]); }
    else if(o.k === "X"){ g.strokeStyle = "#e05a4a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(p) - 5, Y(p) - 5); g.lineTo(X(p) + 5, Y(p) + 5); g.moveTo(X(p) + 5, Y(p) - 5); g.lineTo(X(p) - 5, Y(p) + 5); g.stroke(); }
    else if(o.k === "t" || o.k === "tf") arrow(L, col.T, o.k === "tf");
    else if(o.k === "c" || o.k === "cf") arrow(L, col.C, o.k === "cf");
    else if(o.k === "g"){ if(L.length < 2) return; g.strokeStyle = "#e8ecdf"; g.lineWidth = 1.2; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(X(L[0]), Y(L[0])); g.quadraticCurveTo((X(L[0]) + X(L[1]))/2, Math.min(Y(L[0]), Y(L[1])) - 26, X(L[1]), Y(L[1])); g.stroke(); g.setLineDash([]); }
    else if(o.k === "S"){ g.fillStyle = "rgba(200,206,196,.55)"; g.beginPath(); g.arc(X(p), Y(p), 15, 0, 7); g.fill(); }
    else if(o.k === "M"){ g.fillStyle = "rgba(224,110,50,.55)"; g.beginPath(); g.arc(X(p), Y(p), 12, 0, 7); g.fill(); }
    else if(o.k === "F"){ g.strokeStyle = "#ffffff"; g.lineWidth = 1.6; g.beginPath(); for(var i = 0; i < 8; i++){ var q = i*Math.PI/4; g.moveTo(X(p) + 3*Math.cos(q), Y(p) + 3*Math.sin(q)); g.lineTo(X(p) + 9*Math.cos(q), Y(p) + 9*Math.sin(q)); } g.stroke(); }
    else if(o.k === "H"){ dot(p, "#e05a4a", 4.5); g.strokeStyle = "rgba(224,90,74,.6)"; g.beginPath(); g.arc(X(p), Y(p), 12, 0, 7); g.stroke(); }
    else if(o.k === "B"){ g.fillStyle = "#e05a4a"; g.fillRect(X(p) - 5, Y(p) - 4, 10, 8); g.fillStyle = "#0c0f0b"; g.fillRect(X(p) - 2, Y(p) - 1, 4, 2); }
    else if(o.k === "E"){ if(L.length < 2) return; var an3 = Math.atan2(Y(L[1]) - Y(p), X(L[1]) - X(p)), d = Math.min(70, Math.hypot(Y(L[1]) - Y(p), X(L[1]) - X(p)));
      g.fillStyle = "rgba(231,200,115,.18)"; g.beginPath(); g.moveTo(X(p), Y(p)); g.arc(X(p), Y(p), d, an3 - 0.28, an3 + 0.28); g.closePath(); g.fill(); }
    else if(o.k === "W"){ if(L.length < 2) return; g.strokeStyle = "#7d8a72"; g.lineWidth = 3.5; g.beginPath(); g.moveTo(X(L[0]), Y(L[0])); g.lineTo(X(L[1]), Y(L[1])); g.stroke(); }
    else if(o.k === "O"){ g.strokeStyle = "rgba(231,200,115,.7)"; g.lineWidth = 1.2; [9, 14, 19].forEach(function(r){ g.beginPath(); g.arc(X(p), Y(p), r, -0.7, 0.7); g.stroke(); }); }
    else if(o.k === "R"){ g.strokeStyle = "#e7c873"; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.arc(X(p), Y(p), Math.max(8, o.w[1] ? +o.w[1]*sc : 34), 0, 7); g.stroke(); g.setLineDash([]); }
    else if(o.k === "Q"){ var tx = o.w.slice(1).join(" "); g.font = "600 10px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; var tw = g.measureText(tx).width + 8;
      g.fillStyle = "rgba(12,15,11,.82)"; g.fillRect(X(p) - tw/2, Y(p) - 7, tw, 14); g.fillStyle = "#e8ecdf"; g.fillText(tx, X(p), Y(p) + 0.5); }
    else if(o.k === "L"){ var lt = o.w.join(" "); g.font = "700 11px sans-serif"; g.textAlign = "left"; g.textBaseline = "middle"; var lw = g.measureText(lt).width + 12;
      g.fillStyle = "#b3cd63"; g.fillRect(6, 6, lw, 18); g.fillStyle = "#0c0f0b"; g.fillText(lt, 12, 15.5); }
  });
  try { return cv.toDataURL("image/png"); } catch(e){ return null; }
}

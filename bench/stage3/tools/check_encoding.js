const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const bad = [];
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'target' && e.name !== 'data' && e.name !== 'results') walk(p); continue; }
    if (!/\.(js|rs|toml|md|json|ps1)$/.test(e.name)) continue;
    const t = fs.readFileSync(p, 'utf8');
    if (/\uFFFD/.test(t)) { bad.push([p, 'U+FFFD']); continue; }
    const m = t.match(/Р[\u0400-\u045F]|С[\u0400-\u045F]/g);
    if (m && m.length > 3) bad.push([p, 'mojibake x' + m.length]);
  }
}
walk(root);
for (const [p, why] of bad) console.log(why, path.relative(root, p));
console.log('checked');

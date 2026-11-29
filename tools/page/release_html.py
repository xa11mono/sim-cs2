"""Build both standalone pages and retain their bytes in the acceptance run."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out-dir', type=Path, required=True)
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    result = {'source': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(), 'files': []}
    for name in ('mirage', 'ancient'):
        subprocess.run([sys.executable, str(ROOT / 'src/mkpub.py'), '--map', name], cwd=ROOT, check=True)
        source = ROOT / (name + '-radar.html')
        dest = args.out_dir / source.name
        shutil.copyfile(source, dest)
        result['files'].append({'file': dest.name, 'bytes': dest.stat().st_size,
                                'sha256': hashlib.sha256(dest.read_bytes()).hexdigest()})
    (args.out_dir / 'release.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()

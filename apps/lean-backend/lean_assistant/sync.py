import hashlib
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST = 'MANIFEST.json'


def _files(root: Path) -> list:
    return sorted(p for p in root.rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.name != MANIFEST)


def digest(root: Path = HERE) -> dict:
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in _files(root)}


def write_manifest(root: Path = HERE):
    (root / MANIFEST).write_text(json.dumps(digest(root), ensure_ascii=False, indent=1, sort_keys=True) + '\n',
                                 encoding='utf-8')


def problems(root: Path = HERE) -> list:
    f = root / MANIFEST
    if not f.exists():
        return [f'{MANIFEST} 不見了']
    want, have = json.loads(f.read_text(encoding='utf-8')), digest(root)
    return ([f'改過:{k}' for k in sorted(want) if k in have and have[k] != want[k]]
            + [f'少了:{k}' for k in sorted(set(want) - set(have))]
            + [f'多出來:{k}' for k in sorted(set(have) - set(want))])


def copy_to(dest: Path):
    write_manifest()
    dest = dest.resolve()
    if dest == HERE:
        raise SystemExit('目的地就是正本')
    if dest.name != HERE.name:
        raise SystemExit(f'目的地要是 lean_assistant 資料夾 (例:.../ns-backend/lean_assistant),不是 {dest}')
    if dest.exists() and not (dest / MANIFEST).exists():
        raise SystemExit(f'{dest} 裡沒有 {MANIFEST},看起來不是一份複製,不刪')
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(HERE, dest, ignore=shutil.ignore_patterns('__pycache__'))


if __name__ == '__main__':
    arg = sys.argv[1] if len(sys.argv) > 1 else 'check'
    if arg == 'manifest':
        write_manifest()
    elif arg == 'check':
        bad = problems(Path(sys.argv[2]) if len(sys.argv) > 2 else HERE)
        print('\n'.join(bad) or '一字不差')
        sys.exit(1 if bad else 0)
    else:
        copy_to(Path(arg))
        print(f'複製到 {arg}')

"""
正本 → 別的專案:整份複製,並用 MANIFEST.json (每個檔的 sha256) 確認兩邊一字不差。

  python -m lean_assistant.sync manifest          正本改完重寫 MANIFEST.json (lean-stack 裡跑)
  python -m lean_assistant.sync <目的地資料夾>       整份複製過去 (先重寫 MANIFEST.json)
  python -m lean_assistant.sync check [資料夾]      檔案跟 MANIFEST.json 對不對得上 (測試也跑這個)
"""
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
    """跟 MANIFEST.json 不一樣的檔 (改過、多出來、少了);空的就是一字不差。"""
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
    # 目的地會整個刪掉再複製:只接受本來就是一份複製 (有 MANIFEST.json) 或還不存在、名字是 lean_assistant 的資料夾。
    # 2026-10-30 給成專案資料夾 (apps/ns-backend 而不是 apps/ns-backend/lean_assistant),整個後端被刪掉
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

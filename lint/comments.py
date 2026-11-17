import ast
import io
import json
import re
import subprocess
import sys
import tokenize
from pathlib import Path

HERE = Path(__file__).resolve().parent
RULES = json.loads((HERE / 'allowed-comments.json').read_text(encoding='utf-8'))
ALLOWED = [re.compile(p) for p in RULES['patterns']]
ROOT = 'apps/lean-backend/'
SKIP = re.compile(r'/(migrations|management|\.venv|__pycache__)/')


def said(raw):
    lines = [ln.strip().lstrip('#').strip() for ln in raw.strip().split('\n')]
    return ' '.join(ln for ln in lines if ln).strip()


def ok(text):
    return any(p.search(text) for p in ALLOWED)


def problems(path):
    src = Path(path).read_text(encoding='utf-8')
    found = []
    for tok in tokenize.generate_tokens(io.StringIO(src).readline):
        if tok.type != tokenize.COMMENT:
            continue
        if tok.start[0] == 1 and tok.string.startswith('#!'):
            continue
        text = said(tok.string)
        if not ok(text):
            found.append((tok.start[0], text))
    for node in ast.walk(ast.parse(src)):
        if not isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        body = node.body
        if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant) and isinstance(body[0].value.value, str):
            text = said(body[0].value.value)
            if not ok(text):
                found.append((body[0].lineno, text))
    return found


def main(argv):
    files = argv or subprocess.run(['git', 'ls-files', ROOT], capture_output=True, text=True, check=True).stdout.split('\n')
    files = [f for f in files if f.startswith(ROOT) and f.endswith('.py') and not SKIP.search(f) and Path(f).exists()]
    bad = 0
    for f in files:
        for line, text in sorted(problems(f)):
            shown = text if len(text) <= 40 else text[:40] + '…'
            print(f'{f}:{line}  ' + RULES['message'].replace('{text}', shown))
            bad += 1
    if bad:
        print(f'✗ Python 註解 {bad} 處')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

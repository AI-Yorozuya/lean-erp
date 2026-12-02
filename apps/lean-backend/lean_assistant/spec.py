import json
import threading
from pathlib import Path


class Spec:
    def __init__(self, root):
        self._root = root if callable(root) else (lambda: Path(root))
        self._lock = threading.Lock()
        self._cache = {'stamp': None, 'data': {}, 'terms': [], 'pages': [], 'roles': {}, 'analyses': []}

    def load(self) -> dict:
        root = Path(self._root())
        name = '知識架構'
        files = [root / f'{name}.json', *sorted((root / name).glob('*.json'))]
        stamp = tuple((p.name, p.stat().st_mtime_ns) for p in files if p.exists())
        if stamp == self._cache['stamp']:
            return self._cache
        with self._lock:
            if stamp == self._cache['stamp']:
                return self._cache
            data, terms, pages, roles, analyses = {}, [], [], {}, []
            for f in files:
                if not f.exists():
                    continue
                spec = json.loads(f.read_text(encoding='utf-8'))
                for d in spec.get('data') or []:
                    data[d['id']] = d
                terms += spec.get('terms') or []
                pages += spec.get('pages') or []
                analyses += spec.get('analyses') or []
                roles.update({r['id']: r['name'] for r in spec.get('roles') or [] if r.get('id')})
            self._cache.update(stamp=stamp, data=data, terms=terms, pages=pages, roles=roles, analyses=analyses)
        return self._cache

    def data(self) -> dict:
        return self.load()['data']

    def terms(self) -> list:
        return self.load()['terms']

    def roles(self) -> dict:
        return self.load()['roles']

    def pages(self) -> list:
        return self.load()['pages']

    def analyses(self) -> list:
        return self.load()['analyses']

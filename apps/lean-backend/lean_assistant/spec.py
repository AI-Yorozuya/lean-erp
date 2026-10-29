"""讀系統架構 (intents/系統架構.json + 系統架構/*.json):資料、詞彙、頁。改了不用重啟,比對修改時間有變才重讀。"""
import json
import threading
from pathlib import Path


class Spec:
    def __init__(self, root):
        """root:intents/ 資料夾,或回傳它的函式 (容器裡跟本機路徑不同時由專案決定)。"""
        self._root = root if callable(root) else (lambda: Path(root))
        self._lock = threading.Lock()
        self._cache = {'stamp': None, 'data': {}, 'terms': [], 'pages': [], 'roles': {}}

    def load(self) -> dict:
        root = Path(self._root())
        files = [root / '系統架構.json', *sorted((root / '系統架構').glob('*.json'))]
        stamp = tuple((p.name, p.stat().st_mtime_ns) for p in files if p.exists())
        if stamp == self._cache['stamp']:
            return self._cache
        with self._lock:
            if stamp == self._cache['stamp']:
                return self._cache
            data, terms, pages, roles = {}, [], [], {}
            for f in files:
                if not f.exists():
                    continue
                spec = json.loads(f.read_text(encoding='utf-8'))
                for d in spec.get('data') or []:
                    data[d['id']] = d
                terms += spec.get('terms') or []
                pages += spec.get('pages') or []
                roles.update({r['id']: r['name'] for r in spec.get('roles') or [] if r.get('id')})
            self._cache.update(stamp=stamp, data=data, terms=terms, pages=pages, roles=roles)
        return self._cache

    def data(self) -> dict:
        return self.load()['data']

    def terms(self) -> list:
        return self.load()['terms']

    def roles(self) -> dict:
        """角色 id → 名稱 (sales → 業務)。"""
        return self.load()['roles']

    def pages(self) -> list:
        return self.load()['pages']

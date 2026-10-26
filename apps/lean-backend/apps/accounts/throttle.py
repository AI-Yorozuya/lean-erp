"""登入失敗太多次就先擋 15 分鐘（OWASP A07：沒有次數限制，猜密碼的程式一秒可以試幾百次）。

兩道：同一個帳號、同一個來源 IP 錯 5 次；同一個帳號不管從哪裡錯 20 次（換 IP 猜也擋得到）。
登入成功就清掉這個帳號、這個 IP 的次數。次數記在 cache（settings 的 CACHES，正式環境是 redis，
好幾個 gunicorn worker 看到的是同一份）。
"""
from django.core.cache import cache

WINDOW_SECONDS = 15 * 60
MAX_PER_IP = 5
MAX_PER_USER = 20


def client_ip(request):
    # Caddy 反代時把真正的來源放在 X-Forwarded-For 第一個；本機直連就是 REMOTE_ADDR
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    return forwarded.split(',')[0].strip() or request.META.get('REMOTE_ADDR', '')


def _keys(username, ip):
    name = (username or '').strip().lower()
    return f'login-fail:{name}:{ip}', f'login-fail:{name}'


def is_locked(username, ip):
    per_ip, per_user = _keys(username, ip)
    return cache.get(per_ip, 0) >= MAX_PER_IP or cache.get(per_user, 0) >= MAX_PER_USER


def record_failure(username, ip):
    for key in _keys(username, ip):
        cache.add(key, 0, WINDOW_SECONDS)   # 第一次錯才開始計時，之後錯不延長
        cache.incr(key)


def clear(username, ip):
    cache.delete_many(_keys(username, ip))

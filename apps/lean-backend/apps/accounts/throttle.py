from django.core.cache import cache

WINDOW_SECONDS = 15 * 60
MAX_PER_IP = 5
MAX_PER_USER = 20


def client_ip(request):
    # 外部限制：Caddy 反代時不信外來的 X-Forwarded-For，換成真正的來源，所以取第一個（https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults）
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
        cache.add(key, 0, WINDOW_SECONDS)
        cache.incr(key)


def clear(username, ip):
    cache.delete_many(_keys(username, ip))

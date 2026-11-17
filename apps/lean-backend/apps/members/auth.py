from django.conf import settings
from ninja import Router, Schema
from ninja.errors import HttpError
from ninja.security import APIKeyCookie

from apps.accounts import throttle
from apps.members.models import MemberAccount
from apps.members.schemas import MemberOut

SESSION_KEY = 'member_id'
HASH_KEY = 'member_hash'


def login_member(request, member):
    request.session.cycle_key()
    request.session[SESSION_KEY] = member.pk
    request.session[HASH_KEY] = member.session_hash()


def logout_member(request):
    request.session.pop(SESSION_KEY, None)
    request.session.pop(HASH_KEY, None)
    request.session.cycle_key()


def current_member(request):
    pk = request.session.get(SESSION_KEY)
    if not pk:
        return None
    member = MemberAccount.objects.filter(pk=pk).first()
    if member is None or request.session.get(HASH_KEY) != member.session_hash():
        return None
    return member


# 外部限制：django-ninja 的 APIKeyCookie 預設 csrf=True，會員的 POST 一樣要帶 X-CSRFToken（https://github.com/vitalik/django-ninja/blob/master/ninja/security/apikey.py）
class MemberAuth(APIKeyCookie):
    param_name = settings.SESSION_COOKIE_NAME

    def authenticate(self, request, key):
        return current_member(request)


member_auth = MemberAuth()


login_router = Router(tags=['member'], auth=member_auth)


class MemberLoginIn(Schema):
    email: str
    password: str


# 公開：會員用它登入，登入前就要打得到。
@login_router.post('/login', auth=None, response=MemberOut)
def member_login(request, data: MemberLoginIn):
    email, ip = (data.email or '').strip().lower(), throttle.client_ip(request)
    key = f'member:{email}'
    if throttle.is_locked(key, ip):
        raise HttpError(429, '登入失敗太多次，15 分鐘後再試')
    account = MemberAccount.objects.filter(email=email).first()
    if account is None or not account.check_password(data.password):
        throttle.record_failure(key, ip)
        raise HttpError(401, 'Email 或密碼不對')
    throttle.clear(key, ip)
    login_member(request, account)
    return account


@login_router.post('/logout')
def member_logout(request):
    logout_member(request)
    return {'ok': True}

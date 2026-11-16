"""會員的登入（session）：跟員工同一種登入方式（cookie 裡的 session），前台、後台同一個網址，但分開記。

- 員工登入是 Django 的 login()，記在 session 的 _auth_user_id；會員登入記在 session 的 member_id。
  所以會員登入了，員工的端點（django_auth）照樣認不得他：碰不到後台（系統架構・規則 rule_member_no_admin）。
- member_auth 用在會員的 router（apps/members/apis.py 的 Router(auth=member_auth)）：沒登入的會員回 401；
  跟 django_auth 一樣檢查 CSRF（POST 要帶 X-CSRFToken）。request.auth 就是這位會員。
- 登入時換一個新的 session key（防 session fixation），記下密碼的指紋；老闆在後台重設密碼後指紋對不上，舊的登入就失效。
- 登入、登出的端點也在這裡（跟員工的登入在 apps/accounts 一樣，是骨架帶的、不屬於哪條功能），由 apps/members/apis.py 的 router 掛上去：
    POST /member/login   登入（不用登入）：Email、密碼；錯太多次先擋 15 分鐘（跟員工同一套）
    POST /member/logout  登出
"""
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


class MemberAuth(APIKeyCookie):
    """會員才打得到的端點：看 session 裡有沒有登入的會員（cookie 名照 SESSION_COOKIE_NAME）。"""
    param_name = settings.SESSION_COOKIE_NAME

    def authenticate(self, request, key):
        return current_member(request)


member_auth = MemberAuth()


# ── 登入、登出 ──
login_router = Router(tags=['member'], auth=member_auth)


class MemberLoginIn(Schema):
    email: str
    password: str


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

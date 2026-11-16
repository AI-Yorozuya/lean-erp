"""會員的 API（前台用）：註冊、登入、登出、看自己的資料。掛在 /api/v1/member（core/api.py）。

- POST /member/register  註冊（不用登入）：名字、Email、密碼；註冊好就登入（系統架構・功能 feature_member_account）
- POST /member/login、/member/logout  登入、登出：在 apps/members/auth.py（骨架帶的，不屬於哪條功能）
- GET  /member/me        我的資料（系統架構・功能 feature_member_account_view）：只回登入的這位會員自己的

門預設是關的：router 層掛 member_auth，之後加的端點沒寫 auth 就是「會員登入了才打得到」；
不用登入的只有註冊、登入兩支，各自用 auth=None 明講（系統架構裡用它們的頁和按鈕，roles 寫訪客）。
員工登入了也打不到這裡（他不是會員），會員也打不到員工的端點。
不寄驗證信；忘記密碼由老闆在後台重設（apps/members/staff_apis.py）。
"""
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from ninja import Router, Schema
from ninja.errors import HttpError

from apps.members.auth import login_member, login_router, member_auth
from apps.members.models import MemberAccount
from apps.members.schemas import MemberOut

router = Router(tags=['member'], auth=member_auth)
router.add_router('', login_router)   # 登入、登出（apps/members/auth.py，骨架帶的）


def clean_email(raw):
    email = (raw or '').strip().lower()
    try:
        validate_email(email)
    except ValidationError:
        raise HttpError(422, 'Email 的格式不對')
    return email


# 系統架構・功能 feature_member_account
class MemberRegisterIn(Schema):
    name: str
    email: str
    password: str


@router.post('/register', auth=None, response=MemberOut)
def member_register(request, data: MemberRegisterIn):
    name = (data.name or '').strip()
    if not name:
        raise HttpError(422, '名字要填')
    if len(name) > 50:
        raise HttpError(422, '名字最多 50 個字')
    email = clean_email(data.email)
    # 一個 Email 只能註冊一次（系統架構・規則 rule_member_register）：存小寫，大小寫不同也算同一個
    if MemberAccount.objects.filter(email=email).exists():
        raise HttpError(422, '這個 Email 已經註冊過了，直接登入')
    account = MemberAccount(name=name, email=email)
    # 密碼規則跟員工一樣（settings 的 AUTH_PASSWORD_VALIDATORS）：至少 8 個字、不能全是數字、不能是常見密碼
    try:
        validate_password(data.password, account)
    except ValidationError as e:
        raise HttpError(422, ' '.join(e.messages))
    account.set_password(data.password)
    try:
        with transaction.atomic():
            account.save()
    except IntegrityError:   # 兩個人同時用同一個 Email 註冊
        raise HttpError(422, '這個 Email 已經註冊過了，直接登入')
    login_member(request, account)
    return account


# 系統架構・功能 feature_member_account_view
@router.get('/me', response=MemberOut)
def member_me(request):
    # 只回登入的這位會員自己的資料（系統架構・規則 rule_member_own）：不收 id，問不到別人的
    return request.auth

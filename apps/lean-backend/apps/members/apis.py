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
router.add_router('', login_router)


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


# 公開：訪客用它註冊會員，還沒有帳號。
@router.post('/register', auth=None, response=MemberOut)
def member_register(request, data: MemberRegisterIn):
    name = (data.name or '').strip()
    if not name:
        raise HttpError(422, '名字要填')
    if len(name) > 50:
        raise HttpError(422, '名字最多 50 個字')
    email = clean_email(data.email)
    if MemberAccount.objects.filter(email=email).exists():
        raise HttpError(422, '這個 Email 已經註冊過了，直接登入')
    account = MemberAccount(name=name, email=email)
    try:
        validate_password(data.password, account)
    except ValidationError as e:
        raise HttpError(422, ' '.join(e.messages))
    account.set_password(data.password)
    try:
        with transaction.atomic():
            account.save()
    except IntegrityError:
        raise HttpError(422, '這個 Email 已經註冊過了，直接登入')
    login_member(request, account)
    return account


# 系統架構・功能 feature_member_account_view
@router.get('/me', response=MemberOut)
def member_me(request):
    return request.auth

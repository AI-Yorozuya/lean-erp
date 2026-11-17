from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token
from ninja import Router, Schema
from ninja.errors import HttpError
from ninja.security import django_auth

from apps.accounts import throttle
from apps.staff.permissions import role_of

router = Router(tags=['auth'], auth=django_auth)


class LoginIn(Schema):
    username: str
    password: str


class MeOut(Schema):
    username: str
    display_name: str
    role: str | None = None


# 公開：還沒登入的人要先拿到 csrftoken，才送得出登入。
@router.get('/csrf', auth=None)
def csrf(request):
    return {'csrftoken': get_token(request)}


# 公開：員工用它登入，登入前就要打得到。
@router.post('/login', auth=None)
def login_view(request, data: LoginIn):
    ip = throttle.client_ip(request)
    if throttle.is_locked(data.username, ip):
        raise HttpError(429, '登入失敗太多次，15 分鐘後再試')
    user = authenticate(request, username=data.username, password=data.password)
    if user is None:
        throttle.record_failure(data.username, ip)
        raise HttpError(401, '帳號或密碼不對')
    throttle.clear(data.username, ip)
    login(request, user)
    return {'ok': True, 'display_name': user.shown_name}


@router.post('/logout')
def logout_view(request):
    logout(request)
    return {'ok': True}


@router.get('/me', response=MeOut)
def me(request):
    return {'username': request.user.username, 'display_name': request.user.shown_name, 'role': role_of(request.user)}

from ninja.errors import HttpError

ADMIN = 'admin'


def role_of(user):
    if user.is_superuser and user.is_active:
        return ADMIN
    emp = getattr(user, 'employee', None)
    return emp.role if emp and emp.active else None


def require_role(request, *roles):
    role = role_of(request.user)
    if role != ADMIN and role not in roles:
        raise HttpError(403, '你的角色不能做這件事')

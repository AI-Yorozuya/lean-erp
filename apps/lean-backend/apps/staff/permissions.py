"""角色檢查：各自登入，只做得到自己角色的事（系統架構・規則 rule_employee_login）。

用法：在端點第一行 `require_role(request, Employee.Role.BOSS)`。
管理員（系統架構・角色 admin）＝ superuser 帳號，不是員工：什麼都做得到。員工的角色只有老闆、業務。上線時第一個帳號
（`manage.py createsuperuser`）就是它，用它開老闆的帳號。
其他沒有員工資料的帳號一律當沒有角色，什麼角色限定的事都做不了。
"""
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

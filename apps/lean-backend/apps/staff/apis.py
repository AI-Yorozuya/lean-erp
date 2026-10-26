"""員工 API（系統架構・功能 feature_employee：老闆維護員工名單和角色；離職、復職走 update_employee，是功能 feature_employee_leave）。

- GET   /employees            列表（搜尋名字或帳號、在職篩選、分頁）
- GET   /employees/{id}       一筆
- POST  /employees            新增（同時開登入帳號，老闆設初始密碼）
- PATCH /employees/{id}       改名字、角色；離職（active=false，帳號一起停用）、復職（active=true）
沒有刪除：走了就離職、不刪（規則 rule_employee_no_delete）。全部只有老闆能用（規則 rule_employee_roles）；不能把自己離職（rule_employee_leave_self）。
"""
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError
from ninja.security import django_auth

from apps.staff.models import Employee
from core.pagination import paginate
from apps.staff.permissions import require_role

router = Router(tags=['employees'], auth=django_auth)

# 系統架構・功能 feature_employee


class EmployeeOut(Schema):
    id: int
    name: str
    role: str
    role_label: str
    username: str
    active: bool

    @staticmethod
    def resolve_role_label(obj):
        return obj.get_role_display()

    @staticmethod
    def resolve_username(obj):
        return obj.user.username


class EmployeePage(Schema):
    items: list[EmployeeOut]
    count: int


class EmployeeCreate(Schema):
    name: str
    role: Employee.Role
    username: str
    password: str


class EmployeeUpdate(Schema):
    name: str | None = None
    role: Employee.Role | None = None
    active: bool | None = None


@router.get('', response=EmployeePage)
def list_employees(request, q: str = '', status: str = 'active', page: int = 1, page_size: int = 20):
    require_role(request, Employee.Role.BOSS)
    qs = Employee.objects.select_related('user')
    if status == 'active':
        qs = qs.filter(active=True)
    elif status == 'inactive':
        qs = qs.filter(active=False)
    q = q.strip()
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(user__username__icontains=q))
    return paginate(qs, page, page_size)   # 排序照 model 的 Meta.ordering：在職的在前


@router.get('/{int:emp_id}', response=EmployeeOut)
def get_employee(request, emp_id: int):
    require_role(request, Employee.Role.BOSS)
    return get_object_or_404(Employee.objects.select_related('user'), pk=emp_id)


@router.post('', response=EmployeeOut)
def create_employee(request, data: EmployeeCreate):
    require_role(request, Employee.Role.BOSS)
    name, username = data.name.strip(), data.username.strip()
    if not name:
        raise HttpError(422, '名字要填')
    if not username:
        raise HttpError(422, '帳號要填')
    User = get_user_model()
    if User.objects.filter(username=username).exists():
        raise HttpError(422, '這個帳號已經有人用了')
    # 密碼規則照 settings 的 AUTH_PASSWORD_VALIDATORS：至少 8 個字、不能全是數字、不能是常見密碼
    try:
        validate_password(data.password, User(username=username, display_name=name))
    except ValidationError as e:
        raise HttpError(422, ' '.join(e.messages))
    with transaction.atomic():
        user = User.objects.create_user(username=username, password=data.password, display_name=name)
        return Employee.objects.create(name=name, role=data.role, user=user)


# 系統架構・功能 feature_employee、feature_employee_leave
@router.patch('/{int:emp_id}', response=EmployeeOut)
def update_employee(request, emp_id: int, data: EmployeeUpdate):
    require_role(request, Employee.Role.BOSS)
    emp = get_object_or_404(Employee.objects.select_related('user'), pk=emp_id)
    if data.name is not None:
        if not data.name.strip():
            raise HttpError(422, '名字要填')
        emp.name = data.name.strip()
    if data.role is not None:
        emp.role = data.role
    if data.active is not None:
        if data.active is False and emp.user_id == request.user.id:
            raise HttpError(422, '不能把自己離職')
        emp.active = data.active
    emp.save()
    return emp

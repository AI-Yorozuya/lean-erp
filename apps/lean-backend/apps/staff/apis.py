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
from apps.staff.permissions import require_role
from core.pagination import paginate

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
    return paginate(qs, page, page_size)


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

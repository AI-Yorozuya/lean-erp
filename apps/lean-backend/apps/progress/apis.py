"""progress app 的 API（ninja Router）。

端點：
- GET  /progress    → 背景任務清單（最新在前、分頁）。一般人只看得到自己開的，老闆、管理員看全部。
- POST /progress/demo → 建一個 Job(PENDING)，派工給 worker，回 job 資料（含 id）。
- GET  /progress/{id} → 查這個 Job 現在的 status / progress / message（前端輪詢用）；看不到的回 404。

派工關鍵：`run_demo_job.delay(job.id)` 把任務丟進 redis 佇列「立刻回傳」，
不會卡住 HTTP request —— 實際執行由背景的 celery worker 處理。
派工放在 `transaction.on_commit` 裡：資料庫真的寫進去了才派，不會出現 worker 拿到一筆還沒存進去的 Job，
也不會因為派工失敗把已經存好的資料一起回滾。
"""
from django.db import transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.security import django_auth

from apps.progress.models import Job
from apps.progress.schemas import JobSchema
from apps.progress.tasks import run_demo_job
from apps.staff.models import Employee
from apps.staff.permissions import ADMIN, role_of
from core.pagination import paginate

# router 層掛 auth：這裡的每支端點都要登入（規矩見 apps/accounts/apis.py）。
router = Router(tags=['progress'], auth=django_auth)

# 看得到全部任務的角色；其他人只看得到自己按的（排程跑的沒有人按，只有這兩種角色看得到）。
SEE_ALL = (ADMIN, Employee.Role.BOSS)


class JobPage(Schema):
    items: list[JobSchema]
    count: int


def visible_jobs(user):
    qs = Job.objects.order_by('-id')
    return qs if role_of(user) in SEE_ALL else qs.filter(created_by=user)


@router.get('', response=JobPage)
def list_jobs(request, page: int = 1, page_size: int = 50):
    """背景任務清單（最新在前）。前端只要有 RUNNING 就每 2 秒輪詢這支。"""
    return paginate(visible_jobs(request.user), page, page_size)


@router.post('/demo', response=JobSchema)
def start_demo_job(request):
    """建一個示範任務並派工。"""
    job = Job.objects.create(name='示範任務', created_by=request.user)   # 預設 PENDING
    transaction.on_commit(lambda: run_demo_job.delay(job.id))           # 存進去了才派，馬上回
    return job


@router.get('/{int:job_id}', response=JobSchema)
def get_job(request, job_id: int):
    """查任務進度（前端每秒輪詢這支）。"""
    return get_object_or_404(visible_jobs(request.user), pk=job_id)

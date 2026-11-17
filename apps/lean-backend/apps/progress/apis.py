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

router = Router(tags=['progress'], auth=django_auth)

SEE_ALL = (ADMIN, Employee.Role.BOSS)


class JobPage(Schema):
    items: list[JobSchema]
    count: int


def visible_jobs(user):
    qs = Job.objects.order_by('-id')
    return qs if role_of(user) in SEE_ALL else qs.filter(created_by=user)


@router.get('', response=JobPage)
def list_jobs(request, page: int = 1, page_size: int = 50):
    return paginate(visible_jobs(request.user), page, page_size)


@router.post('/demo', response=JobSchema)
def start_demo_job(request):
    job = Job.objects.create(name='示範任務', created_by=request.user)
    transaction.on_commit(lambda: run_demo_job.delay(job.id))
    return job


@router.get('/{int:job_id}', response=JobSchema)
def get_job(request, job_id: int):
    return get_object_or_404(visible_jobs(request.user), pk=job_id)

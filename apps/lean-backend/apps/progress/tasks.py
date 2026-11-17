import time

from celery import shared_task

from apps.progress.models import Job


@shared_task
def run_demo_job(job_id=None):
    job = Job.for_task(job_id, '示範任務')
    try:
        job.mark_running()
        for percent in range(0, 101, 10):
            time.sleep(0.5)
            job.set_progress(percent, message=f'處理中… {percent}%')
        job.mark_success('示範任務完成')
    except Exception as exc:
        job.mark_failed(exc)
        raise

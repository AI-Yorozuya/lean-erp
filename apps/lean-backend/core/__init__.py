# 外部限制：Celery 要在 Django 啟動時就載入，@shared_task 才會用到這個 app（https://docs.celeryq.dev/en/stable/django/first-steps-with-django.html）
from core.celery import app as celery_app

__all__ = ('celery_app',)

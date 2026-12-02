from django.conf import settings
from django.db import models
from django.utils import timezone

from apps._common.models import TimeStampedModel


# 資料：背景任務
class Job(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = 'PENDING', '排隊中'
        RUNNING = 'RUNNING', '執行中'
        SUCCESS = 'SUCCESS', '完成'
        FAILED = 'FAILED', '失敗'

    class Trigger(models.TextChoices):
        MANUAL = 'manual', '手動'
        SCHEDULE = 'schedule', '排程'

    name = models.CharField(max_length=100)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    trigger = models.CharField(max_length=10, choices=Trigger.choices, default=Trigger.MANUAL)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    progress = models.IntegerField(default=0)
    message = models.TextField(blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f'Job#{self.pk} {self.name} [{self.status}] {self.progress}%'

    @property
    def elapsed_seconds(self):
        if self.started_at and self.completed_at:
            return round((self.completed_at - self.started_at).total_seconds(), 2)
        return None

    @classmethod
    def for_task(cls, job_id, name):
        if job_id is not None:
            return cls.objects.get(pk=job_id)
        return cls.objects.create(name=name, trigger=cls.Trigger.SCHEDULE)

    def mark_running(self):
        self.status = self.Status.RUNNING
        self.progress = 0
        self.started_at = timezone.now()
        self.save(update_fields=['status', 'progress', 'started_at', 'updated_at'])

    def set_progress(self, percent, message=''):
        self.progress = max(0, min(100, int(percent)))
        if message:
            self.message = message
        self.save(update_fields=['progress', 'message', 'updated_at'])

    def mark_success(self, message='完成'):
        self.status = self.Status.SUCCESS
        self.progress = 100
        self.message = message
        self.completed_at = timezone.now()
        self.save(update_fields=['status', 'progress', 'message', 'completed_at', 'updated_at'])

    def mark_failed(self, message):
        self.status = self.Status.FAILED
        self.message = str(message)
        self.completed_at = timezone.now()
        self.save(update_fields=['status', 'message', 'completed_at', 'updated_at'])

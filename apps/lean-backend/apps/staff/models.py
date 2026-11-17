from django.conf import settings
from django.db import models

from apps._common.models import TimeStampedModel


# 系統架構・資料 employee
class Employee(TimeStampedModel):
    class Role(models.TextChoices):
        BOSS = 'boss', '老闆'
        SALES = 'sales', '業務'

    name = models.CharField('名字', max_length=50)
    role = models.CharField('角色', max_length=10, choices=Role.choices)
    active = models.BooleanField('在職', default=True)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='employee')

    class Meta:
        ordering = ['-active', 'id']

    def save(self, *args, **kwargs):
        self.user.is_active = self.active
        self.user.display_name = self.name
        self.user.save(update_fields=['is_active', 'display_name'])
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name}（{self.get_role_display()}）'

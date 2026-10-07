"""員工（系統架構・資料 employee）：名字、角色、帳號、在職。

一位員工接著一個登入帳號（accounts.User）。名字、角色、在職是公司的資料；帳號、密碼是登入的事，
分開放，改一邊不用動另一邊（系統架構・AI 定的 rule_employee_account）。
離職改成不在職、不刪（系統架構・規則 rule_staff_login）：同時把帳號停用，登不進來，但以前的紀錄還找得到人。
"""
from django.conf import settings
from django.db import models

from apps._common.models import TimeStampedModel


class Employee(TimeStampedModel):
    class Role(models.TextChoices):
        BOSS = 'boss', '老闆'
        SALES = 'sales', '業務'
        ACCOUNTANT = 'accountant', '會計'

    name = models.CharField('名字', max_length=50)
    role = models.CharField('角色', max_length=10, choices=Role.choices)
    active = models.BooleanField('在職', default=True)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='employee')

    class Meta:
        ordering = ['-active', 'id']

    def save(self, *args, **kwargs):
        # 在職跟登入綁在一起：不在職＝帳號停用；名字也是登入後右上角顯示的名字。
        self.user.is_active = self.active
        self.user.display_name = self.name
        self.user.save(update_fields=['is_active', 'display_name'])
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name}（{self.get_role_display()}）'

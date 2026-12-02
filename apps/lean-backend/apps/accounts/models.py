from django.contrib.auth.models import AbstractUser
from django.db import models


# 資料：登入帳號
class User(AbstractUser):
    display_name = models.CharField('顯示名稱', max_length=50, blank=True, default='')

    @property
    def shown_name(self) -> str:
        return self.display_name or self.username

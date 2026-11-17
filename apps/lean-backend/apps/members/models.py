from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils.crypto import salted_hmac

from apps._common.models import TimeStampedModel


# 系統架構・資料 member_account
class MemberAccount(TimeStampedModel):
    name = models.CharField('名字', max_length=50)
    email = models.EmailField('Email', max_length=254, unique=True)
    password = models.CharField('密碼', max_length=128)

    class Meta:
        ordering = ['-created_at', '-id']

    def set_password(self, raw):
        self.password = make_password(raw)

    def check_password(self, raw):
        return check_password(raw, self.password)

    def session_hash(self):
        return salted_hmac('member-session', self.password).hexdigest()

    def __str__(self):
        return f'{self.name}（{self.email}）'

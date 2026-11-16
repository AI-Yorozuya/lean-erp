"""會員帳號（系統架構・資料 member_account）：會員（系統外的角色，前台的客人）在前台註冊的帳號。名字、Email、密碼、註冊時間。

會員跟員工是兩種人，帳號分開兩張表（系統架構・工程做法 rule_member_account）：員工是 accounts.User（加 staff.Employee），
會員是這張 MemberAccount。會員登入只記在 session 的 member_id，不是 Django 的登入，所以會員碰不到員工的端點、進不了後台。
密碼跟員工一樣用 Django 的雜湊存，不存明文。
這裡只放登入要的；生意上的客人資料（電話、地址、訂單）是各套系統自己的資料，要用時引用這一筆。
"""
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils.crypto import salted_hmac

from apps._common.models import TimeStampedModel


# 系統架構・資料 member_account
class MemberAccount(TimeStampedModel):
    name = models.CharField('名字', max_length=50)
    email = models.EmailField('Email', max_length=254, unique=True)   # 存小寫：大小寫不同也是同一個 Email
    password = models.CharField('密碼', max_length=128)

    class Meta:
        ordering = ['-created_at', '-id']

    def set_password(self, raw):
        self.password = make_password(raw)

    def check_password(self, raw):
        return check_password(raw, self.password)

    def session_hash(self):
        """登入時記進 session；密碼一換它就變，舊的登入對不上就失效（系統架構・規則 rule_member_reset_logout）。"""
        return salted_hmac('member-session', self.password).hexdigest()

    def __str__(self):
        return f'{self.name}（{self.email}）'

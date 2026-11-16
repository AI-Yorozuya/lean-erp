"""會員帳號回給前台的樣子（登入、註冊、我的資料共用）。"""
from django.utils import timezone
from ninja import Schema


class MemberOut(Schema):
    name: str
    email: str
    created_at: str   # 註冊時間，台北時間（2026-11-16T15:20:00+08:00）

    @staticmethod
    def resolve_created_at(obj):
        return timezone.localtime(obj.created_at).isoformat(timespec='seconds')

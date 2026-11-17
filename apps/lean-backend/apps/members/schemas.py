from django.utils import timezone
from ninja import Schema


class MemberOut(Schema):
    name: str
    email: str
    created_at: str

    @staticmethod
    def resolve_created_at(obj):
        return timezone.localtime(obj.created_at).isoformat(timespec='seconds')

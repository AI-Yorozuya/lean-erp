"""塞示範帳號讓系統一開就能登入（紅線：零真實資料——全是編的）。可重跑，不重複建。

員工（後台登入）和會員帳號（前台登入，系統架構・資料 member_account）各幾個；Email 都用 example.com（保留給範例的網域，寄不到任何人）。
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.members.models import MemberAccount
from apps.staff.models import Employee

# 員工（系統架構・資料 employee）：帳號、名字、角色。密碼只給本機示範用：帳號 + 1234。
DEMO = [
    ('boss', '王老闆', Employee.Role.BOSS),
    ('xiaomei', '小美', Employee.Role.SALES),
    ('xiaochen', '小陳', Employee.Role.SALES),
]
# 會員帳號（系統架構・資料 member_account）：Email、名字。密碼只給本機示範用：@ 前面那段 + 1234
DEMO_MEMBERS = [
    ('aming@example.com', '阿明'),
    ('xiaohua@example.com', '小花'),
]


class Command(BaseCommand):
    help = '假資料：管理員＋老闆、兩個業務、兩個會員（可重跑，不重複建）'

    def handle(self, *args, **options):
        User = get_user_model()
        # 管理員（系統架構・角色 admin）：superuser，不是員工。正式環境由人用 createsuperuser 建。
        if not User.objects.filter(username='admin').exists():
            User.objects.create_superuser(username='admin', password='admin1234', display_name='管理員')
            self.stdout.write('建了管理員：admin / admin1234')
        for username, name, role in DEMO:
            if User.objects.filter(username=username).exists():
                continue
            user = User.objects.create_user(username=username, password=f'{username}1234')
            Employee.objects.create(name=name, role=role, user=user)
            self.stdout.write(f'建了 {name}：{username} / {username}1234')
        for email, name in DEMO_MEMBERS:
            if MemberAccount.objects.filter(email=email).exists():
                continue
            account = MemberAccount(name=name, email=email)
            account.set_password(email.split('@')[0] + '1234')
            account.save()
            self.stdout.write(f'建了會員 {name}：{email} / {email.split("@")[0]}1234')
        self.stdout.write(self.style.SUCCESS('seed 完成'))

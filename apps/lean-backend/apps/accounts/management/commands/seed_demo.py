"""塞示範帳號讓系統一開就能登入（紅線：零真實資料——全是編的）。可重跑，不重複建。"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.staff.models import Employee

# 三個角色各一位（老闆、業務、會計）。密碼只給本機示範用。
DEMO = [
    ('boss', '陳老闆', Employee.Role.BOSS),
    ('sales', '林業務', Employee.Role.SALES),
    ('accountant', '王會計', Employee.Role.ACCOUNTANT),
]


class Command(BaseCommand):
    help = '假資料：管理員＋老闆、業務、會計各一位（可重跑，不重複建）'

    def handle(self, *args, **options):
        User = get_user_model()
        # 管理員：superuser，不是員工。正式環境由人用 createsuperuser 建。
        if not User.objects.filter(username='admin').exists():
            User.objects.create_superuser(username='admin', password='admin1234', display_name='管理員')
            self.stdout.write('建了管理員：admin / admin1234')
        for username, name, role in DEMO:
            if User.objects.filter(username=username).exists():
                continue
            user = User.objects.create_user(username=username, password=f'{username}1234')
            Employee.objects.create(name=name, role=role, user=user)
            self.stdout.write(f'建了 {name}：{username} / {username}1234')
        self.stdout.write(self.style.SUCCESS('seed 完成'))

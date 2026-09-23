"""塞一個示範帳號讓系統一開就能登入（紅線：零真實資料——全是編的）。"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = '假資料：dev 帳號（可重跑，不重複建）'

    def handle(self, *args, **options):
        User = get_user_model()
        if not User.objects.filter(username='dev').exists():
            User.objects.create_user(username='dev', password='dev1234', display_name='示範帳號')
            self.stdout.write('建了帳號 dev / dev1234')
        self.stdout.write(self.style.SUCCESS('seed 完成'))

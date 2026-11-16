"""E2E 跑之前：資料庫清空，重灌同一份種子資料（seed_demo）。每一支 E2E 都從同一份資料開始，不互相干擾。

只在 DEBUG（本機）跑得動；正式環境（DEBUG=False）一律拒絕，不會清任何東西。
E2E 的 globalSetup（apps/lean-admin/e2e/global-setup.js）每次跑之前自己叫它：
    docker compose -f infra/docker-compose.local.yml exec -T backend uv run python manage.py e2e_reset
"""
import io

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = 'E2E 用：清空資料庫、重灌種子資料（只在 DEBUG）'

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError('e2e_reset 只在本機（DEBUG=True）跑：它會清空整個資料庫')
        call_command('flush', interactive=False, verbosity=0)
        call_command('seed_demo', stdout=io.StringIO())
        self.stdout.write(self.style.SUCCESS('資料重設成種子資料'))

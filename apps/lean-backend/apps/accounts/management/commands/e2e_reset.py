"""E2E 跑之前：資料庫清空，重灌同一份種子資料（seed_demo）。每一支 E2E 都從同一份資料開始，不互相干擾。

只清 E2E 那一套的資料庫（infra/docker-compose.e2e.yml），三道門都要過才動手：
  1. DEBUG=True：正式環境（DEBUG=False）一律拒絕。
  2. LEAN_E2E=1：只有 E2E 那一套的後端設它；學員自己本機開發那一套沒設，自己建的資料不會被清掉。
  3. 資料庫的名字是 _e2e 結尾（lean_stack_e2e）：環境變數設錯了，也清不到別的資料庫。
每一支 E2E 開始前 e2e/base.js 自己叫它：
    docker compose -f infra/docker-compose.e2e.yml exec -T backend uv run python manage.py e2e_reset
"""
import io

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import connection


class Command(BaseCommand):
    help = 'E2E 用：清空 E2E 那一套的資料庫、重灌種子資料（只在 DEBUG、LEAN_E2E=1、資料庫名 _e2e 結尾）'

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError('e2e_reset 只在本機（DEBUG=True）跑：它會清空整個資料庫')
        if not settings.LEAN_E2E:
            raise CommandError('e2e_reset 只在 E2E 那一套跑（infra/docker-compose.e2e.yml 設了 LEAN_E2E=1）：'
                               '這一套是你本機開發用的，資料不清。跑 E2E：cd e2e && npm run e2e')
        name = str(connection.settings_dict.get('NAME') or '')
        if not name.endswith('_e2e'):
            raise CommandError(f'e2e_reset 只清名字 _e2e 結尾的資料庫，現在連的是 {name}：不清')
        call_command('flush', interactive=False, verbosity=0)
        call_command('seed_demo', stdout=io.StringIO())
        self.stdout.write(self.style.SUCCESS(f'資料重設成種子資料（{name}）'))

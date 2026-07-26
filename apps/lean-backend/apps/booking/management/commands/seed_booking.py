"""seed_booking：把老闆的班表灌進去（智能萬事屋：兩位顧問，週一～五，30 分一格）。

規則來源：INTENT.md「開放時段」那節。
**不灌假預約**——預約由客人在預約頁真的約一筆產生（同 seed_demo 的立場：
真的走一遍 loop，才會踩到鐵則）。

冪等：已有班表就整個跳過，可以安全每次開機跑。
班表要改（加人、改時間）→ 改下面的常數再 `--reset`，或直接在後台開關。
"""
from datetime import time

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.booking.models import AvailabilityRule

# 顧問名單（＝AvailabilityRule.resource）。
CONSULTANTS = ['徐培然', '沈福岳']

# 每天兩段（中間午休 12:00–14:00），週一～週五。
SEGMENTS = [(time(10, 0), time(12, 0)), (time(14, 0), time(18, 0))]
WEEKDAYS = [0, 1, 2, 3, 4]   # 0=週一 … 4=週五（六日不開）
SLOT_MINUTES = 30


class Command(BaseCommand):
    help = '灌入預約班表（兩位顧問 × 週一～五 × 10:00-12:00/14:00-18:00 × 30 分）。冪等。'

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true', help='先清掉現有班表再灌（不動預約單）')

    @transaction.atomic
    def handle(self, *args, **options):
        if options['reset']:
            deleted, _ = AvailabilityRule.objects.all().delete()
            self.stdout.write(f'清掉舊班表 {deleted} 條。')
        elif AvailabilityRule.objects.exists():
            self.stdout.write('已有班表，seed_booking 跳過（冪等）。')
            return

        created = 0
        for consultant in CONSULTANTS:
            for weekday in WEEKDAYS:
                for start_time, end_time in SEGMENTS:
                    AvailabilityRule.objects.create(
                        resource=consultant,
                        weekday=weekday,
                        start_time=start_time,
                        end_time=end_time,
                        slot_minutes=SLOT_MINUTES,
                    )
                    created += 1
        per_day = sum(
            int((end.hour * 60 + end.minute - start.hour * 60 - start.minute) / SLOT_MINUTES)
            for start, end in SEGMENTS
        )
        self.stdout.write(self.style.SUCCESS(
            f'班表建好：{len(CONSULTANTS)} 位顧問 × 週一～五，每人每天 {per_day} 格（{created} 條規則）。'
        ))

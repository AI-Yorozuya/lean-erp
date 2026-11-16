"""寄件匣：系統往外送的每一則（LINE 訊息、信……）都記一筆。

本機和測試環境（settings.OUTBOX_ONLY，預設跟 DEBUG 一樣）只記在這裡、不真的送出去，
E2E 看這裡有沒有那一則，就知道「客人都知道寄了」這種靠外部服務的結果有沒有做到。
正式環境真的送，也記一筆：送出去沒有（sent）、沒送成的原因（error）。
"""
from django.db import models

from apps._common.models import TimeStampedModel


class OutboxMessage(TimeStampedModel):
    system = models.CharField('外部系統', max_length=50)          # 系統架構 system.external 的 id，例 ext_line
    to = models.CharField('送給誰', max_length=200)               # LINE 的 user id、email……
    subject = models.CharField('標題', max_length=200, blank=True)
    body = models.TextField('內容')
    sent = models.BooleanField('真的送出去了', default=False)      # 本機、測試環境一律 False
    error = models.TextField('沒送成的原因', blank=True)

    class Meta:
        ordering = ['-id']

    def __str__(self):
        return f'{self.system} → {self.to}：{self.body[:30]}'

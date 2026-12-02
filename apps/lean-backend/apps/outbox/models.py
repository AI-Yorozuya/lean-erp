from django.db import models

from apps._common.models import TimeStampedModel


# 資料：寄件匣
class OutboxMessage(TimeStampedModel):
    system = models.CharField('外部系統', max_length=50)
    to = models.CharField('送給誰', max_length=200)
    subject = models.CharField('標題', max_length=200, blank=True)
    body = models.TextField('內容')
    sent = models.BooleanField('真的送出去了', default=False)
    error = models.TextField('沒送成的原因', blank=True)

    class Meta:
        ordering = ['-id']

    def __str__(self):
        return f'{self.system} → {self.to}：{self.body[:30]}'

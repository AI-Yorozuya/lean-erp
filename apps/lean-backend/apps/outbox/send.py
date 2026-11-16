"""系統往外送東西（LINE、寄信……）一律呼叫 send()，不要在功能裡直接打外部服務。

    from apps.outbox.send import send
    send('ext_line', customer.line_id, f'你的訂單 {order.no} 寄出了', deliver=lambda: line.push(customer.line_id, ...))

- 本機、測試環境（settings.OUTBOX_ONLY=True，預設跟 DEBUG 一樣）：只記進寄件匣，不呼叫 deliver，不真的送。
- 正式環境：先記一筆，再呼叫 deliver() 真的送；送成了標 sent，送不成記下原因、把錯丟回去，
  不通時怎麼辦由呼叫的功能照系統架構 external 的 down 處理。
- 真的送到外部的那一段（deliver）E2E 驗不到：上線後自己試一次。
"""
from django.conf import settings

from apps.outbox.models import OutboxMessage


def send(system, to, body, *, deliver, subject=''):
    msg = OutboxMessage.objects.create(system=system, to=to, subject=subject, body=body)
    if settings.OUTBOX_ONLY:
        return msg
    try:
        deliver()
    except Exception as e:
        msg.error = str(e)[:1000]
        msg.save(update_fields=['error', 'updated_at'])
        raise
    msg.sent = True
    msg.save(update_fields=['sent', 'updated_at'])
    return msg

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

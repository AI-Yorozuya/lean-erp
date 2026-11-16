"""寄件匣：本機、測試環境只記不送；正式環境真的送、記下送成沒；API 只給老闆、管理員看。"""
from unittest import skipUnless

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.outbox.models import OutboxMessage
from apps.outbox.send import send
from apps.staff.models import Employee


class SendTests(TestCase):
    @override_settings(OUTBOX_ONLY=True)
    def test_outbox_only_records_and_does_not_deliver(self):
        called = []
        msg = send('ext_line', 'U123', '你的訂單寄出了', deliver=lambda: called.append(1))
        self.assertEqual(called, [])
        self.assertFalse(msg.sent)
        self.assertEqual(OutboxMessage.objects.get().body, '你的訂單寄出了')

    @override_settings(OUTBOX_ONLY=False)
    def test_real_send_delivers_and_marks_sent(self):
        called = []
        msg = send('ext_mail', 'a@example.com', '內容', subject='標題', deliver=lambda: called.append(1))
        self.assertEqual(called, [1])
        msg.refresh_from_db()
        self.assertTrue(msg.sent)

    @override_settings(OUTBOX_ONLY=False)
    def test_real_send_failure_is_recorded_and_raised(self):
        def boom():
            raise ConnectionError('LINE 不通')
        with self.assertRaises(ConnectionError):
            send('ext_line', 'U123', '內容', deliver=boom)
        msg = OutboxMessage.objects.get()
        self.assertFalse(msg.sent)
        self.assertIn('LINE 不通', msg.error)


@skipUnless(settings.OUTBOX_ONLY, '寄件匣的 API 只在 OUTBOX_ONLY 掛上去（core/api.py）')
class ApiTests(TestCase):
    def setUp(self):
        User = get_user_model()
        boss = User.objects.create_user(username='b', password='pw-12345678')
        Employee.objects.create(name='老闆', role=Employee.Role.BOSS, user=boss)
        sales = User.objects.create_user(username='s', password='pw-12345678')
        Employee.objects.create(name='業務', role=Employee.Role.SALES, user=sales)
        self.boss, self.sales = boss, sales
        OutboxMessage.objects.create(system='ext_line', to='U1', body='一')
        OutboxMessage.objects.create(system='ext_mail', to='a@example.com', body='二')

    def test_boss_sees_filtered(self):
        self.client.force_login(self.boss)
        r = self.client.get('/api/v1/outbox', {'to': 'U1'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual([m['body'] for m in r.json()], ['一'])

    def test_sales_cannot(self):
        self.client.force_login(self.sales)
        self.assertEqual(self.client.get('/api/v1/outbox').status_code, 403)

    def test_anonymous_cannot(self):
        self.assertEqual(self.client.get('/api/v1/outbox').status_code, 401)

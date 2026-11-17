import io
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection
from django.test import TestCase, TransactionTestCase, override_settings

from apps.accounts import throttle

LOCMEM = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'login-throttle-tests'}}


class LoginTests(TestCase):
    def setUp(self):
        get_user_model().objects.create_user(username='dev', password='dev1234', display_name='示範帳號')

    def test_wrong_password_is_401(self):
        r = self.client.post('/api/v1/auth/login', {'username': 'dev', 'password': 'nope'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 401)

    def test_login_then_me(self):
        r = self.client.post('/api/v1/auth/login', {'username': 'dev', 'password': 'dev1234'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['display_name'], '示範帳號')
        me = self.client.get('/api/v1/auth/me')
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()['username'], 'dev')

    def test_me_requires_login(self):
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code, 401)


@override_settings(CACHES=LOCMEM)
class LoginThrottleTests(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        get_user_model().objects.create_user(username='dev', password='dev1234')

    def login(self, password, ip='10.0.0.1'):
        return self.client.post('/api/v1/auth/login', {'username': 'dev', 'password': password},
                                content_type='application/json', REMOTE_ADDR=ip)

    def test_locked_after_five_failures(self):
        for _ in range(throttle.MAX_PER_IP):
            self.assertEqual(self.login('nope').status_code, 401)
        self.assertEqual(self.login('dev1234').status_code, 429)

    def test_other_ip_not_locked_by_per_ip_limit(self):
        for _ in range(throttle.MAX_PER_IP):
            self.login('nope', ip='10.0.0.1')
        self.assertEqual(self.login('dev1234', ip='10.0.0.2').status_code, 200)

    def test_per_user_limit_across_ips(self):
        for i in range(throttle.MAX_PER_USER):
            self.login('nope', ip=f'10.0.1.{i}')
        self.assertEqual(self.login('dev1234', ip='10.0.2.1').status_code, 429)

    def test_success_resets_count(self):
        for _ in range(throttle.MAX_PER_IP - 1):
            self.login('nope')
        self.assertEqual(self.login('dev1234').status_code, 200)
        self.client.post('/api/v1/auth/logout')
        for _ in range(throttle.MAX_PER_IP - 1):
            self.assertEqual(self.login('nope').status_code, 401)


class E2EResetTests(TransactionTestCase):
    def setUp(self):
        get_user_model().objects.create_user(username='keep', password='pw-12345678')

    def assert_refused(self, **settings):
        with override_settings(**settings), self.assertRaises(CommandError):
            call_command('e2e_reset')
        self.assertTrue(get_user_model().objects.filter(username='keep').exists())

    def test_refuses_without_debug(self):
        with patch.dict(connection.settings_dict, {'NAME': 'lean_stack_e2e'}):
            self.assert_refused(DEBUG=False, LEAN_E2E=True)

    def test_refuses_on_local_dev_stack(self):
        with patch.dict(connection.settings_dict, {'NAME': 'lean_stack_e2e'}):
            self.assert_refused(DEBUG=True, LEAN_E2E=False)

    def test_refuses_other_database(self):
        with patch.dict(connection.settings_dict, {'NAME': 'lean_stack'}):
            self.assert_refused(DEBUG=True, LEAN_E2E=True)

    def test_resets_to_seed(self):
        User = get_user_model()
        with override_settings(DEBUG=True, LEAN_E2E=True), patch.dict(connection.settings_dict, {'NAME': 'lean_stack_e2e'}):
            call_command('e2e_reset', stdout=io.StringIO())
        self.assertFalse(User.objects.filter(username='keep').exists())
        self.assertTrue(User.objects.filter(username='boss').exists())
        self.assertTrue(User.objects.filter(username='admin', is_superuser=True).exists())

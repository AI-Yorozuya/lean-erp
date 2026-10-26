"""登入的三條路：錯密碼 401、對密碼 200、登入後 /me 認得你。"""
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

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
    """錯 5 次先擋 15 分鐘，連對的密碼也不放行；登入成功次數歸零。"""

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

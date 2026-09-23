"""登入的三條路：錯密碼 401、對密碼 200、登入後 /me 認得你。"""
from django.contrib.auth import get_user_model
from django.test import TestCase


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

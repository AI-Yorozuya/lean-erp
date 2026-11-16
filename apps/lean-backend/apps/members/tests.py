"""會員的規則有同名測試守著（系統架構・規則 rule_member_register、rule_member_login、rule_member_own、rule_member_no_admin、
rule_member_roles、rule_member_account、rule_member_reset、rule_member_reset_logout）。"""
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings

from apps.members.models import MemberAccount
from apps.staff.models import Employee

PW = 'demo-pass-1234'
LOCMEM = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'member-tests'}}


def make_member(name, email, password=PW):
    m = MemberAccount(name=name, email=email)
    m.set_password(password)
    m.save()
    return m


def make_employee(name, role, username):
    user = get_user_model().objects.create_user(username=username, password=PW)
    return Employee.objects.create(name=name, role=role, user=user)


def post(client, url, data):
    return client.post(url, data, content_type='application/json')


@override_settings(CACHES=LOCMEM)
class MemberRuleTests(TestCase):
    def setUp(self):
        cache.clear()
        self.aming = make_member('阿明', 'aming@example.com')
        self.xiaohua = make_member('小花', 'xiaohua@example.com')
        self.boss = make_employee('王老闆', Employee.Role.BOSS, 'boss')
        self.sales = make_employee('小美', Employee.Role.SALES, 'xiaomei')

    def member_login(self, client, email, password=PW):
        return post(client, '/api/v1/member/login', {'email': email, 'password': password}).status_code

    def staff_login(self, client, username):
        return post(client, '/api/v1/auth/login', {'username': username, 'password': PW}).status_code

    def test_rule_member_register(self):
        """訪客用名字、Email、密碼註冊，註冊好就登入；一個 Email 只能註冊一次（大小寫不同也算同一個）。"""
        r = post(self.client, '/api/v1/member/register', {'name': '小林', 'email': 'Xiaolin@Example.com', 'password': 'xiaolin-pass-1234'})
        self.assertEqual(r.status_code, 200)
        me = self.client.get('/api/v1/member/me').json()
        self.assertEqual((me['name'], me['email']), ('小林', 'xiaolin@example.com'))
        other = Client()
        r = post(other, '/api/v1/member/register', {'name': '冒名', 'email': 'XIAOLIN@example.com', 'password': 'another-pass-1234'})
        self.assertEqual(r.status_code, 422)
        self.assertIn('已經註冊過了', r.json()['detail'])
        self.assertEqual(MemberAccount.objects.filter(email='xiaolin@example.com').count(), 1)

    def test_register_checks_input(self):
        bad = [({'name': '', 'email': 'a@example.com', 'password': 'good-pass-1234'}, '名字要填'),
               ({'name': '小林', 'email': 'not-an-email', 'password': 'good-pass-1234'}, 'Email 的格式不對'),
               ({'name': '小林', 'email': 'b@example.com', 'password': '1234'}, None)]
        for data, msg in bad:
            r = post(Client(), '/api/v1/member/register', data)
            self.assertEqual(r.status_code, 422, data)
            if msg:
                self.assertIn(msg, r.json()['detail'])
        self.assertFalse(MemberAccount.objects.filter(email__in=['a@example.com', 'b@example.com']).exists())

    def test_rule_member_login(self):
        """會員用註冊的 Email 和密碼登入；密碼不對登不進來。登出後就不是登入的會員。"""
        self.assertEqual(self.member_login(self.client, 'aming@example.com', 'wrong-pass'), 401)
        self.assertEqual(self.client.get('/api/v1/member/me').status_code, 401)
        self.assertEqual(self.member_login(self.client, 'AMING@example.com'), 200)
        self.assertEqual(self.client.get('/api/v1/member/me').json()['name'], '阿明')
        self.assertEqual(self.client.post('/api/v1/member/logout').status_code, 200)
        self.assertEqual(self.client.get('/api/v1/member/me').status_code, 401)

    def test_rule_member_own(self):
        """會員只看得到自己的資料：我的資料只回登入的這位，問不到別人的，也拿不到會員名單。"""
        self.member_login(self.client, 'xiaohua@example.com')
        me = self.client.get('/api/v1/member/me').json()
        self.assertEqual(me['email'], 'xiaohua@example.com')
        self.assertNotIn('aming@example.com', str(me))
        self.assertEqual(self.client.get('/api/v1/member/me', {'id': self.aming.id}).json()['email'], 'xiaohua@example.com')
        self.assertEqual(self.client.get('/api/v1/members').status_code, 401)

    def test_rule_member_no_admin(self):
        """會員登入了也進不了後台：後台的「我是誰」、員工、會員名單、背景任務都當他沒登入。"""
        self.member_login(self.client, 'aming@example.com')
        for url in ['/api/v1/auth/me', '/api/v1/employees', '/api/v1/members', '/api/v1/progress']:
            self.assertEqual(self.client.get(url).status_code, 401, url)
        self.assertEqual(post(self.client, f'/api/v1/members/{self.xiaohua.id}/password', {'password': 'taken-over-1234'}).status_code, 401)

    def test_rule_member_roles(self):
        """會員名單、重設密碼只有老闆做得到；業務看不到。"""
        self.staff_login(self.client, 'xiaomei')
        self.assertEqual(self.client.get('/api/v1/members').status_code, 403)
        self.assertEqual(post(self.client, f'/api/v1/members/{self.aming.id}/password', {'password': 'new-pass-5678'}).status_code, 403)
        self.client.post('/api/v1/auth/logout')
        self.staff_login(self.client, 'boss')
        r = self.client.get('/api/v1/members', {'q': '阿明'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual([m['email'] for m in r.json()['items']], ['aming@example.com'])
        self.assertNotIn('password', r.json()['items'][0])
        self.assertEqual(post(self.client, f'/api/v1/members/{self.aming.id}/password', {'password': 'new-pass-5678'}).status_code, 200)

    def test_rule_member_account(self):
        """會員和員工分開兩種人：註冊會員不會多一個員工帳號；員工登入了也不是會員。"""
        users_before = get_user_model().objects.count()
        post(Client(), '/api/v1/member/register', {'name': '小林', 'email': 'xiaolin@example.com', 'password': 'xiaolin-pass-1234'})
        self.assertEqual(get_user_model().objects.count(), users_before)
        self.staff_login(self.client, 'boss')
        self.assertEqual(self.client.get('/api/v1/member/me').status_code, 401)
        # 員工的帳號密碼拿去前台登入，也登不進來
        self.assertEqual(self.member_login(Client(), 'boss', PW), 401)

    def test_rule_member_reset(self):
        """會員忘記密碼，老闆在後台幫他設一個新的：新密碼登得進來，舊的登不進來。"""
        self.staff_login(self.client, 'boss')
        r = post(self.client, f'/api/v1/members/{self.aming.id}/password', {'password': 'new-pass-5678'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.member_login(Client(), 'aming@example.com', PW), 401)
        self.assertEqual(self.member_login(Client(), 'aming@example.com', 'new-pass-5678'), 200)
        # 新密碼一樣照密碼規則
        self.assertEqual(post(self.client, f'/api/v1/members/{self.aming.id}/password', {'password': '1234'}).status_code, 422)

    def test_rule_member_reset_logout(self):
        """老闆重設密碼後，會員原本的登入失效，要用新密碼重新登入。"""
        member = Client()
        self.member_login(member, 'aming@example.com')
        self.assertEqual(member.get('/api/v1/member/me').status_code, 200)
        self.staff_login(self.client, 'boss')
        post(self.client, f'/api/v1/members/{self.aming.id}/password', {'password': 'new-pass-5678'})
        self.assertEqual(member.get('/api/v1/member/me').status_code, 401)
        # 別的會員的登入不受影響
        other = Client()
        self.member_login(other, 'xiaohua@example.com')
        self.assertEqual(other.get('/api/v1/member/me').status_code, 200)

    def test_member_post_needs_csrf(self):
        """會員的 POST（登出）跟員工一樣要帶 CSRF token：別的網站不能替會員送出。"""
        c = Client(enforce_csrf_checks=True)
        token = c.get('/api/v1/auth/csrf').json()['csrftoken']
        self.assertEqual(c.post('/api/v1/member/login', {'email': 'aming@example.com', 'password': PW}, content_type='application/json').status_code, 200)
        self.assertEqual(c.post('/api/v1/member/logout').status_code, 403)
        self.assertEqual(c.post('/api/v1/member/logout', HTTP_X_CSRFTOKEN=token).status_code, 200)

    def test_login_throttle(self):
        """登入錯太多次先擋 15 分鐘（跟員工同一套）。"""
        for _ in range(5):
            self.member_login(self.client, 'aming@example.com', 'wrong-pass')
        self.assertEqual(self.member_login(self.client, 'aming@example.com'), 429)

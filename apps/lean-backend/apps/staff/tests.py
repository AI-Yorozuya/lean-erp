"""員工的規則有同名測試守著（系統架構・規則 rule_employee_login、rule_employee_no_delete、rule_employee_roles、rule_employee_account、rule_employee_leave_self）。"""
from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.staff.models import Employee

PW = 'demo-pass-1234'


def make(name, role, username, active=True):
    user = get_user_model().objects.create_user(username=username, password=PW)
    return Employee.objects.create(name=name, role=role, user=user, active=active)


class EmployeeLoginRuleTests(TestCase):
    def setUp(self):
        self.boss = make('王老闆', Employee.Role.BOSS, 'boss')
        self.sales = make('小美', Employee.Role.SALES, 'xiaomei')
        self.other = make('小陳', Employee.Role.SALES, 'xiaochen')

    def login(self, username):
        r = self.client.post('/api/v1/auth/login', {'username': username, 'password': PW}, content_type='application/json')
        return r.status_code

    def test_rule_employee_login(self):
        """老闆、業務各用自己的帳號登入，只做得到自己角色的事。"""
        # 1. 各自登入，系統認得是誰、什麼角色
        self.assertEqual(self.login('xiaomei'), 200)
        me = self.client.get('/api/v1/auth/me').json()
        self.assertEqual((me['display_name'], me['role']), ('小美', 'sales'))
        # 2. 業務碰不到老闆才做得到的事（員工名單）
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        # 3. 老闆登入，做得到
        self.assertEqual(self.login('boss'), 200)
        me = self.client.get('/api/v1/auth/me').json()
        self.assertEqual(me['role'], 'boss')
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 200)

    def test_rule_employee_no_delete(self):
        """員工不刪：走了就離職，名單裡還在、登不進來；沒有刪除這個動作。"""
        # 1. 老闆讓小陳離職 → 登不進來，但名單裡還在
        self.assertEqual(self.login('boss'), 200)
        r = self.client.patch(f'/api/v1/employees/{self.other.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.client.post('/api/v1/auth/logout')
        self.assertEqual(self.login('xiaochen'), 401)
        self.assertTrue(Employee.objects.filter(pk=self.other.id, active=False).exists())
        # 2. 沒有刪除這個動作
        self.login('boss')
        self.assertEqual(self.client.delete(f'/api/v1/employees/{self.other.id}').status_code, 405)

    def test_rule_employee_roles(self):
        """員工名單只有老闆看得到、改得到；業務看不到。"""
        self.login('xiaomei')
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.boss.id}').status_code, 403)
        self.assertEqual(self.client.post('/api/v1/employees', {'name': '小林', 'role': 'sales', 'username': 'xiaolin', 'password': 'xiaolin-1234'}, content_type='application/json').status_code, 403)
        self.assertEqual(self.client.patch(f'/api/v1/employees/{self.other.id}', {'name': '改名'}, content_type='application/json').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        self.login('boss')
        self.assertEqual(self.client.get('/api/v1/employees').json()['count'], 3)
        # 角色只有老闆、業務（系統架構・角色），沒有別的選項
        self.assertEqual(self.client.post('/api/v1/employees', {'name': '小林', 'role': 'accountant', 'username': 'xiaolin', 'password': 'xiaolin-1234'}, content_type='application/json').status_code, 422)


class EmployeeApiTests(TestCase):
    def setUp(self):
        self.boss = make('王老闆', Employee.Role.BOSS, 'boss')
        self.client.post('/api/v1/auth/login', {'username': 'boss', 'password': PW}, content_type='application/json')

    def test_create_then_new_employee_can_login(self):
        r = self.client.post('/api/v1/employees', {'name': '小林', 'role': 'sales', 'username': 'xiaolin', 'password': 'xiaolin-1234'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['role_label'], '業務')
        self.client.post('/api/v1/auth/logout')
        r = self.client.post('/api/v1/auth/login', {'username': 'xiaolin', 'password': 'xiaolin-1234'}, content_type='application/json')
        self.assertEqual(r.status_code, 200)

    def test_rule_employee_account(self):
        """員工和登入帳號分兩筆，新增員工一起開帳號；離職帳號一起停用，復職再打開。"""
        r = self.client.post('/api/v1/employees', {'name': '小林', 'role': 'sales', 'username': 'xiaolin', 'password': 'xiaolin-1234'},
                             content_type='application/json')
        emp = Employee.objects.select_related('user').get(pk=r.json()['id'])
        self.assertEqual((emp.name, emp.user.username, emp.user.is_active), ('小林', 'xiaolin', True))
        self.client.patch(f'/api/v1/employees/{emp.id}', {'active': False}, content_type='application/json')
        emp.user.refresh_from_db()
        self.assertFalse(emp.user.is_active)
        self.client.patch(f'/api/v1/employees/{emp.id}', {'active': True}, content_type='application/json')
        emp.user.refresh_from_db()
        self.assertTrue(emp.user.is_active)

    def test_duplicate_username_rejected(self):
        r = self.client.post('/api/v1/employees', {'name': '同名', 'role': 'sales', 'username': 'boss', 'password': 'whatever-123'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 422)

    def test_rule_employee_leave_self(self):
        """不能把自己離職。"""
        r = self.client.patch(f'/api/v1/employees/{self.boss.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 422)

    def test_search_and_status_filter(self):
        make('小美', Employee.Role.SALES, 'xiaomei')
        make('離職的', Employee.Role.SALES, 'gone', active=False)
        self.assertEqual(self.client.get('/api/v1/employees?q=美').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=inactive').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=all').json()['count'], 3)


class AdminTests(TestCase):
    """管理員（系統架構・角色 admin）：superuser，不是員工，什麼都做得到；一般帳號沒員工資料就沒有角色。"""

    def setUp(self):
        get_user_model().objects.create_superuser(username='admin', password=PW, display_name='管理員')
        self.client.post('/api/v1/auth/login', {'username': 'admin', 'password': PW}, content_type='application/json')

    def test_admin_opens_first_boss(self):
        self.assertEqual(self.client.get('/api/v1/auth/me').json()['role'], 'admin')
        r = self.client.post('/api/v1/employees', {'name': '王老闆', 'role': 'boss', 'username': 'boss', 'password': 'boss-pass-1234'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 200)
        # 管理員不是員工，不在名單裡
        self.assertEqual(self.client.get('/api/v1/employees?status=all').json()['count'], 1)

    def test_plain_account_has_no_role(self):
        get_user_model().objects.create_user(username='plain', password=PW)
        self.client.post('/api/v1/auth/logout')
        self.client.post('/api/v1/auth/login', {'username': 'plain', 'password': PW}, content_type='application/json')
        self.assertIsNone(self.client.get('/api/v1/auth/me').json()['role'])
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)

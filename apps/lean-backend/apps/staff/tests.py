"""員工的規則有同名測試守著（系統架構・規則 rule_staff_login）。"""
from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.staff.models import Employee

PW = 'demo-pass-1234'


def make(name, role, username, active=True):
    user = get_user_model().objects.create_user(username=username, password=PW)
    return Employee.objects.create(name=name, role=role, user=user, active=active)


class StaffLoginRuleTests(TestCase):
    def setUp(self):
        self.boss = make('陳老闆', Employee.Role.BOSS, 'boss')
        self.sales = make('林業務', Employee.Role.SALES, 'sales')
        self.accountant = make('王會計', Employee.Role.ACCOUNTANT, 'accountant')

    def login(self, username):
        r = self.client.post('/api/v1/auth/login', {'username': username, 'password': PW}, content_type='application/json')
        return r.status_code

    def test_rule_staff_login(self):
        """各自登入，只做得到自己角色的事；離職改成不在職、不刪。"""
        # 1. 各自登入，系統認得是誰、什麼角色
        self.assertEqual(self.login('sales'), 200)
        me = self.client.get('/api/v1/auth/me').json()
        self.assertEqual((me['display_name'], me['role']), ('林業務', 'sales'))
        # 2. 業務、會計碰不到員工名單
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        self.assertEqual(self.login('accountant'), 200)
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        # 3. 老闆把會計改成不在職 → 登不進來，但名單裡還在
        self.assertEqual(self.login('boss'), 200)
        r = self.client.patch(f'/api/v1/employees/{self.accountant.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.client.post('/api/v1/auth/logout')
        self.assertEqual(self.login('accountant'), 401)
        self.assertTrue(Employee.objects.filter(pk=self.accountant.id, active=False).exists())
        # 4. 沒有刪除這個動作
        self.login('boss')
        self.assertEqual(self.client.delete(f'/api/v1/employees/{self.accountant.id}').status_code, 405)


class EmployeeApiTests(TestCase):
    def setUp(self):
        self.boss = make('陳老闆', Employee.Role.BOSS, 'boss')
        self.client.post('/api/v1/auth/login', {'username': 'boss', 'password': PW}, content_type='application/json')

    def test_create_then_new_employee_can_login(self):
        r = self.client.post('/api/v1/employees', {'name': '王小美', 'role': 'accountant', 'username': 'xiaomei', 'password': 'xiaomei-1234'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['role_label'], '會計')
        self.client.post('/api/v1/auth/logout')
        r = self.client.post('/api/v1/auth/login', {'username': 'xiaomei', 'password': 'xiaomei-1234'}, content_type='application/json')
        self.assertEqual(r.status_code, 200)

    def test_rule_employee_account(self):
        """員工和登入帳號分兩筆，新增員工一起開帳號；不在職帳號一起停用，復職再打開。"""
        r = self.client.post('/api/v1/employees', {'name': '王小美', 'role': 'sales', 'username': 'xiaomei', 'password': 'xiaomei-1234'},
                             content_type='application/json')
        emp = Employee.objects.select_related('user').get(pk=r.json()['id'])
        self.assertEqual((emp.name, emp.user.username, emp.user.is_active), ('王小美', 'xiaomei', True))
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

    def test_boss_cannot_deactivate_self(self):
        r = self.client.patch(f'/api/v1/employees/{self.boss.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 422)

    def test_search_and_status_filter(self):
        make('林業務', Employee.Role.SALES, 'sales')
        make('離職的', Employee.Role.SALES, 'gone', active=False)
        self.assertEqual(self.client.get('/api/v1/employees?q=林').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=inactive').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=all').json()['count'], 3)


class AdminTests(TestCase):
    """管理員（系統架構・角色 admin）：superuser，不是員工，什麼都做得到；一般帳號沒員工資料就沒有角色。"""

    def setUp(self):
        get_user_model().objects.create_superuser(username='admin', password=PW, display_name='管理員')
        self.client.post('/api/v1/auth/login', {'username': 'admin', 'password': PW}, content_type='application/json')

    def test_admin_opens_first_boss(self):
        self.assertEqual(self.client.get('/api/v1/auth/me').json()['role'], 'admin')
        r = self.client.post('/api/v1/employees', {'name': '陳老闆', 'role': 'boss', 'username': 'boss', 'password': 'boss-pass-1234'},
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

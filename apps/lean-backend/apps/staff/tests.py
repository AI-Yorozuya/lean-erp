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

    def test_each_employee_uses_own_account(self):
        self.assertEqual(self.login('xiaomei'), 200)
        me = self.client.get('/api/v1/auth/me').json()
        self.assertEqual((me['display_name'], me['role']), ('小美', 'sales'))
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        self.assertEqual(self.login('boss'), 200)
        me = self.client.get('/api/v1/auth/me').json()
        self.assertEqual(me['role'], 'boss')
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 200)

    def test_employee_leaves_not_deleted(self):
        self.assertEqual(self.login('boss'), 200)
        r = self.client.patch(f'/api/v1/employees/{self.other.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.client.post('/api/v1/auth/logout')
        self.assertEqual(self.login('xiaochen'), 401)
        self.assertTrue(Employee.objects.filter(pk=self.other.id, active=False).exists())
        self.login('boss')
        self.assertEqual(self.client.delete(f'/api/v1/employees/{self.other.id}').status_code, 405)

    def test_only_boss_manages_employees(self):
        self.login('xiaomei')
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.boss.id}').status_code, 403)
        self.assertEqual(self.client.post('/api/v1/employees', {'name': '小林', 'role': 'sales', 'username': 'xiaolin', 'password': 'xiaolin-1234'}, content_type='application/json').status_code, 403)
        self.assertEqual(self.client.patch(f'/api/v1/employees/{self.other.id}', {'name': '改名'}, content_type='application/json').status_code, 403)
        self.client.post('/api/v1/auth/logout')
        self.login('boss')
        self.assertEqual(self.client.get('/api/v1/employees').json()['count'], 3)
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

    def test_leave_disables_login_account(self):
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

    def test_cannot_leave_self(self):
        r = self.client.patch(f'/api/v1/employees/{self.boss.id}', {'active': False}, content_type='application/json')
        self.assertEqual(r.status_code, 422)

    def test_search_and_status_filter(self):
        make('小美', Employee.Role.SALES, 'xiaomei')
        make('離職的', Employee.Role.SALES, 'gone', active=False)
        self.assertEqual(self.client.get('/api/v1/employees?q=美').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=inactive').json()['count'], 1)
        self.assertEqual(self.client.get('/api/v1/employees?status=all').json()['count'], 3)


class AdminTests(TestCase):
    def setUp(self):
        get_user_model().objects.create_superuser(username='admin', password=PW, display_name='管理員')
        self.client.post('/api/v1/auth/login', {'username': 'admin', 'password': PW}, content_type='application/json')

    def test_admin_opens_first_boss(self):
        self.assertEqual(self.client.get('/api/v1/auth/me').json()['role'], 'admin')
        r = self.client.post('/api/v1/employees', {'name': '王老闆', 'role': 'boss', 'username': 'boss', 'password': 'boss-pass-1234'},
                             content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.get('/api/v1/employees?status=all').json()['count'], 1)

    def test_plain_account_has_no_role(self):
        get_user_model().objects.create_user(username='plain', password=PW)
        self.client.post('/api/v1/auth/logout')
        self.client.post('/api/v1/auth/login', {'username': 'plain', 'password': PW}, content_type='application/json')
        self.assertIsNone(self.client.get('/api/v1/auth/me').json()['role'])
        self.assertEqual(self.client.get('/api/v1/employees').status_code, 403)

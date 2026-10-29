"""背景任務：清單要登入才看得到；Job 的狀態轉換由 model 自己守；排程表每一筆都指到真的任務。"""
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase

from core.celery import app as celery_app

from apps.progress.models import Job
from apps.staff.models import Employee


class JobModelTests(TestCase):
    def test_lifecycle(self):
        job = Job.objects.create(name='示範任務')
        self.assertEqual(job.status, Job.Status.PENDING)
        job.mark_running()
        job.set_progress(150, message='超過也夾回 100')
        self.assertEqual(job.progress, 100)
        job.mark_success('完成')
        self.assertEqual(job.status, Job.Status.SUCCESS)
        self.assertIsNotNone(job.elapsed_seconds)

    def test_failed_keeps_reason(self):
        job = Job.objects.create(name='會失敗')
        job.mark_running()
        job.mark_failed(RuntimeError('boom'))
        self.assertEqual(job.status, Job.Status.FAILED)
        self.assertEqual(job.message, 'boom')


class JobApiTests(TestCase):
    def test_list_requires_login(self):
        self.assertEqual(self.client.get('/api/v1/progress').status_code, 401)

    def test_list_after_login(self):
        user = get_user_model().objects.create_user(username='dev', password='dev1234')
        self.client.login(username='dev', password='dev1234')
        Job.objects.create(name='示範任務', created_by=user)
        r = self.client.get('/api/v1/progress')
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()['count'], r.json()['items'][0]['name']), (1, '示範任務'))

    def test_only_own_jobs_unless_boss(self):
        """一般人只看得到自己按的任務；老闆看全部，排程跑的（沒有人按）也看得到。"""
        User = get_user_model()
        mei = User.objects.create_user(username='mei', password='pw-mei-123')
        chen = User.objects.create_user(username='chen', password='pw-chen-123')
        boss = User.objects.create_user(username='boss', password='pw-boss-123')
        Employee.objects.create(name='小美', role=Employee.Role.SALES, user=mei)
        Employee.objects.create(name='小陳', role=Employee.Role.SALES, user=chen)
        Employee.objects.create(name='老闆', role=Employee.Role.BOSS, user=boss)
        mine = Job.objects.create(name='小美的', created_by=mei)
        theirs = Job.objects.create(name='小陳的', created_by=chen)
        Job.objects.create(name='排程的', trigger=Job.Trigger.SCHEDULE)

        self.client.login(username='mei', password='pw-mei-123')
        self.assertEqual([j['name'] for j in self.client.get('/api/v1/progress').json()['items']], ['小美的'])
        self.assertEqual(self.client.get(f'/api/v1/progress/{mine.id}').status_code, 200)
        self.assertEqual(self.client.get(f'/api/v1/progress/{theirs.id}').status_code, 404)

        self.client.login(username='boss', password='pw-boss-123')
        self.assertEqual(self.client.get('/api/v1/progress').json()['count'], 3)

    def test_pagination_is_capped(self):
        """前端傳再大的 page_size，一頁最多 100 筆。"""
        get_user_model().objects.create_superuser(username='admin', password='pw-admin-123')
        self.client.login(username='admin', password='pw-admin-123')
        Job.objects.bulk_create([Job(name=f'任務{i}') for i in range(105)])
        r = self.client.get('/api/v1/progress?page_size=100000').json()
        self.assertEqual((r['count'], len(r['items'])), (105, 100))

    def test_demo_job_records_who_started_it(self):
        user = get_user_model().objects.create_user(username='dev', password='dev1234')
        self.client.login(username='dev', password='dev1234')
        with mock.patch('apps.progress.apis.run_demo_job.delay'):
            r = self.client.post('/api/v1/progress/demo')
        self.assertEqual(Job.objects.get(pk=r.json()['id']).created_by, user)


class ScheduleTests(TestCase):
    def test_schedule_points_to_real_tasks(self):
        """排程表打錯任務名稱，beat 到點才會炸；這裡先擋。"""
        celery_app.loader.import_default_modules()
        for name, entry in settings.CELERY_BEAT_SCHEDULE.items():
            self.assertIn(entry['task'], celery_app.tasks, f'排程「{name}」指到不存在的任務')

    def test_scheduled_run_opens_its_own_job(self):
        """排程叫的任務沒有 job_id：自己開一筆、標成排程，背景任務頁看得到。"""
        from apps.progress.tasks import run_demo_job

        with mock.patch('apps.progress.tasks.time.sleep'):
            run_demo_job()
        job = Job.objects.get()
        self.assertEqual((job.trigger, job.status), (Job.Trigger.SCHEDULE, Job.Status.SUCCESS))

    def test_button_run_is_manual(self):
        job = Job.objects.create(name='示範任務')
        self.assertEqual(Job.for_task(job.id, '示範任務'), job)
        self.assertEqual(job.trigger, Job.Trigger.MANUAL)

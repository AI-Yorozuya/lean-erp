"""背景任務：清單要登入才看得到；Job 的狀態轉換由 model 自己守。"""
from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.progress.models import Job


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
        get_user_model().objects.create_user(username='dev', password='dev1234')
        self.client.login(username='dev', password='dev1234')
        Job.objects.create(name='示範任務')
        r = self.client.get('/api/v1/progress')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()[0]['name'], '示範任務')

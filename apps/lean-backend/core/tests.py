"""正式設定缺東西就不啟動：忘了設 SECRET_KEY / ALLOWED_HOSTS / bucket 不能靜默上線。

settings 只在 process 啟動時讀一次，所以每個情境開一個子 process 跑 `manage.py check`。
"""
import os
import subprocess
import sys
from pathlib import Path

from django.test import SimpleTestCase

BASE_DIR = Path(__file__).resolve().parent.parent

PROD_OK = {
    'DEBUG': 'False',
    'DJANGO_SECRET_KEY': 'a-real-random-key-for-tests-only-0123456789',
    'ALLOWED_HOSTS': 'example.com',
    'USE_S3': 'False',
}


def run_check(**overrides):
    env = {**os.environ, **PROD_OK, **overrides}
    return subprocess.run(
        [sys.executable, 'manage.py', 'check'],
        cwd=BASE_DIR, env=env, capture_output=True, text=True,
    )


class ProdSettingsFailLoudTests(SimpleTestCase):
    def test_complete_prod_settings_start(self):
        r = run_check()
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_missing_secret_key_refuses_to_start(self):
        r = run_check(DJANGO_SECRET_KEY='')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('DJANGO_SECRET_KEY', r.stderr)

    def test_dev_default_secret_key_refuses_to_start(self):
        r = run_check(DJANGO_SECRET_KEY='dev-only-insecure-change-me')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('DJANGO_SECRET_KEY', r.stderr)

    def test_example_placeholder_secret_key_refuses_to_start(self):
        r = run_check(DJANGO_SECRET_KEY='CHANGE-ME-to-a-long-random-string')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('DJANGO_SECRET_KEY', r.stderr)

    def test_empty_allowed_hosts_refuses_to_start(self):
        r = run_check(ALLOWED_HOSTS='')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('ALLOWED_HOSTS', r.stderr)

    def test_s3_without_bucket_refuses_to_start(self):
        r = run_check(USE_S3='True', AWS_STORAGE_BUCKET_NAME='')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('AWS_STORAGE_BUCKET_NAME', r.stderr)

    def test_debug_mode_keeps_dev_defaults(self):
        r = run_check(DEBUG='True', DJANGO_SECRET_KEY='dev-only-insecure-change-me', ALLOWED_HOSTS='')
        self.assertEqual(r.returncode, 0, r.stderr)


class HttpsSettingsTests(SimpleTestCase):
    """綁了網域才把 cookie 鎖在 HTTPS；用 IP 試跑（純 HTTP）時不能鎖，不然登不進去。"""

    def flags(self, **overrides):
        code = 'from django.conf import settings as s; print(s.SESSION_COOKIE_SECURE, s.CSRF_COOKIE_SECURE, getattr(s, "CSRF_TRUSTED_ORIGINS", []))'
        env = {**os.environ, **PROD_OK, **overrides, 'DJANGO_SETTINGS_MODULE': 'core.settings'}
        r = subprocess.run([sys.executable, '-c', f'import django; django.setup(); {code}'],
                           cwd=BASE_DIR, env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip()

    def test_domain_turns_on_secure_cookies(self):
        self.assertEqual(self.flags(SITE_ADDRESS='erp.example.com'), "True True ['https://erp.example.com']")

    def test_no_domain_keeps_http_working(self):
        self.assertEqual(self.flags(SITE_ADDRESS=''), 'False False []')

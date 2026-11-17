import os
from pathlib import Path

import environ
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

APPS_DIR = BASE_DIR / 'apps'
os.sys.path.insert(0, str(APPS_DIR))

env = environ.Env(
    DEBUG=(bool, False),
)
environ.Env.read_env(os.path.join(BASE_DIR, '.env'))

DEV_SECRET_KEY = 'dev-only-insecure-change-me'
SECRET_KEY = env('DJANGO_SECRET_KEY', default=DEV_SECRET_KEY)

DEBUG = env('DEBUG')

OUTBOX_ONLY = env.bool('OUTBOX_ONLY', default=DEBUG)

LEAN_E2E = env.bool('LEAN_E2E', default=False)

if not DEBUG and (SECRET_KEY in ('', DEV_SECRET_KEY) or SECRET_KEY.lower().startswith('change-me')):
    raise ImproperlyConfigured(
        'DEBUG=False 但 DJANGO_SECRET_KEY 沒設（或還是預設值）。'
        '正式環境由 `./ops env init` 在伺服器上產生。'
        '本機開發要的是 DEBUG=True：`cp .env.example .env`（docker compose 已經幫你設好）。'
    )

if DEBUG:
    ALLOWED_HOSTS = ['*']
    CORS_ALLOW_ALL_ORIGINS = True
else:
    ALLOWED_HOSTS = env.list('ALLOWED_HOSTS', default=[])
    if not ALLOWED_HOSTS:
        raise ImproperlyConfigured(
            'DEBUG=False 但 ALLOWED_HOSTS 是空的——所有請求都會回 400。'
            '填你連進來用的網域或 IP（逗號分隔），本機試跑填 localhost。'
        )
    CORS_ALLOW_ALL_ORIGINS = False
    CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[])

SITE_ADDRESS = env('SITE_ADDRESS', default='').strip()
HTTPS = bool(SITE_ADDRESS) and not SITE_ADDRESS.startswith(':') and not DEBUG
if HTTPS:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    CSRF_TRUSTED_ORIGINS = [f'https://{SITE_ADDRESS}']

INSTALLED_APPS = [
    'django.contrib.contenttypes',
    'django.contrib.auth',
    'django.contrib.sessions',
    'corsheaders',
    'apps._common',
    'apps.health',
    'apps.accounts',
    'apps.progress',
    'apps.staff',
    'apps.outbox',
    'apps.members',
]

AUTH_USER_MODEL = 'accounts.User'

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

SESSION_COOKIE_AGE = 7 * 24 * 60 * 60

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    # 外部限制：CorsMiddleware 要排在 CommonMiddleware 前面，不然 CommonMiddleware 直接回的回應不會帶 CORS 標頭（https://github.com/adamchainz/django-cors-headers）
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = []

WSGI_APPLICATION = 'core.wsgi.application'
ASGI_APPLICATION = 'core.asgi.application'

DATABASES = {
    'default': env.db('DATABASE_URL', default='postgres://postgres:postgres@localhost:5432/lean_stack'),
}

DATABASES['default']['CONN_HEALTH_CHECKS'] = True
if env.bool('DB_POOL', default=True):
    DATABASES['default'].setdefault('OPTIONS', {})['pool'] = {
        'min_size': env.int('DB_POOL_MIN', default=2),
        'max_size': env.int('DB_POOL_MAX', default=4),
        'timeout': 10,
    }

CELERY_BROKER_URL = env('CELERY_BROKER_URL', default='redis://localhost:6379/0')
CELERY_RESULT_BACKEND = env('CELERY_RESULT_BACKEND', default=CELERY_BROKER_URL)
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = 'Asia/Taipei'

CELERY_BEAT_SCHEDULE = {}

CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': env('CACHE_URL', default=CELERY_BROKER_URL.rsplit('/', 1)[0] + '/1'),
    }
}

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'filters': {'mask_secrets': {'()': 'apps._common.logging.SensitiveDataFilter'}},
    'formatters': {'plain': {'format': '{asctime} {levelname} {name} {message}', 'style': '{'}},
    'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'plain', 'filters': ['mask_secrets']}},
    'root': {'handlers': ['console'], 'level': 'INFO'},
    'loggers': {'django.db.backends': {'level': 'WARNING'}},
}

LANGUAGE_CODE = 'zh-hant'
TIME_ZONE = 'Asia/Taipei'
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'static'

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

USE_S3 = env.bool('USE_S3', default=False)

if USE_S3:
    AWS_STORAGE_BUCKET_NAME = env('AWS_STORAGE_BUCKET_NAME', default='')
    if not AWS_STORAGE_BUCKET_NAME:
        raise ImproperlyConfigured(
            'USE_S3=True 但 AWS_STORAGE_BUCKET_NAME 沒填。'
            '填 `terraform output media_bucket_name` 的值，或把 USE_S3 改回 False。'
        )
    AWS_S3_REGION_NAME = env('AWS_S3_REGION_NAME', default='ap-northeast-1')
    AWS_DEFAULT_ACL = None
    AWS_QUERYSTRING_AUTH = True
    STORAGES = {
        'default': {'BACKEND': 'storages.backends.s3.S3Storage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    }
else:
    STORAGES = {
        'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    }

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

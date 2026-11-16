"""
lean-stack 的 Django 設定。

教學版精簡：沿用 top-erp 的慣例（django-environ 讀環境變數、apps/ 放各 app），
但砍掉所有正式環境才需要的東西（Redis / Celery / S3 / JWT...），
只留「能跑起來」的最小集合。
"""
import os
from pathlib import Path

import environ
from django.core.exceptions import ImproperlyConfigured

# 專案根目錄（manage.py 所在的那一層）。BASE_DIR / 'xxx' 可組出絕對路徑。
BASE_DIR = Path(__file__).resolve().parent.parent

# 讓 import 能直接寫 `apps.health`，而不用 `backend.apps.health`。
# 沿用 top-erp：把 apps/ 也加進 sys.path。
APPS_DIR = BASE_DIR / 'apps'
os.sys.path.insert(0, str(APPS_DIR))

# ---- 環境變數 -------------------------------------------------------------
# django-environ：型別安全地讀 .env / 系統環境變數。
# DEBUG 預設 False（正式環境安全優先）。
env = environ.Env(
    DEBUG=(bool, False),
)
# 本機開發時讀 backend/.env（docker 裡用 env_file 注入，這行讀不到也沒關係）。
environ.Env.read_env(os.path.join(BASE_DIR, '.env'))

# 本機開發用的 fallback key（公開在 repo 裡，誰都看得到）。
DEV_SECRET_KEY = 'dev-only-insecure-change-me'
SECRET_KEY = env('DJANGO_SECRET_KEY', default=DEV_SECRET_KEY)

DEBUG = env('DEBUG')

# 寄件匣（apps/outbox）：往外送的 LINE、信只記進寄件匣、不真的送。本機預設開（跟 DEBUG 一樣）；
# 測試環境（DEBUG=False 但不能真的送給客人）設 OUTBOX_ONLY=True；正式環境不設，才真的送。
OUTBOX_ONLY = env.bool('OUTBOX_ONLY', default=DEBUG)

# E2E 那一套（infra/docker-compose.e2e.yml）的後端才設 LEAN_E2E=1：manage.py e2e_reset 看到它才肯清資料庫。
# 本機開發那一套、正式環境都不設，學員自己建的資料不會被 E2E 清掉。
LEAN_E2E = env.bool('LEAN_E2E', default=False)

# 正式環境（DEBUG=False）缺必要設定 → 直接報錯不啟動，不要靜默用公開的預設值上線。
# 錯誤訊息寫給「看 log 的人或 AI」：缺什麼、去哪設。
if not DEBUG and (SECRET_KEY in ('', DEV_SECRET_KEY) or SECRET_KEY.lower().startswith('change-me')):
    raise ImproperlyConfigured(
        'DEBUG=False 但 DJANGO_SECRET_KEY 沒設（或還是預設值）。'
        '正式環境由 `./ops env init` 在伺服器上產生。'
        '本機開發要的是 DEBUG=True：`cp .env.example .env`（docker compose 已經幫你設好）。'
    )

# ---- CORS / Hosts ---------------------------------------------------------
# 開發時全開方便；正式環境才從環境變數讀白名單。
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
    # 例如 http://localhost:5174（Vite dev server）。
    CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[])

# ---- HTTPS（綁了網域才開）--------------------------------------------------
# SITE_ADDRESS 是 `./ops domain` 寫進 infra/.env.prod 的網域；Caddy 拿它申請憑證。
# 有網域＝走 HTTPS：cookie 只在 HTTPS 送（被偷聽也拿不到 session）、Caddy 轉來的 https 要認得、
# CSRF 只信自己的網域。沒網域（剛開機、用 IP 試跑，純 HTTP）不能開，不然 cookie 送不出去、登不進去。
SITE_ADDRESS = env('SITE_ADDRESS', default='').strip()
HTTPS = bool(SITE_ADDRESS) and not SITE_ADDRESS.startswith(':') and not DEBUG
if HTTPS:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    CSRF_TRUSTED_ORIGINS = [f'https://{SITE_ADDRESS}']

# ---- Apps -----------------------------------------------------------------
INSTALLED_APPS = [
    'django.contrib.contenttypes',
    'django.contrib.auth',
    'django.contrib.sessions',   # 登入用 session——登入後每個動作都記得到誰在操作
    'corsheaders',
    # 自己的 app
    'apps._common',  # 共用：抽象 model（TimeStampedModel）等
    'apps.health',
    'apps.accounts',   # 使用者：登入／登出／我是誰
    'apps.progress',   # 背景任務：worker 在背景跑、前端輪詢看進度
    'apps.staff',      # 員工：名字、角色、在職（系統架構・資料 employee）
    'apps.outbox',     # 寄件匣：往外送的 LINE、信都記一筆；本機、測試環境只記不送
    'apps.members',    # 會員帳號：前台註冊、登入的客人，跟員工分開（系統架構・資料 member_account）
]

# 自訂 User（帳號／密碼雜湊／顯示名稱）——起手就換，事後換是 Django 最痛的手術。
AUTH_USER_MODEL = 'accounts.User'

# 密碼規則（老闆開員工帳號時檢查，apps/staff/apis.py）：至少 8 個字、不能全是數字、不能是常見密碼。
# 「不能跟帳號太像」那條不開：帳號、初始密碼都是老闆開的，擋了只會讓人寫在紙上。
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# 登入 session 放多久：7 天（每天開的後台，一週登入一次；Django 預設兩週）。
SESSION_COOKIE_AGE = 7 * 24 * 60 * 60

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'corsheaders.middleware.CorsMiddleware',  # 要放在 CommonMiddleware 之前
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = []

WSGI_APPLICATION = 'core.wsgi.application'
ASGI_APPLICATION = 'core.asgi.application'

# ---- 資料庫 ---------------------------------------------------------------
# 用 DATABASE_URL 一行搞定（django-environ 的 db_url 解析）。
# 格式：postgres://USER:PASSWORD@HOST:PORT/DBNAME
DATABASES = {
    'default': env.db('DATABASE_URL', default='postgres://postgres:postgres@localhost:5432/lean_stack'),
}

# ---- 連線池（psycopg3）---------------------------------------------------
# 不開池的話 CONN_MAX_AGE=0（Django 預設）＝每個 request 開一條新連線、用完就關。
# 本機實測 GET /products（400 筆、並發 4）：162 req/s、中位 23.2 ms
#                              → 開池後：333 req/s、中位 11.1 ms。
# localhost 沒有網路來回、沒有 TLS，已經是建連線最便宜的情況；正式環境只會差更多。
#
# ⚠ 不要改用 CONN_MAX_AGE 來省這筆。我們跑的是 ASGI（entrypoint.sh：dev 是 uvicorn、
# prod 是 gunicorn + UvicornWorker，兩邊都吃 core.asgi）：
#   - DB 連線存在 thread-local（django/utils/connection.py 的 Local(thread_critical=True)）
#   - 但 ASGIHandler.__call__ 每個 request 都包一層 asgiref 的 ThreadSensitiveContext，
#     它結束時會 shutdown 自己的 executor —— 等於每個 request 跑在一條新的 thread
#   - CONN_MAX_AGE > 0 時 close_old_connections 不會關掉還沒到期的連線，thread 卻已經
#     死了 → 連線變孤兒，只能等 60 秒到期，期間一路堆積
# 本機實測（才 1 個 worker、並發 8）：連線數衝到 98，撞上 postgres max_connections，
# 240 筆請求裡 25 筆變成 500 "sorry, too many clients already"。WSGI 沒這問題，因為
# 同一條 thread 會回來重用連線 —— 所以這是 ASGI 專屬的坑，不是 CONN_MAX_AGE 本身壞掉。
#
# 池子沒這問題：DatabaseWrapper._connection_pools 是 class attribute，池活在 process 層、
# 被 max_size 封頂，跟有幾條 request thread 無關。上限＝worker 數 × max_size（prod 2×4=8）。
# 池與 CONN_MAX_AGE != 0 互斥，同時設會 ImproperlyConfigured。
#
# DB_POOL=0 是緊急關閉閥：prod 萬一池子出狀況，只改 .env 就能退回「每 request 開新連線」
# 的舊行為，不必回退程式碼。
DATABASES['default']['CONN_HEALTH_CHECKS'] = True
if env.bool('DB_POOL', default=True):
    DATABASES['default'].setdefault('OPTIONS', {})['pool'] = {
        'min_size': env.int('DB_POOL_MIN', default=2),
        'max_size': env.int('DB_POOL_MAX', default=4),
        # 池子被借光時等多久才放棄（秒）。psycopg 預設 30 太長，request 會卡著不回。
        'timeout': 10,
    }

# ---- 非同步任務 / Celery --------------------------------------------------
# broker（派工佇列）與 result backend 都用 redis。
# 關鍵：local 與 prod 走「同一條設定路徑」—— 只差 env 裡 redis 的 host。
# 刻意「不」開 eager 模式：eager 會把任務當同步函式直接跑，藏掉「序列化、
# 連線、worker 沒起來」這類只有真 worker 才會炸的 bug —— 那正是「demo 會動、
# 上 prod 垮」的牆。所以本機也跑真 redis + 真 worker（見 docker-compose.local.yml）。
CELERY_BROKER_URL = env('CELERY_BROKER_URL', default='redis://localhost:6379/0')
CELERY_RESULT_BACKEND = env('CELERY_RESULT_BACKEND', default=CELERY_BROKER_URL)
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = 'Asia/Taipei'

# 排程（celery beat 讀這張表，到點把任務丟進佇列，worker 執行）。
# 加一筆＝某個任務每天幾點自動跑；改完 restart celery-beat 才生效。task 要接受 job_id=None（見 apps/progress/tasks.py）。
#   from celery.schedules import crontab
#   CELERY_BEAT_SCHEDULE = {
#       '每天凌晨統計': {'task': 'apps.xxx.tasks.some_task', 'schedule': crontab(hour=3, minute=0)},
#   }
CELERY_BEAT_SCHEDULE = {}

# ---- cache --------------------------------------------------------------------
# 登入失敗次數記在這裡（apps/accounts/throttle.py）。用 redis：正式環境好幾個 gunicorn worker 要看同一份；
# 跟 celery 同一台 redis，換一個 db 編號（broker 用 0，cache 用 1）。
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': env('CACHE_URL', default=CELERY_BROKER_URL.rsplit('/', 1)[0] + '/1'),
    }
}

# ---- log --------------------------------------------------------------------
# 印到 stdout（docker 收、`docker compose logs` 看得到；容器 log 的大小上限在 docker-compose.prod.yml）。
# 每一行先過 SensitiveDataFilter：密碼、token、金鑰遮成 ***（apps/_common/logging.py）。
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'filters': {'mask_secrets': {'()': 'apps._common.logging.SensitiveDataFilter'}},
    'formatters': {'plain': {'format': '{asctime} {levelname} {name} {message}', 'style': '{'}},
    'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'plain', 'filters': ['mask_secrets']}},
    'root': {'handlers': ['console'], 'level': 'INFO'},
    'loggers': {'django.db.backends': {'level': 'WARNING'}},
}

# ---- 國際化 ---------------------------------------------------------------
LANGUAGE_CODE = 'zh-hant'
TIME_ZONE = 'Asia/Taipei'
USE_I18N = True
USE_TZ = True

# ---- 靜態檔 ---------------------------------------------------------------
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'static'

# ---- 上傳檔 / media（env 切換：本機檔案系統 ↔ S3）-------------------------
# 教學重點：用一個 USE_S3 開關決定檔案存哪。
#   - 本機開發（USE_S3=False）→ Django 預設 FileSystemStorage，存到 /media，零設定零摩擦。
#   - 正式環境（USE_S3=True）→ django-storages 的 S3 backend，存到 S3 bucket。
# 不論哪種，model 裡寫 ImageField/FileField 的方式完全一樣（見下方註解），
# 切換只改 env，不用改 code —— 這就是 STORAGES 抽象的好處。
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

USE_S3 = env.bool('USE_S3', default=False)

if USE_S3:
    # 正式：S3。憑證優先走 EC2 instance role / 環境變數，不寫死在 code。
    AWS_STORAGE_BUCKET_NAME = env('AWS_STORAGE_BUCKET_NAME', default='')
    if not AWS_STORAGE_BUCKET_NAME:
        raise ImproperlyConfigured(
            'USE_S3=True 但 AWS_STORAGE_BUCKET_NAME 沒填。'
            '填 `terraform output media_bucket_name` 的值，或把 USE_S3 改回 False。'
        )
    AWS_S3_REGION_NAME = env('AWS_S3_REGION_NAME', default='ap-northeast-1')
    AWS_DEFAULT_ACL = None          # bucket 預設私有，靠 IAM 控權
    AWS_QUERYSTRING_AUTH = True     # 私有物件用 signed URL 存取
    STORAGES = {
        'default': {'BACKEND': 'storages.backends.s3.S3Storage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    }
else:
    # 本機：檔案系統（Django 預設）。STORAGES 留預設即可，這裡顯式寫出來方便對照。
    STORAGES = {
        'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
    }

# 之後加領域 model 時，FileField/ImageField「直接就能用」上面設定的 storage：
#   from apps._common.models import TimeStampedModel
#   class Receipt(TimeStampedModel):
#       image = models.ImageField(upload_to='receipts/%Y/%m/')
#   本機 → 存 /media/receipts/...；prod(USE_S3=True) → 存 S3 同路徑，code 不用改。
#   （ImageField 需要 Pillow；要用時再把 pillow 加進 pyproject。）

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

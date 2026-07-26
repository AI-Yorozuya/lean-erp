"""會員的輸入/輸出形狀（ninja Schema）。

教學重點：
- 「In」＝進來的（建立/修改）；其他＝出去的（回前端）。
- email 只在「建立」時給——{一 email 一會員}，改資料時不讓動 email（改 email 等於換人）。
"""
from django.utils import timezone
from ninja import Field, Schema


class MemberIn(Schema):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=1)
    phone: str = ''


class MemberUpdateIn(Schema):
    # 刻意沒有 email：鐵則上 email 是會員的識別，建立後不給改。
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = ''


class MemberSchema(Schema):
    id: int
    name: str
    email: str | None = None  # 預約客人不註冊、沒 email（NULL）——別用必填 str，會炸序列化
    phone: str
    registered_at: str       # 建檔日期（= created_at 的日期，TimeStampedModel 自動記）
    status: str              # 狀態 code（ACTIVE / INACTIVE）
    status_display: str      # 中文（啟用 / 停用）
    # ── 客戶帳三欄（清單 API 用 annotate 算；單筆端點沒這些註記 → resolver 給預設）──
    visit_count: int = 0     # 來過幾次（已到店）
    no_show_count: int = 0   # 爽約幾次（常爽約的客人看得出來——訂金升級鉤的證據）
    last_booking_at: str = ''  # 上次預約日（取消的不算）

    @staticmethod
    def resolve_registered_at(obj):
        return str(obj.created_at.date())

    @staticmethod
    def resolve_status_display(obj):
        return obj.get_status_display()

    @staticmethod
    def resolve_visit_count(obj):
        return getattr(obj, 'visit_count', 0)

    @staticmethod
    def resolve_no_show_count(obj):
        return getattr(obj, 'no_show_count', 0)

    @staticmethod
    def resolve_last_booking_at(obj):
        dt = getattr(obj, 'last_booking_at', None)
        return str(timezone.localtime(dt).date()) if dt else ''


class MemberListSchema(Schema):
    """列表回應：items + count，配前端 table + pagination。"""
    items: list[MemberSchema]
    count: int


# ── 登入 ────────────────────────────────────────────────
class LoginIn(Schema):
    """登入輸入：email + 密碼（門市前台 lean-web 送）。"""
    email: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class LoginOut(Schema):
    """登入回應：一張憑證 + 這個人是誰。憑證之後帶在 Authorization header。"""
    access_token: str
    member: MemberSchema


class MessageSchema(Schema):
    message: str

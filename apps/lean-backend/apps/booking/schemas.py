"""預約的輸入/輸出形狀（ninja Schema）。

慣例同 order：「In」結尾＝進來的，其他＝出去的。
- 客人送出時只給「顧問 + 時段起點 + 名字 + 手機」——時段結束、狀態、憑證都由後端算/發。
- 客人**不註冊、不登入**：靠回傳的 cancel_token 當「這張單是我的」憑證。
"""
from datetime import datetime

from ninja import Field, Schema


class MessageSchema(Schema):
    message: str


# ── 空格（給客人挑）────────────────────────────────────
class SlotSchema(Schema):
    resource: str          # 哪位顧問
    date: str              # 2026-07-27
    weekday: str           # 週一
    time: str              # 10:00
    start: str             # ISO 字串（送回來建單時原樣帶回）
    end: str
    taken: bool = False    # 已被約走（客人端畫成灰格：看得到這天多滿，不是整天消失）


class SlotListSchema(Schema):
    service: str                 # 約的是什麼（顧問服務）
    slot_minutes: int            # 一格幾分鐘
    resources: list[str]         # 有哪些顧問
    window: dict[str, str]       # {'first': '2026-07-27', 'last': '2026-08-09'}
    self_cancel_hours: int       # 客人自己取消的底線
    slots: list[SlotSchema]


# ── 客人送出預約 ───────────────────────────────────────
class BookingIn(Schema):
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(..., min_length=6, max_length=30)   # 認人靠手機（不用 email、不用註冊）
    resource: str = ''                                     # 哪位顧問
    start: datetime                                        # 時段起點（從空格清單原樣帶回）
    note: str = ''                                         # 想聊什麼（選填）


# ── 預約單（客人版／後台版共用）─────────────────────────
class BookingCustomerSchema(Schema):
    """單子上帶的客人摘要（夠顯示就好）。"""
    id: int
    name: str
    phone: str


class BookingSchema(Schema):
    id: int
    customer: BookingCustomerSchema
    service: str
    resource: str
    date: str                    # 2026-07-27
    weekday: str                 # 週一
    time: str                    # 10:00
    start: str
    end: str
    status: str                  # PENDING / BOOKED / ARRIVED / NO_SHOW / CANCELLED
    status_display: str          # 待確認 / 已預約 / 已到店 / 爽約 / 已取消
    note: str
    available_actions: list[str]
    created_at: str

    @staticmethod
    def resolve_date(obj):
        return _local(obj.start).strftime('%Y-%m-%d')

    @staticmethod
    def resolve_weekday(obj):
        return '週' + '一二三四五六日'[_local(obj.start).weekday()]

    @staticmethod
    def resolve_time(obj):
        return _local(obj.start).strftime('%H:%M')

    @staticmethod
    def resolve_start(obj):
        return _local(obj.start).isoformat()

    @staticmethod
    def resolve_end(obj):
        return _local(obj.end).isoformat()

    @staticmethod
    def resolve_status_display(obj):
        return obj.get_status_display()

    @staticmethod
    def resolve_available_actions(obj):
        return obj.available_actions()

    @staticmethod
    def resolve_created_at(obj):
        return _local(obj.created_at).strftime('%Y-%m-%d %H:%M')


class BookingCreatedSchema(Schema):
    """送出成功後回給客人的：單子 ＋ 他自己的憑證（看/取消用）。"""
    booking: BookingSchema
    cancel_token: str
    can_self_cancel: bool
    self_cancel_hours: int


class BookingTicketSchema(Schema):
    """客人用連結打開自己那張單時看到的。"""
    booking: BookingSchema
    can_self_cancel: bool
    self_cancel_hours: int


class BookingListSchema(Schema):
    items: list[BookingSchema]
    count: int
    status_counts: dict[str, int] = {}


# ── 後台：一天的格子表（Y 軸顧問 × X 軸時間）──────────────
class GridCellSchema(Schema):
    time: str                          # 10:00
    state: str                         # booked | open | closed | off
    booking: BookingSchema | None = None


class GridRowSchema(Schema):
    resource: str
    cells: list[GridCellSchema]


class DayGridSchema(Schema):
    date: str
    weekday: str
    times: list[str]
    rows: list[GridRowSchema]
    closed_note: str = ''              # 那天全店公休時的原因（有就顯示）


# ── 後台：一週的行事曆（Y 軸時間 × X 軸日期）──────────────
class WeekAdjustSchema(Schema):
    """那天被調過班的顧問（前端在表頭標「已調整」）。"""
    resource: str
    is_off: bool
    note: str = ''


class WeekDaySchema(Schema):
    date: str                          # 2026-07-27
    weekday: str                       # 週一
    label: str                         # 07/27
    closed_note: str = ''              # 那天全店公休的原因
    adjusted: list[WeekAdjustSchema] = []   # 那天有誰不是照常態班


class WeekLaneSchema(Schema):
    """一格裡的一條「顧問道」：這位顧問在這個時段是什麼狀況。"""
    resource: str
    state: str                         # booked | open | closed | off
    booking: BookingSchema | None = None


class WeekCellSchema(Schema):
    date: str
    state: str                         # 整格的聚合狀態（給底色用）
    lanes: list[WeekLaneSchema] = []   # 每位顧問一條（選了單一顧問就只有一條）
    open_count: int = 0                # 還有幾位顧問空著


class WeekRowSchema(Schema):
    time: str                          # 10:00
    cells: list[WeekCellSchema]        # 七天


class WeekGridSchema(Schema):
    start: str                         # 週一
    end: str                           # 週日
    days: list[WeekDaySchema]
    times: list[str]
    rows: list[WeekRowSchema]


# ── 後台：當天覆寫（排班）────────────────────────────────
class SegmentSchema(Schema):
    start: str                         # '14:00'
    end: str                           # '18:00'


class DayAvailabilityIn(Schema):
    resource: str                      # 哪位顧問
    date: str                          # 2026-07-29
    is_off: bool = False               # True＝那天整天不上班
    segments: list[SegmentSchema] = []  # is_off=False 時：那天實際上班的時段（取代週班表）
    note: str = ''


class DayAvailabilitySchema(Schema):
    id: int
    resource: str
    date: str
    is_off: bool
    segments: list[SegmentSchema]
    note: str

    @staticmethod
    def resolve_date(obj):
        return str(obj.date)


# ── 後台：班表與公休 ────────────────────────────────────
class RuleSchema(Schema):
    id: int
    resource: str
    weekday: int
    weekday_display: str
    start_time: str
    end_time: str
    slot_minutes: int
    is_open: bool

    @staticmethod
    def resolve_weekday_display(obj):
        return obj.get_weekday_display()

    @staticmethod
    def resolve_start_time(obj):
        return obj.start_time.strftime('%H:%M')

    @staticmethod
    def resolve_end_time(obj):
        return obj.end_time.strftime('%H:%M')


class ClosedDateIn(Schema):
    date: str                # 2026-08-05
    resource: str = ''       # 空＝全店休
    reason: str = ''


class ClosedDateSchema(Schema):
    id: int
    date: str
    resource: str
    reason: str

    @staticmethod
    def resolve_date(obj):
        return str(obj.date)


def _local(dt):
    from django.utils import timezone
    return timezone.localtime(dt)

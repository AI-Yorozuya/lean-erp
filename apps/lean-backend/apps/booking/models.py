"""線上預約的資料模型。規則來源：intents/預約管理.md。

這個 app 只有一條硬需求，其他都是加分：
- **不重疊鐵律**：{同一位顧問、同一個時段，不能被兩個客人約走}。

三個「東西」：
- `AvailabilityRule` 開放規則（週班表）＝「哪位顧問、星期幾、幾點到幾點、幾分鐘一格」。
  開放時段**不是** Booking 表能表達的東西——沒有這張表，就只能等客人猜。
- `Booking` 預約單＝一位客人 × 一位顧問 × 一個時段，狀態機管流程。
- 客人本身不另捏表：用 `member.Member`（同一個「人」只有一個真相，同 order 的作法）。

為什麼「不重疊」要三層擋（見 availability.py 的 create_booking）：
1. 前端只給空格挑（體驗）；
2. 後端在 advisory lock 內重算交集（真相）——裸 `exists()` 檢查有 TOCTOU 縫，
   兩個客人同時按送出會雙約（pattern：`select-for-update-recalc`）；
3. DB 加 partial unique index 兜底（同顧問同起點、還活著的單只能有一張）。
前端可以先擋（體驗），但**真相必須由後端擋**——承重牆砌在後端才擋得住改 request。
"""
from django.db import models

from apps._common.models import TimeStampedModel


class TransitionError(Exception):
    """狀態機擋下來的非法轉移。API 層轉成 422（同 order 的作法）。"""


class SlotTakenError(Exception):
    """不重疊鐵律擋下來的雙約：這格已經有人了。API 層轉成 422。"""


class ShiftConflictError(Exception):
    """調班會孤立已成立的預約時擋下來（「先成立的神聖」）。帶受影響的單給前端列出來。"""

    def __init__(self, message, bookings=None):
        super().__init__(message)
        self.bookings = bookings or []


class AvailabilityRule(models.Model):
    """開放規則（週班表）：一位顧問在星期幾的哪段時間可以被約，幾分鐘一格。

    一位顧問一天一條（要午休就切兩條：10:00–12:00 與 14:00–18:00）。
    臨時休一天不用刪規則——把 `is_open` 關掉即可（停用不刪）。
    """

    class Weekday(models.IntegerChoices):
        MON = 0, '週一'
        TUE = 1, '週二'
        WED = 2, '週三'
        THU = 3, '週四'
        FRI = 4, '週五'
        SAT = 5, '週六'
        SUN = 6, '週日'

    # 顧問/資源名（師傅/床位/教室都用這個欄位）。空字串＝全店共用一張表（一人生意）。
    # 能力包的設計：v1 是自由字串，**不是** FK——要多資源排班才長成獨立實體。
    resource = models.CharField(max_length=50, blank=True)
    weekday = models.IntegerField(choices=Weekday.choices)
    start_time = models.TimeField()               # 當日可約起（含）
    end_time = models.TimeField()                 # 當日可約迄（不含最後一格的結束）
    slot_minutes = models.IntegerField(default=30)  # 每格時長
    is_open = models.BooleanField(default=True)   # 公休/例外把這格關掉

    class Meta:
        ordering = ['resource', 'weekday', 'start_time']

    def __str__(self):
        return f'{self.resource or "全店"} {self.get_weekday_display()} {self.start_time:%H:%M}-{self.end_time:%H:%M}'


class DateAvailability(models.Model):
    """**當天覆寫**：某位顧問在某一天的實際上班時段（蓋掉週班表）。

    為什麼需要這張表（見 `排班設計分析.md`）：週班表只有「星期幾」，
    表達不了「這週三下午徐培然不上班，下週三照常」，也表達不了「這週六加班」。

    業界（Cal.com `overrides[]`、Calendly date-specific hours、Square custom availability）
    一致的做法就是這個形狀，三個特性照抄：
      1. **單位是「某一天的時間範圍」**，不是某一格——關一個下午＝**這一筆**，不是 8 筆。
      2. **可加也可減**：把上班日關掉、或把平常不開的週六開起來，同一張表都能表達。
      3. **會過期**：日期過了就不再影響任何計算，不會累積成垃圾。

    語意：
      - `is_off=True`  → 那天這位顧問整天不上班（segments 忽略）
      - `is_off=False` → `segments` 就是那天的上班時段（**完全取代**週班表），空 list ＝ 等同整天不上班
      - 沒有這一筆 → 照週班表（`AvailabilityRule`）算

    三層優先序（照 Square）：`DateAvailability` > `AvailabilityRule` > `ClosedDate`（全店公休）。
    """

    resource = models.CharField(max_length=50, blank=True)  # 哪位顧問（空＝全店共用那張表）
    date = models.DateField()
    is_off = models.BooleanField(default=False)
    # [{"start": "14:00", "end": "18:00"}, ...]；只在 is_off=False 時有意義。
    segments = models.JSONField(default=list, blank=True)
    note = models.CharField(max_length=100, blank=True)     # 為什麼調（進修、出差…）
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['date', 'resource']
        constraints = [
            models.UniqueConstraint(fields=['resource', 'date'], name='booking_one_override_per_day'),
        ]

    def __str__(self):
        who = self.resource or '全店'
        if self.is_off:
            return f'{self.date} {who} 不上班'
        return f'{self.date} {who} {len(self.segments)} 段'


class ClosedDate(models.Model):
    """單日公休（規則的例外）：某一天不收預約。

    週班表管「平常」，這張表管「那天我不在」——出國、進修、國定假日。
    `resource` 空＝全店都休；填顧問名＝只有那位休。
    """

    resource = models.CharField(max_length=50, blank=True)
    date = models.DateField()
    reason = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ['date', 'resource']
        constraints = [
            models.UniqueConstraint(fields=['resource', 'date'], name='booking_closed_date_unique'),
        ]

    def __str__(self):
        return f'{self.date} {self.resource or "全店"} 公休'


class Booking(TimeStampedModel):
    """一張預約單：一位客人 × 一位顧問 × 一個時段（狀態機管流程）。"""

    class Status(models.TextChoices):
        # value（存 DB / 走 API）      , label（給人看的中文）
        PENDING = 'PENDING', '待確認'      # 客人送出了，還沒被你確認
        BOOKED = 'BOOKED', '已預約'        # 你按了確認，這格算數
        ARRIVED = 'ARRIVED', '已到店'      # 人來了
        NO_SHOW = 'NO_SHOW', '爽約'        # 人沒來（累積起來＝之後收訂金的證據）
        CANCELLED = 'CANCELLED', '已取消'  # 不來了，格子放回去給別人約

    # ── 哪些狀態「佔著格子」 ────────────────────────────────
    # 待確認也佔格子：不然你還沒按確認，同一格就被第二個人約走了。
    # 已到店/爽約仍佔（時間已經過去，本來就不該再被約）；只有已取消把格子放回去。
    ACTIVE_STATUSES = (Status.PENDING, Status.BOOKED, Status.ARRIVED, Status.NO_SHOW)

    # ── 狀態機的「真相」：合法轉移表 ─────────────────────────
    # 老闆的決定（INTENT.md）：已到店/爽約/已取消**三種都可以改**，留修正空間。
    # 但「已取消 → 已預約」要重跑不重疊檢查（格子可能已被別人約走）——鐵則優先於反悔。
    TRANSITIONS = {
        'confirm': {'from': (Status.PENDING,), 'to': Status.BOOKED, 'verb': '確認'},
        'arrive': {'from': (Status.BOOKED, Status.NO_SHOW), 'to': Status.ARRIVED, 'verb': '標記到店'},
        'no_show': {'from': (Status.BOOKED, Status.ARRIVED), 'to': Status.NO_SHOW, 'verb': '標記爽約'},
        'cancel': {
            'from': (Status.PENDING, Status.BOOKED, Status.ARRIVED, Status.NO_SHOW),
            'to': Status.CANCELLED, 'verb': '取消',
        },
        # 復活：已取消 → 已預約。**唯一需要重驗鐵則的轉移**（見 availability.restore_booking）。
        'restore': {'from': (Status.CANCELLED,), 'to': Status.BOOKED, 'verb': '恢復'},
    }
    # 復活時要重驗不重疊的動作（API 層看這個決定走哪條路）。
    RECHECK_ACTIONS = ('restore',)

    customer = models.ForeignKey(
        'member.Member',
        on_delete=models.PROTECT,  # 有預約紀錄的客人不准硬刪——歷史要留
        related_name='bookings',
    )
    service = models.CharField(max_length=100)  # 約什麼（顧問服務/剪髮/課程…）
    start = models.DateTimeField()              # 時段起
    end = models.DateTimeField()                # 時段迄（＝start + 時長）
    # 哪位顧問（＝AvailabilityRule.resource；一人生意留空）。
    resource = models.CharField(max_length=50, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    note = models.TextField(blank=True)         # 客人自己填的話（想聊什麼、特殊需求）
    # 客人的憑證：不註冊、不登入，靠這串亂數當「這張單是我的」的證明。
    # 送出後把 /預約/<token> 這個連結給他，他就能自己看、自己取消（12 小時前）。
    cancel_token = models.CharField(max_length=32, unique=True, db_index=True)

    class Meta:
        ordering = ['-start']
        constraints = [
            # 不重疊鐵律的 DB 兜底：同一位顧問、同一個起點，還活著的單只能有一張。
            # （所有格子都對齊在同一張格線上，所以「同起點」＝「同一格」。）
            # 應用層已在 advisory lock 內擋掉並回白話訊息，這條是最後一道保險。
            models.UniqueConstraint(
                fields=['resource', 'start'],
                condition=models.Q(status__in=('PENDING', 'BOOKED', 'ARRIVED', 'NO_SHOW')),
                name='booking_no_double_book_per_slot',
            ),
        ]

    def __str__(self):
        return f'{self.start:%m/%d %H:%M} {self.resource} {self.customer} [{self.get_status_display()}]'

    # ── 狀態機 ─────────────────────────────────────────
    def available_actions(self):
        """目前狀態下合法的動作（給前端決定顯示哪些按鈕）。

        真相仍由 apply_transition 再擋一次——前端只是體驗、後端才是牆。
        """
        return [action for action, t in self.TRANSITIONS.items() if self.status in t['from']]

    def apply_transition(self, action):
        """推進狀態機。非法轉移 → TransitionError。

        注意：`restore`（已取消 → 已預約）**不要直接呼叫這支**，
        要走 availability.restore_booking()——它會先重驗不重疊鐵律。
        """
        t = self.TRANSITIONS.get(action)
        if t is None:
            raise TransitionError(f'未知的動作：{action}')
        if self.status not in t['from']:
            allowed = '/'.join(self.Status(s).label for s in t['from'])
            raise TransitionError(
                f'「{self.get_status_display()}」不能{t["verb"]}（只有 {allowed} 可以）'
            )
        self.status = t['to']
        self.save(update_fields=['status', 'updated_at'])

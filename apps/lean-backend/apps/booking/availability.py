"""開放時段（空格）怎麼算出來，以及「不重疊鐵律」怎麼守。規則來源：intents/預約管理.md。

這支是整個預約系統的心臟，兩件事：

1. **算空格**（`open_slots`）：週班表規則 → 展開未來 N 天的格子 → 扣掉已被約走的、扣掉太晚/太早的。
   「開放時段」是規則算出來的，不是誰手動維護的一張清單。

2. **守鐵則**（`create_booking` / `restore_booking`）：{同顧問同時段不能被兩個客人約走}。
   併發是這裡唯一的難處——兩個客人同時按送出，裸 `exists()` 檢查會雙約（TOCTOU 縫）：

       請求 A：查「10:00 空著嗎」→ 空 ─┐
       請求 B：查「10:00 空著嗎」→ 空 ─┴→ 兩個都寫進去 = 雙約

   配方（pattern `select-for-update-recalc` + `serial-advisory-lock` 的鎖法）：
   `transaction.atomic` 內先取 **advisory lock**（key = 顧問 + 時段起點），把同一格的
   競爭者排成一列，鎖內再重算交集。為什麼不用 `select_for_update()`？
   第一筆預約時「同格的既有列」是空的——沒有列可以鎖，鎖不到就等於沒鎖
   （pattern 原文：「首筆無競爭列可鎖時，鎖父實體或 advisory lock 兜底」）。
   DB 那條 partial unique index 是最後兜底（models.py 的 Meta.constraints）。
"""
import hashlib
import secrets
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from apps.booking.models import AvailabilityRule, Booking, ClosedDate, SlotTakenError

# ── 老闆定的規則（INTENT.md）──────────────────────────────────
# 「未來兩週，今天一律不收」：從明天 00:00 開始算，往後 14 天。
BOOKING_WINDOW_DAYS = 14
LEAD_DAYS = 1               # 1 = 今天不收，最快明天
SELF_CANCEL_HOURS = 12      # 客人自己取消的底線：開始前 12 小時


def booking_window(now=None):
    """可約範圍：(第一個可約日, 最後一個可約日)——都是日期，含頭含尾。"""
    today = timezone.localdate(now or timezone.now())
    first = today + timedelta(days=LEAD_DAYS)
    return first, first + timedelta(days=BOOKING_WINDOW_DAYS - 1)


def _aware(date, time):
    """把「某天 + 某時刻」組成帶時區的時間點（settings.TIME_ZONE = Asia/Taipei）。"""
    return timezone.make_aware(datetime.combine(date, time))


def resources():
    """有開放規則的顧問清單（給前端當選單）。空字串＝全店共用，不列出來。"""
    # .order_by() 先清掉 Meta 的預設排序，否則 DISTINCT 會把 weekday/start_time 一起算進去
    # （SQL 的 SELECT DISTINCT 含排序欄位）→ 同一位顧問被吐出好幾次。
    return sorted(
        AvailabilityRule.objects.filter(is_open=True)
        .exclude(resource='')
        .order_by()
        .values_list('resource', flat=True)
        .distinct()
    )


def _taken_starts(first_day, last_day, resource=None):
    """這段日期內「已經被佔走」的格子（顧問, 起點）集合。

    只有 `已取消` 不佔格子（格子放回去給別人約）——見 Booking.ACTIVE_STATUSES。
    """
    qs = Booking.objects.filter(
        status__in=Booking.ACTIVE_STATUSES,
        start__gte=_aware(first_day, datetime.min.time()),
        start__lt=_aware(last_day + timedelta(days=1), datetime.min.time()),
    )
    if resource is not None:
        qs = qs.filter(resource=resource)
    return {(b.resource, b.start) for b in qs.only('resource', 'start')}


def _closed_days(first_day, last_day):
    """公休：{(顧問, 日期)} 集合。顧問空字串＝那天全店都休。"""
    return {
        (c.resource, c.date)
        for c in ClosedDate.objects.filter(date__gte=first_day, date__lte=last_day)
    }


def open_slots(resource=None, now=None):
    """算出可約的空格。回傳 [{resource, start, end}, ...]，時間都是本地時區。

    步驟（＝能力包 dogfood 精修 ① 補的那半）：
      規則（週班表）→ 展開未來 N 天的格子 → 扣掉公休日 → 扣掉已被約走的 → 扣掉已經過去的。
    """
    now = now or timezone.now()
    first_day, last_day = booking_window(now)
    rules = AvailabilityRule.objects.filter(is_open=True)
    if resource is not None:
        rules = rules.filter(resource=resource)
    rules = list(rules)

    taken = _taken_starts(first_day, last_day, resource)
    closed = _closed_days(first_day, last_day)
    slots = []
    day = first_day
    while day <= last_day:
        for rule in rules:
            if rule.weekday != day.weekday():
                continue
            if ('', day) in closed or (rule.resource, day) in closed:
                continue  # 那天公休
            cursor = _aware(day, rule.start_time)
            day_end = _aware(day, rule.end_time)
            step = timedelta(minutes=rule.slot_minutes)
            while cursor + step <= day_end:
                if cursor > now and (rule.resource, cursor) not in taken:
                    slots.append({'resource': rule.resource, 'start': cursor, 'end': cursor + step})
                cursor += step
        day += timedelta(days=1)
    slots.sort(key=lambda s: (s['start'], s['resource']))
    return slots


def day_grid(date, resource=None):
    """一天的格子表（會議室那種：Y 軸顧問、X 軸時間）。

    回傳 {'times': ['10:00', ...], 'rows': [{'resource': ..., 'cells': [...]}]}。
    每一格的 state：
      - `booked`  有人約（帶那張單）
      - `open`    可約（空著）
      - `closed`  那天公休、或這段班表被關掉
      - `off`     這位顧問這個時間本來就不排班（午休、非上班時段）——軸是全店聯集，所以會有空洞

    與 `open_slots` 的差別：這支是**老闆看的**，不過濾過去的時間也不看可約範圍，
    因為後台要看得到「今天上午誰來過」。
    """
    weekday = date.weekday()
    all_rules = list(AvailabilityRule.objects.filter(resource=resource) if resource
                     else AvailabilityRule.objects.all())
    rules = [r for r in all_rules if r.weekday == weekday]

    # X 軸＝**整週**所有班表的時間聯集（不是只看今天）。
    # 為什麼不只用今天的規則：軸要**每天長得一樣**，翻到週末或整天公休時
    # 行事曆才不會整個消失（那些格子畫成「不排班／公休」就好）。
    axis = set()
    for rule in all_rules:
        cursor = _aware(date, rule.start_time)
        day_end = _aware(date, rule.end_time)
        step = timedelta(minutes=rule.slot_minutes)
        while cursor + step <= day_end:
            axis.add(timezone.localtime(cursor).strftime('%H:%M'))
            cursor += step
    times = sorted(axis)

    # 當天所有單（含已取消——已取消不佔格子，格子回到 open，但下面會標出來給老闆看）。
    day_start = _aware(date, datetime.min.time())
    bookings = list(
        Booking.objects.select_related('customer').filter(
            start__gte=day_start, start__lt=day_start + timedelta(days=1)
        )
    )
    booked = {}
    for b in bookings:
        if b.status in Booking.ACTIVE_STATUSES:
            booked[(b.resource, timezone.localtime(b.start).strftime('%H:%M'))] = b

    closed = _closed_days(date, date)
    rows = []
    for res in ([resource] if resource else resources()):
        # 這位顧問當天每個時間點的規則（用來分辨 open / closed / off）。
        own = {}
        for rule in rules:
            if rule.resource != res:
                continue
            cursor = _aware(date, rule.start_time)
            day_end = _aware(date, rule.end_time)
            step = timedelta(minutes=rule.slot_minutes)
            while cursor + step <= day_end:
                own[timezone.localtime(cursor).strftime('%H:%M')] = rule
                cursor += step
        day_closed = ('', date) in closed or (res, date) in closed

        cells = []
        for t in times:
            rule = own.get(t)
            hh, mm = t.split(':')
            start = _aware(date, datetime.min.time().replace(hour=int(hh), minute=int(mm)))
            b = booked.get((res, t))
            if b is not None:
                state = 'booked'
            elif rule is None:
                state = 'off'
            elif day_closed or not rule.is_open:
                state = 'closed'
            else:
                state = 'open'
            cells.append({'time': t, 'start': start, 'state': state, 'booking': b})
        rows.append({'resource': res, 'cells': cells})
    return {'times': times, 'rows': rows}


def week_grid(any_date, resource=None):
    """一週的行事曆（**Y 軸時間 × X 軸日期**，Google 行事曆那種）。

    `any_date` 落在哪一週就回那一週（週一起算，含週末——沒班的日子照樣顯示成格子）。
    回傳 {'start','end','days':[...],'times':[...],'rows':[{'time','cells':[...]}]}。

    每一格（某天某時段）的 state 是**該天該時段的聚合**：
      - `booked` 有人約（可能同一格兩位顧問都有 → bookings 有兩筆）
      - `open`   還有顧問空著（`open_count` = 幾位空著）
      - `closed` 公休／班表關掉
      - `off`    沒人排這個時間（午休、非上班日）
    顧問下拉選了某一位時，一格最多一筆。

    做法＝把 `day_grid` 跑七天再轉置。教學規模下這樣最好讀；量大了再換成一次查詢。
    """
    monday = any_date - timedelta(days=any_date.weekday())
    days, per_day = [], []
    for i in range(7):
        d = monday + timedelta(days=i)
        grid = day_grid(d, resource=resource)
        closed = ClosedDate.objects.filter(date=d, resource='').first()
        days.append({
            'date': str(d),
            'weekday': '週' + '一二三四五六日'[d.weekday()],
            'label': d.strftime('%m/%d'),
            'closed_note': (closed.reason or '全店公休') if closed else '',
        })
        per_day.append(grid)

    # Y 軸＝七天的時間軸聯集（day_grid 已用整週規則算，所以七天本來就一樣）。
    times = sorted({t for g in per_day for t in g['times']})

    rows = []
    for t in times:
        cells = []
        for day, grid in zip(days, per_day):
            # 一格裡**每位顧問一條道**（lane）——老闆要看得出「哪一位」空著，不是只看到「空 2」。
            # 顧問下拉選了某一位時，一格就只有一條道。
            lanes, states = [], set()
            for row in grid['rows']:
                cell = next((c for c in row['cells'] if c['time'] == t), None)
                if cell is None:
                    continue
                states.add(cell['state'])
                lanes.append({
                    'resource': row['resource'],
                    'state': cell['state'],
                    'booking': cell['booking'],
                })
            if 'booked' in states:
                state = 'booked'
            elif 'open' in states:
                state = 'open'
            elif 'closed' in states:
                state = 'closed'
            else:
                state = 'off'
            cells.append({
                'date': day['date'],
                'state': state,
                'lanes': lanes,
                'open_count': sum(1 for lane in lanes if lane['state'] == 'open'),
            })
        rows.append({'time': t, 'cells': cells})

    return {'start': str(monday), 'end': str(monday + timedelta(days=6)),
            'days': days, 'times': times, 'rows': rows}


def _slot_is_open(resource, start, now=None):
    """這個 (顧問, 起點) 是不是「規則裡真的有、而且還在可約範圍內」的格子。

    為什麼要驗：前端傳什麼都不能信。沒有這關，客人可以自己組一個
    「凌晨 3:00」或「三個月後」的時段送上來。回傳格子時長（分鐘）或 None。
    """
    now = now or timezone.now()
    first_day, last_day = booking_window(now)
    local_start = timezone.localtime(start)
    day = local_start.date()
    if not (first_day <= day <= last_day) or start <= now:
        return None
    if ClosedDate.objects.filter(date=day, resource__in=('', resource)).exists():
        return None  # 那天公休
    for rule in AvailabilityRule.objects.filter(is_open=True, resource=resource, weekday=day.weekday()):
        cursor = _aware(day, rule.start_time)
        day_end = _aware(day, rule.end_time)
        step = timedelta(minutes=rule.slot_minutes)
        while cursor + step <= day_end:
            if cursor == start:
                return rule.slot_minutes
            cursor += step
    return None


def _lock_slot(resource, start):
    """取 advisory lock：同一個 (顧問, 起點) 的競爭者在這裡排隊，交易結束自動釋鎖。

    key 用 md5 前 8 bytes 折成 64-bit 整數（Postgres advisory lock 的 key 是 bigint）。
    """
    key = hashlib.md5(f'booking:{resource}:{start.isoformat()}'.encode()).digest()[:8]
    signed = int.from_bytes(key, 'big', signed=True)
    from django.db import connection
    with connection.cursor() as cursor:
        cursor.execute('SELECT pg_advisory_xact_lock(%s)', [signed])


def _assert_free(resource, start, end, exclude_pk=None):
    """鐵則本體：這位顧問在這段時間內不能已經有活著的單。**必須在鎖內呼叫。**"""
    qs = Booking.objects.filter(
        resource=resource,
        status__in=Booking.ACTIVE_STATUSES,
        start__lt=end,     # 交集判斷：既有單開始 < 新單結束
        end__gt=start,     # 且 既有單結束 > 新單開始
    )
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    if qs.exists():
        raise SlotTakenError('這個時段剛剛被約走了，換一格或換一位顧問')


@transaction.atomic
def create_booking(*, customer, resource, start, service, note=''):
    """建立一張預約單（客人送出＝待確認）。鐵則在鎖內重驗。

    回傳 Booking。時段不在開放規則內 → ValueError；被搶走 → SlotTakenError。
    """
    slot_minutes = _slot_is_open(resource, start)
    if slot_minutes is None:
        raise ValueError('這個時段沒有開放（可能已經過了、或超出可約範圍）')
    end = start + timedelta(minutes=slot_minutes)

    _lock_slot(resource, start)   # ← 併發的縫補在這裡（鎖 → 重算 → 寫入）
    _assert_free(resource, start, end)
    return Booking.objects.create(
        customer=customer,
        service=service,
        start=start,
        end=end,
        resource=resource,
        status=Booking.Status.PENDING,
        note=note,
        cancel_token=secrets.token_urlsafe(16)[:32],
    )


@transaction.atomic
def restore_booking(booking):
    """已取消 → 已預約（老闆要的「反悔」）。**鐵則優先**：格子被別人約走就擋。

    這是「三種狀態都可以改」唯一需要重驗的一條——取消時格子已經放回去了。
    """
    _lock_slot(booking.resource, booking.start)
    _assert_free(booking.resource, booking.start, booking.end, exclude_pk=booking.pk)
    booking.status = Booking.Status.BOOKED
    booking.save(update_fields=['status', 'updated_at'])
    return booking


def can_self_cancel(booking, now=None):
    """客人自己能不能取消：開始前 12 小時以上、而且單子還活著（老闆定的）。"""
    now = now or timezone.now()
    if booking.status in (Booking.Status.CANCELLED, Booking.Status.ARRIVED, Booking.Status.NO_SHOW):
        return False
    return booking.start - now >= timedelta(hours=SELF_CANCEL_HOURS)

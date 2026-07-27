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
from datetime import datetime, time, timedelta

from django.db import transaction
from django.utils import timezone

from apps.booking.models import (
    AvailabilityRule,
    Booking,
    ClosedDate,
    DateAvailability,
    ShiftConflictError,
    SlotTakenError,
)

# ── 老闆定的規則（INTENT.md；2026-07-27 業主實際走過一輪後改）──────
# 「當天算起一個月」：今天剩下的時段照收（open_slots 本來就只出未來的格子），往後 30 天。
# 這三個數字＝教練訪談必問（可約多遠／今天收不收／取消界線），每家生意自己答。
BOOKING_WINDOW_DAYS = 30
LEAD_DAYS = 0               # 0 = 當天可約（剩餘時段）；1 = 今天不收，最快明天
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


def _parse_hhmm(text):
    """'14:00' → time(14, 0)。壞資料回 None（不讓一筆爛覆寫弄壞整張行事曆）。"""
    try:
        hh, mm = str(text).split(':')[:2]
        return time(int(hh), int(mm))
    except (ValueError, TypeError):
        return None


def day_segments(resource, date, rules=None, overrides=None):
    """**這位顧問這一天實際上班的時段**（三層優先序的第一、二層）。

    回傳 [(start_time, end_time, slot_minutes), ...]；空 list ＝ 那天不上班。

    順序：`DateAvailability`（當天覆寫，有就完全取代）→ 否則 `AvailabilityRule`（週班表）。
    `rules` / `overrides` 可以先撈好傳進來（週視圖一次算七天，別讓它打 7×N 次 query）。
    """
    if overrides is None:
        overrides = {
            (o.resource, o.date): o
            for o in DateAvailability.objects.filter(resource=resource, date=date)
        }
    if rules is None:
        rules = list(AvailabilityRule.objects.filter(resource=resource))

    own_rules = [r for r in rules if r.resource == resource and r.weekday == date.weekday()]
    # 一格幾分鐘：跟著這位顧問的班表走（覆寫只講時間範圍，不重新定義格長）。
    slot_minutes = own_rules[0].slot_minutes if own_rules else 30

    override = overrides.get((resource, date))
    if override is not None:
        if override.is_off:
            return []
        out = []
        for seg in override.segments or []:
            start, end = _parse_hhmm(seg.get('start')), _parse_hhmm(seg.get('end'))
            if start and end and start < end:
                out.append((start, end, slot_minutes))
        return out

    return [(r.start_time, r.end_time, r.slot_minutes) for r in own_rules if r.is_open]


def _overrides_between(first_day, last_day, resource=None):
    qs = DateAvailability.objects.filter(date__gte=first_day, date__lte=last_day)
    if resource is not None:
        qs = qs.filter(resource=resource)
    return {(o.resource, o.date): o for o in qs}


def _closed_days(first_day, last_day):
    """公休：{(顧問, 日期)} 集合。顧問空字串＝那天全店都休。"""
    return {
        (c.resource, c.date)
        for c in ClosedDate.objects.filter(date__gte=first_day, date__lte=last_day)
    }


def open_slots(resource=None, now=None, include_taken=False):
    """算出可約的空格。回傳 [{resource, start, end}, ...]，時間都是本地時區。

    三層優先序（見 `排班設計分析.md`）：
      **當天覆寫（DateAvailability）→ 週班表（AvailabilityRule）→ 全店公休（ClosedDate）**，
    再扣掉已被約走的、扣掉過去與可約範圍外的。

    `include_taken=True`：**營業中的格子全回**，被約走的多帶 `taken: True`——
    客人端要把「這天滿了」畫出來（同小樹屋：已被預訂照樣顯示成灰格），
    不是整格消失讓人以為那天沒開。
    """
    now = now or timezone.now()
    first_day, last_day = booking_window(now)
    rules = list(AvailabilityRule.objects.filter(resource=resource) if resource is not None
                 else AvailabilityRule.objects.all())
    overrides = _overrides_between(first_day, last_day, resource)
    taken = _taken_starts(first_day, last_day, resource)
    closed = _closed_days(first_day, last_day)
    who = [resource] if resource is not None else resources()

    slots = []
    day = first_day
    while day <= last_day:
        for res in who:
            if ('', day) in closed or (res, day) in closed:
                continue  # 全店或這位顧問那天公休
            for seg_start, seg_end, slot_minutes in day_segments(res, day, rules, overrides):
                cursor = _aware(day, seg_start)
                seg_end_dt = _aware(day, seg_end)
                step = timedelta(minutes=slot_minutes)
                while cursor + step <= seg_end_dt:
                    if cursor > now:
                        is_taken = (res, cursor) in taken
                        if not is_taken:
                            slots.append({'resource': res, 'start': cursor, 'end': cursor + step})
                        elif include_taken:
                            slots.append({'resource': res, 'start': cursor, 'end': cursor + step,
                                          'taken': True})
                    cursor += step
        day += timedelta(days=1)
    slots.sort(key=lambda s: (s['start'], s['resource']))
    return slots


def day_grid(date, resource=None):
    """一天的格子（Y 軸顧問 × X 軸時間）——行事曆的單日底料。

    每一格的 state：
      - `booked`  有人約（帶那張單）
      - `open`    可約（空著）
      - `closed`  那天公休、或當天覆寫把這段關掉了
      - `off`     這位顧問這個時間不排班（午休、非上班時段）——軸是聯集，所以會有空洞

    與 `open_slots` 的差別：這支是**老闆看的**，不濾過去的時間、不看可約範圍，
    因為後台要看得到「今天上午誰來過」。
    """
    all_rules = list(AvailabilityRule.objects.filter(resource=resource) if resource
                     else AvailabilityRule.objects.all())
    overrides = _overrides_between(date, date, resource)
    who = [resource] if resource else resources()

    # X 軸＝**整週所有班表**的時間聯集 ∪ **當天覆寫**多出來的時間。
    # 為什麼取整週聯集：軸要每天長得一樣，翻到週末或整天休時行事曆才不會整片消失。
    # 為什麼還要 ∪ 覆寫：臨時加開的時段（例：週六 09:00）不在任何週班表裡，
    # 不加進軸就會**看不見那一格**。
    axis = set()
    for rule in all_rules:
        cursor, day_end = _aware(date, rule.start_time), _aware(date, rule.end_time)
        step = timedelta(minutes=rule.slot_minutes)
        while cursor + step <= day_end:
            axis.add(timezone.localtime(cursor).strftime('%H:%M'))
            cursor += step
    for res in who:
        for seg_start, seg_end, slot_minutes in day_segments(res, date, all_rules, overrides):
            cursor, seg_end_dt = _aware(date, seg_start), _aware(date, seg_end)
            step = timedelta(minutes=slot_minutes)
            while cursor + step <= seg_end_dt:
                axis.add(timezone.localtime(cursor).strftime('%H:%M'))
                cursor += step
    times = sorted(axis)

    day_start = _aware(date, datetime.min.time())
    booked = {}
    for b in Booking.objects.select_related('customer').filter(
        start__gte=day_start, start__lt=day_start + timedelta(days=1),
        status__in=Booking.ACTIVE_STATUSES,
    ):
        booked[(b.resource, timezone.localtime(b.start).strftime('%H:%M'))] = b

    closed = _closed_days(date, date)
    rows = []
    for res in who:
        # 這位顧問這天實際的上班時段（覆寫優先）→ 攤成「哪些時間點有班」。
        working = set()
        for seg_start, seg_end, slot_minutes in day_segments(res, date, all_rules, overrides):
            cursor, seg_end_dt = _aware(date, seg_start), _aware(date, seg_end)
            step = timedelta(minutes=slot_minutes)
            while cursor + step <= seg_end_dt:
                working.add(timezone.localtime(cursor).strftime('%H:%M'))
                cursor += step
        override = overrides.get((res, date))
        day_closed = ('', date) in closed or (res, date) in closed

        cells = []
        for t in times:
            hh, mm = t.split(':')
            start = _aware(date, datetime.min.time().replace(hour=int(hh), minute=int(mm)))
            b = booked.get((res, t))
            if b is not None:
                state = 'booked'
            elif day_closed:
                state = 'closed'
            elif t in working:
                state = 'open'
            elif override is not None:
                # 有覆寫、而且這個時間不在覆寫的時段內＝老闆把它關掉了（跟「本來就不排班」分開畫）
                state = 'closed'
            else:
                state = 'off'
            cells.append({'time': t, 'start': start, 'state': state, 'booking': b})
        rows.append({
            'resource': res,
            'cells': cells,
            # 給前端標記「這天不是常態」＋顯示原因
            'overridden': override is not None,
            'override_note': (override.note if override is not None else ''),
            'is_off': bool(override.is_off) if override is not None else day_closed,
        })
    return {'times': times, 'rows': rows}


def week_grid(any_date, resource=None):
    """一週的行事曆（**Y 軸時間 × X 軸日期**，Google 行事曆那種）。

    `any_date` 落在哪一週就回那一週（週一起算，含週末——沒班的日子照樣顯示成格子）。
    回傳 {'start','end','days':[...],'times':[...],'rows':[{'time','cells':[...]}]}。

    一格（某天某時段）＝**每位顧問一條 lane**（排班要看的是「哪一位有空」，
    不是「有幾位有空」——聚合是報表思維）。顧問下拉選了某一位時，一格只有一條。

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
            # 那天有誰被調過班（前端在表頭標「已調整」，老闆才看得出哪天不是常態）
            'adjusted': [
                {'resource': r['resource'], 'is_off': r['is_off'], 'note': r['override_note']}
                for r in grid['rows'] if r['overridden']
            ],
        })
        per_day.append(grid)

    times = sorted({t for g in per_day for t in g['times']})

    rows = []
    for t in times:
        cells = []
        for day, grid in zip(days, per_day):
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
    """這個 (顧問, 起點) 是不是「班表上真的有、而且還在可約範圍內」的格子。

    為什麼要驗：前端傳什麼都不能信。沒有這關，客人可以自己組一個
    「凌晨 3:00」或「三個月後」的時段送上來。回傳格子時長（分鐘）或 None。
    走的是同一套三層優先序（當天覆寫 > 週班表 > 公休）。
    """
    now = now or timezone.now()
    first_day, last_day = booking_window(now)
    local_start = timezone.localtime(start)
    day = local_start.date()
    if not (first_day <= day <= last_day) or start <= now:
        return None
    if ClosedDate.objects.filter(date=day, resource__in=('', resource)).exists():
        return None  # 那天公休
    for seg_start, seg_end, slot_minutes in day_segments(resource, day):
        cursor, seg_end_dt = _aware(day, seg_start), _aware(day, seg_end)
        step = timedelta(minutes=slot_minutes)
        while cursor + step <= seg_end_dt:
            if cursor == start:
                return slot_minutes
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


# ══ 排班：當天覆寫的寫入路徑 ══════════════════════════════
# 鐵則（業界共識 ＋ ns-erp `attendance_conflict` 的「先 approved 的神聖」）：
# **已成立的預約不會被班表異動掃掉**。老闆要關掉有人約的時段 → 擋下來，
# 先跟客人改期／取消再回來調班。Microsoft Bookings / Wix / Acuity 都是這個立場。
def _bookings_outside(resource, date, keep_times):
    """那天這位顧問「落在 keep_times 之外」的活著的單（＝會被班表異動孤立的單）。"""
    day_start = _aware(date, datetime.min.time())
    return [
        b for b in Booking.objects.select_related('customer').filter(
            resource=resource,
            status__in=Booking.ACTIVE_STATUSES,
            start__gte=day_start,
            start__lt=day_start + timedelta(days=1),
        )
        if timezone.localtime(b.start).strftime('%H:%M') not in keep_times
    ]


def _times_of(segments, date):
    """[(start, end, slot_minutes)] → {'10:00', '10:30', ...}"""
    times = set()
    for seg_start, seg_end, minutes in segments:
        cursor, end_dt = _aware(date, seg_start), _aware(date, seg_end)
        step = timedelta(minutes=minutes or 30)
        while cursor + step <= end_dt:
            times.add(timezone.localtime(cursor).strftime('%H:%M'))
            cursor += step
    return times


@transaction.atomic
def set_day_availability(*, resource, date, is_off=False, segments=None, note=''):
    """設定／更新某位顧問某一天的班（覆寫週班表）。

    `segments` = [{'start': '14:00', 'end': '18:00'}, ...]；`is_off=True` ＝整天不上班。
    有人約、而且會被這次調班關掉的時段 → 擋下來（ShiftConflictError 帶受影響的單）。
    """
    obj, _ = DateAvailability.objects.get_or_create(resource=resource, date=date)
    obj.is_off = bool(is_off)
    obj.segments = [] if is_off else list(segments or [])
    obj.note = note or ''
    obj.save()

    # 存完之後用同一支 day_segments 反算「新班表下有哪些時間點」——
    # 不自己另寫一套解讀，兩套解讀早晚會不一致。
    keep = _times_of(day_segments(resource, date), date)
    blocked = _bookings_outside(resource, date, keep)
    if blocked:
        raise ShiftConflictError(
            f'這樣改會把 {len(blocked)} 筆已成立的預約丟出班表外——先跟客人改期或取消，再回來調班',
            bookings=blocked,
        )
    return obj


@transaction.atomic
def clear_day_availability(*, resource, date):
    """刪掉某天的覆寫 → 回到常態週班表。同樣不許孤立已成立的預約。"""
    DateAvailability.objects.filter(resource=resource, date=date).delete()
    keep = _times_of(day_segments(resource, date), date)
    blocked = _bookings_outside(resource, date, keep)
    if blocked:
        raise ShiftConflictError(
            f'回到常態班表會讓 {len(blocked)} 筆已成立的預約落在班表外——先處理那幾筆',
            bookings=blocked,
        )


def can_self_cancel(booking, now=None):
    """客人自己能不能取消：開始前 12 小時以上、而且單子還活著（老闆定的）。"""
    now = now or timezone.now()
    if booking.status in (Booking.Status.CANCELLED, Booking.Status.ARRIVED, Booking.Status.NO_SHOW):
        return False
    return booking.start - now >= timedelta(hours=SELF_CANCEL_HOURS)

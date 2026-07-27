"""預約的 API。規則來源：intents/預約管理.md。

分成兩半，因為看的人不同：

**客人那半（公開，不用註冊不用登入）**——連結丟 LINE 就能用：
- 看有哪些顧問、哪些空格 → GET  /booking/slots
- 送出預約（順手建客戶檔）  → POST /booking/bookings
- 看自己那張單            → GET  /booking/tickets/{token}
- 自己取消（12 小時前）    → POST /booking/tickets/{token}/cancel

**你那半（後台）**：
- 預約表（篩狀態/顧問/日期/搜尋、分頁）→ GET  /booking/admin/bookings
- 確認 / 到店 / 爽約 / 取消 / 恢復      → POST /booking/admin/bookings/{id}/{action}
- 班表與公休日                          → GET/POST/DELETE /booking/admin/rules|closed-dates

鐵則落點：
- {同顧問同時段不可雙約}     → availability.create_booking（advisory lock 內重驗）＋ DB unique 兜底
- {已取消恢復要重驗不重疊}   → availability.restore_booking
- {客人自己取消限 12 小時前} → availability.can_self_cancel
- {時段必須是規則開放的}     → availability._slot_is_open（不信前端傳什麼）
"""
from datetime import datetime

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router
from ninja.errors import HttpError

from apps.booking import availability
from apps.booking.models import (
    AvailabilityRule,
    Booking,
    ClosedDate,
    DateAvailability,
    ShiftConflictError,
    SlotTakenError,
    TransitionError,
)
from apps.booking.schemas import (
    BookingCreatedSchema,
    BookingIn,
    BookingListSchema,
    BookingSchema,
    BookingTicketSchema,
    ClosedDateIn,
    ClosedDateSchema,
    DayAvailabilityIn,
    DayAvailabilitySchema,
    DayGridSchema,
    MessageSchema,
    RuleSchema,
    SlotListSchema,
    WeekGridSchema,
)
from apps.member.models import Member

router = Router(tags=['booking'])

# 這間店在賣什麼（INTENT.md：顧問服務，一格 30 分鐘）。
SERVICE_NAME = '顧問服務'


def _weekday_label(date):
    return '週' + '一二三四五六日'[date.weekday()]


# ══ 客人那半（公開）══════════════════════════════════════
@router.get('/slots', response=SlotListSchema)
def list_slots(request, resource: str = ''):
    """還空著的格子。`resource` 給了就只看那位顧問。

    空格是**算出來的**（週班表 → 展開未來兩週 → 扣公休、扣已約、扣過去），
    不是誰手動維護的清單——見 availability.open_slots。
    """
    first, last = availability.booking_window()
    # 帶上被約走的格子（taken=True）：客人端要看得到「這天滿了」，不是那天整個消失。
    slots = availability.open_slots(resource=resource or None, include_taken=True)
    return {
        'service': SERVICE_NAME,
        'slot_minutes': 30,
        'resources': availability.resources(),
        'window': {'first': str(first), 'last': str(last)},
        'self_cancel_hours': availability.SELF_CANCEL_HOURS,
        'slots': [
            {
                'resource': s['resource'],
                'date': str(timezone.localtime(s['start']).date()),
                'weekday': _weekday_label(timezone.localtime(s['start'])),
                'time': timezone.localtime(s['start']).strftime('%H:%M'),
                'start': timezone.localtime(s['start']).isoformat(),
                'end': timezone.localtime(s['end']).isoformat(),
                'taken': s.get('taken', False),
            }
            for s in slots
        ],
    }


@router.post('/bookings', response=BookingCreatedSchema)
def create_booking(request, payload: BookingIn):
    """客人送出預約：**手機認人**，第一次來順手建客戶檔。

    為什麼用手機不用 email：客人不註冊、不登入（LINE 共存鐵則——不把客人搬進新 App），
    手機是他一定會給、也一定記得的東西。同一支手機第二次約＝同一位客人，接得起來。
    """
    customer = _get_or_create_customer(payload.name, payload.phone)
    try:
        booking = availability.create_booking(
            customer=customer,
            resource=payload.resource,
            start=payload.start,
            service=SERVICE_NAME,
            note=payload.note,
        )
    except SlotTakenError as e:
        raise HttpError(422, str(e))     # 不重疊鐵律擋下來（有人先按了送出）
    except ValueError as e:
        raise HttpError(422, str(e))     # 時段根本沒開放
    return {
        'booking': booking,
        'cancel_token': booking.cancel_token,
        'can_self_cancel': availability.can_self_cancel(booking),
        'self_cancel_hours': availability.SELF_CANCEL_HOURS,
    }


@router.get('/tickets/{token}', response=BookingTicketSchema)
def get_ticket(request, token: str):
    """客人用連結看自己那張單（token 就是憑證）。"""
    booking = get_object_or_404(Booking.objects.select_related('customer'), cancel_token=token)
    return {
        'booking': booking,
        'can_self_cancel': availability.can_self_cancel(booking),
        'self_cancel_hours': availability.SELF_CANCEL_HOURS,
    }


@router.post('/tickets/{token}/cancel', response=BookingTicketSchema)
def cancel_ticket(request, token: str):
    """客人自己取消。{開始前 12 小時以上} 才行——太接近了只能找你（老闆的決定）。"""
    booking = get_object_or_404(Booking.objects.select_related('customer'), cancel_token=token)
    if not availability.can_self_cancel(booking):
        raise HttpError(
            422,
            f'開始前 {availability.SELF_CANCEL_HOURS} 小時內不能自己取消了，請直接聯絡我們',
        )
    booking.apply_transition('cancel')
    return {
        'booking': booking,
        'can_self_cancel': False,
        'self_cancel_hours': availability.SELF_CANCEL_HOURS,
    }


def _get_or_create_customer(name, phone):
    """手機認人：有這支手機就是舊客人（順手更新名字），沒有就建檔。

    Member.email 對預約客人是選填的（他們不註冊，沒有 email）——
    有填 email 的人仍守 {一 email 一會員}（DB unique）。
    """
    customer = Member.objects.filter(phone=phone).order_by('id').first()
    if customer:
        if name and customer.name != name:
            customer.name = name
            customer.save(update_fields=['name', 'updated_at'])
        return customer
    return Member.objects.create(name=name, phone=phone, email=None)


# ══ 你那半（後台）════════════════════════════════════════
@router.get('/admin/bookings', response=BookingListSchema)
def list_bookings(
    request,
    page: int = 1,
    page_size: int = 20,
    search: str = '',
    status: str = '',
    resource: str = '',
    date_from: str = '',
    date_to: str = '',
):
    """預約表——後端完整篩選（狀態頁籤 / 顧問 / 日期範圍 / 搜尋 / 分頁）。

    status_counts：各狀態筆數（在 search/顧問/日期 篩完、status 篩之前算）——給狀態頁籤計數。
    """
    qs = Booking.objects.select_related('customer').order_by('start')
    if search:
        qs = qs.filter(Q(customer__name__icontains=search) | Q(customer__phone__icontains=search))
    if resource:
        qs = qs.filter(resource=resource)
    if date_from:
        qs = qs.filter(start__date__gte=date_from)
    if date_to:
        qs = qs.filter(start__date__lte=date_to)
    by_status = {r['status']: r['n'] for r in qs.order_by().values('status').annotate(n=Count('id'))}
    status_counts = {
        'all': sum(by_status.values()),
        **{s: by_status.get(s, 0) for s, _ in Booking.Status.choices},
    }
    if status and status != 'all':
        qs = qs.filter(status=status)
    count = qs.count()
    start = (max(page, 1) - 1) * page_size
    return {'items': list(qs[start:start + page_size]), 'count': count, 'status_counts': status_counts}


@router.get('/admin/week', response=WeekGridSchema)
def week_grid(request, date: str = '', resource: str = ''):
    """一週的行事曆：**Y 軸時間 × X 軸日期**（Google 行事曆那種）。

    `date` 省略＝今天，落在哪一週就回那一週（週一起算，含週末）。
    格子的四種狀態（booked/open/closed/off）由 availability.week_grid 算，前端只上色——
    「哪一格能約」的真相不放前端。
    """
    day = datetime.strptime(date, '%Y-%m-%d').date() if date else timezone.localdate()
    return availability.week_grid(day, resource=resource or None)


@router.get('/admin/day', response=DayGridSchema)
def day_grid(request, date: str = '', resource: str = ''):
    """一天的格子（Y 軸顧問 × X 軸時間）——行事曆的單日版，保留給「只看今天」的用途。"""
    day = datetime.strptime(date, '%Y-%m-%d').date() if date else timezone.localdate()
    grid = availability.day_grid(day, resource=resource or None)
    closed = ClosedDate.objects.filter(date=day, resource='').first()
    return {
        'date': str(day),
        'weekday': _weekday_label(day),
        'times': grid['times'],
        'rows': grid['rows'],
        'closed_note': (closed.reason or '全店公休') if closed else '',
    }


@router.post('/admin/bookings/{booking_id}/{action}', response=BookingSchema)
def transition_booking(request, booking_id: int, action: str):
    """推進狀態：confirm（確認）/ arrive（到店）/ no_show（爽約）/ cancel（取消）/ restore（恢復）。

    `restore`（已取消 → 已預約）走 availability.restore_booking——**會重驗不重疊**，
    格子已被別人約走就擋下來（鐵則優先於反悔）。其餘走 model 的狀態機。
    """
    booking = get_object_or_404(Booking.objects.select_related('customer'), pk=booking_id)
    if action not in Booking.TRANSITIONS:
        raise HttpError(422, f'未知的動作：{action}')
    if booking.status not in Booking.TRANSITIONS[action]['from']:
        return _transition_error(booking, action)
    if action in Booking.RECHECK_ACTIONS:
        try:
            availability.restore_booking(booking)
        except SlotTakenError:
            raise HttpError(422, '這個時段已經被別人約走了，沒辦法恢復這張單（請改約其他時段）')
        return booking
    try:
        booking.apply_transition(action)
    except TransitionError as e:
        raise HttpError(422, str(e))
    return booking


def _transition_error(booking, action):
    t = Booking.TRANSITIONS[action]
    allowed = '/'.join(Booking.Status(s).label for s in t['from'])
    raise HttpError(422, f'「{booking.get_status_display()}」不能{t["verb"]}（只有 {allowed} 可以）')


# ── 排班：當天覆寫（週班表的例外）────────────────────────
# 業界形狀（Cal.com overrides / Calendly date-specific hours / Square custom availability）：
# 一天一筆、可加可減、日期過了自動失效。詳見 repo 根的 `排班設計分析.md`。
@router.get('/admin/day-availability', response=list[DayAvailabilitySchema])
def list_day_availability(request, date_from: str = '', date_to: str = ''):
    """調過班的日子（預設今天以後）。"""
    qs = DateAvailability.objects.all()
    qs = qs.filter(date__gte=date_from) if date_from else qs.filter(date__gte=timezone.localdate())
    if date_to:
        qs = qs.filter(date__lte=date_to)
    return list(qs)


@router.put('/admin/day-availability', response=DayAvailabilitySchema)
def upsert_day_availability(request, payload: DayAvailabilityIn):
    """調某位顧問某一天的班：整天不上班，或給定那天實際上班的時段。

    **已成立的預約神聖**：這次調班若會把有人約的時段關掉 → 422 擋下來並說是哪幾筆
    （業界一致：封鎖只影響未來空格，不自動取消既有預約）。
    """
    day = datetime.strptime(payload.date, '%Y-%m-%d').date()
    try:
        return availability.set_day_availability(
            resource=payload.resource,
            date=day,
            is_off=payload.is_off,
            segments=[s.dict() for s in payload.segments],
            note=payload.note,
        )
    except ShiftConflictError as e:
        raise HttpError(422, f'{e}（{_blocked_summary(e)}）')


@router.delete('/admin/day-availability', response=MessageSchema)
def delete_day_availability(request, resource: str, date: str):
    """把那天的調班拿掉 → 回到常態週班表。"""
    day = datetime.strptime(date, '%Y-%m-%d').date()
    try:
        availability.clear_day_availability(resource=resource, date=day)
    except ShiftConflictError as e:
        raise HttpError(422, f'{e}（{_blocked_summary(e)}）')
    return {'message': f'{date} {resource} 回到常態班表'}


def _blocked_summary(err):
    """受影響的單濃縮成一句話：王小明 10:00、李大器 15:00"""
    return '、'.join(
        f'{b.customer.name} {timezone.localtime(b.start).strftime("%H:%M")}' for b in err.bookings[:5]
    )


@router.get('/admin/rules', response=list[RuleSchema])
def list_rules(request):
    """班表：每位顧問星期幾幾點到幾點、幾分鐘一格。"""
    return list(AvailabilityRule.objects.all())


@router.post('/admin/rules/{rule_id}/toggle', response=RuleSchema)
def toggle_rule(request, rule_id: int):
    """把某位顧問某個時段整條開/關（例：以後週五下午都不接了）。停用不刪。"""
    rule = get_object_or_404(AvailabilityRule, pk=rule_id)
    rule.is_open = not rule.is_open
    rule.save(update_fields=['is_open'])
    return rule


@router.get('/admin/closed-dates', response=list[ClosedDateSchema])
def list_closed_dates(request):
    """公休日清單（今天以後）。"""
    return list(ClosedDate.objects.filter(date__gte=timezone.localdate()))


@router.post('/admin/closed-dates', response=ClosedDateSchema)
def create_closed_date(request, payload: ClosedDateIn):
    """單日公休：那天不收預約（resource 空＝全店休）。已有的單不會自動取消。"""
    obj, created = ClosedDate.objects.get_or_create(
        date=payload.date,
        resource=payload.resource,
        defaults={'reason': payload.reason},
    )
    if not created and payload.reason and obj.reason != payload.reason:
        obj.reason = payload.reason
        obj.save(update_fields=['reason'])
    return obj


@router.delete('/admin/closed-dates/{closed_id}', response=MessageSchema)
def delete_closed_date(request, closed_id: int):
    closed = get_object_or_404(ClosedDate, pk=closed_id)
    label = f'{closed.date} {closed.resource or "全店"}'
    closed.delete()
    return {'message': f'{label} 的公休已取消，那天重新開放'}

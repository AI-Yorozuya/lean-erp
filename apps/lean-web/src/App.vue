<script setup>
// 智能萬事屋・線上預約頁——這是丟進 LINE / bio 的那個連結。
//
// 設計立場（LINE 共存鐵則）：客人**不註冊、不登入**。挑格子 → 留名字＋手機 → 送出，兩步。
// 送出後這一頁就變成他的「我的預約」（網址帶 ?t=<token>）——自己看、自己取消，不用帳號。
//
// **不讓客人挑顧問**（2026-07-27 拍板，Cal.com／Calendly round-robin 的形狀）：
// 兩位顧問賣同一個 30 分諮詢，客人沒有判斷基礎，逼他選等於要他做一個做不了的決定。
// 時段一律走**聯集**（任一位有空就可約）、系統指派，**送出後明白告訴他是誰**。
// 熟客要指名 → 給他**專屬連結** `?r=徐培然`（同 Setmore 的 team booking URL、Cal.com 的個人頁）。
//
// 空格是後端算的（GET /api/v1/booking/slots：週班表 → 扣公休、扣已約、扣過去），
// 前端只負責顯示與挑選。送出時撞到別人剛約走的格子 → 後端回 422，
// 這裡把原句顯示出來並重新載入空格（鐵則的真相在後端，見 apps/booking/availability.py）。
import { ref, computed, watch, onMounted } from 'vue'

const STORE_NAME = '智能萬事屋' // ← 換招牌改這裡

const loading = ref(true)
const errorMsg = ref('')
const info = ref({ service: '', slot_minutes: 30, resources: [], window: {}, self_cancel_hours: 12 })
const slots = ref([])

// 熟客專屬連結 `?r=徐培然` 才會鎖定某位；一般客人是空的＝聯集，畫面上沒有選人這件事。
const pinnedResource = ref(new URL(window.location.href).searchParams.get('r') || '')
const pickedDate = ref('')
const pickedSlot = ref(null)
const calendarOpen = ref(false)   // 日期條 ⇄ 月曆（Square 形）

const form = ref({ name: '', phone: '', note: '' })
const submitting = ref(false)
const formError = ref('')

// 送出成功後（或帶 ?t= 進來）看到的那張單。
const ticket = ref(null)
const ticketGone = ref(false)   // ?t= 連結失效（打錯/單子不在了）——要講清楚，不能靜靜退回預約流程
const cancelError = ref('')
const copied = ref(false)

// ── 讀空格 ────────────────────────────
async function loadSlots() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await fetch('/api/v1/booking/slots')
    if (!res.ok) throw new Error('slots failed')
    const data = await res.json()
    info.value = data
    slots.value = data.slots
  } catch (e) {
    errorMsg.value = '時段載入失敗,請重新整理'
    console.error(e)
  } finally {
    loading.value = false
  }
}

// 專屬連結鎖定某位顧問時只看他的；否則全部顧問一起看。
const visibleSlots = computed(() =>
  pinnedResource.value ? slots.value.filter((s) => s.resource === pinnedResource.value) : slots.value,
)

// **聯集**：同一個時間只出一顆（任一位有空就是可約，送出時指派有空的那位）。
// 一位空、一位被約走 → 留空的那顆。
const slotPool = computed(() => {
  if (pinnedResource.value) return visibleSlots.value
  const best = new Map()
  for (const s of visibleSlots.value) {
    const key = `${s.date} ${s.time}`
    const cur = best.get(key)
    if (!cur || (cur.taken && !s.taken)) best.set(key, s)
  }
  return [...best.values()].sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
})

// ── 日期：可約窗的每一天都列（約滿的那天也留著，半透明）──
// 一次只挑一天，客人腦裡就是「哪天方便 → 那天還有幾點」。整片矩陣是老闆排班的形狀，不是客人的。
const days = computed(() => {
  const w = info.value.window || {}
  if (!w.first || !w.last) return []
  const byDate = new Map()
  for (const s of slotPool.value) {
    if (!byDate.has(s.date)) byDate.set(s.date, { open: 0 })
    if (!s.taken) byDate.get(s.date).open += 1
  }
  const out = []
  const cur = new Date(`${w.first}T00:00:00`)
  const last = new Date(`${w.last}T00:00:00`)
  while (cur <= last && out.length < 31) {
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
    const d = byDate.get(iso)
    if (d) out.push({ date: iso, weekday: '週' + '日一二三四五六'[cur.getDay()], label: `${cur.getMonth() + 1}/${cur.getDate()}`, open: d.open })
    cur.setDate(cur.getDate() + 1)
  }
  return out
})
const dayMap = computed(() => new Map(days.value.map((d) => [d.date, d])))

// 存量色條（Booksy 形：綠 +10／黃 6–10／橘 1–5）——比「還有 N 個時段」的文字好讀。
const barClass = (n) => (n === 0 ? 'none' : n >= 10 ? 'hi' : n >= 6 ? 'mid' : 'lo')

// 那天的格子，分上午／下午（台灣慣例：TinyBook 三欄、醫院上午診/下午診；我們中間本來就有午休）。
// 被約走的不列出來——跟我們同型的預約制產品沒有例外（夯客：「依照空檔提供時間」）。
const dayParts = computed(() => {
  const open = slotPool.value.filter((s) => s.date === pickedDate.value && !s.taken)
  return [
    { label: '上午', slots: open.filter((s) => s.time < '12:00') },
    { label: '下午', slots: open.filter((s) => s.time >= '12:00') },
  ].filter((p) => p.slots.length)
})

// 月曆用：可約窗跨到的月份（我們窗只有兩週，最多兩個月）。
const months = computed(() => {
  const seen = new Set()
  return days.value.map((d) => d.date.slice(0, 7)).filter((m) => !seen.has(m) && seen.add(m))
})
// 每個月各自算格子（可約窗跨月時兩個月都要畫出來）
function cellsOf(ym) {
  const [y, m] = ym.split('-').map(Number)
  const cells = Array.from({ length: new Date(y, m - 1, 1).getDay() }, () => null)
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    cells.push({ d, date: iso, open: dayMap.value.get(iso)?.open ?? 0 })
  }
  return cells
}
const monthLabel = (ym) => `${Number(ym.slice(5))} 月`

const mmdd = (d) => (d ? d.slice(5).replace('-', '/') : '')
const dayLabel = (date) => {
  const d = dayMap.value.get(date)
  return d ? `${d.label}（${d.weekday}）` : ''
}

// 逃生口：這天約滿時，下一個還有空的日子是哪天（十一家產品全都有這個，我們原本沒有）。
const nextOpenDay = computed(() => days.value.find((d) => d.date > pickedDate.value && d.open > 0) || null)

// 沒選日期、或選的那天已不在清單裡 → 落到第一個還有空位的日子。
function ensureDate() {
  const list = days.value
  if (!list.length) { pickedDate.value = ''; return }
  if (list.some((d) => d.date === pickedDate.value)) return
  pickedDate.value = (list.find((d) => d.open > 0) || list[0]).date
}
watch([days], ensureDate, { immediate: true })

function pickDate(d) {
  pickedDate.value = d
  pickedSlot.value = null
}
function goNextOpen() {
  if (nextOpenDay.value) pickDate(nextOpenDay.value.date)
}
// 熟客連結想改回「任一位顧問」（讓他有退路，不用自己刪網址參數）
function unpinResource() {
  pinnedResource.value = ''
  const url = new URL(window.location.href)
  url.searchParams.delete('r')
  window.history.replaceState({}, '', url)
  pickedSlot.value = null
  ensureDate()
}
function pickSlot(s) {
  pickedSlot.value = s
  formError.value = ''
  setTimeout(() => document.getElementById('form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)
}

// ── 送出預約 ──────────────────────────
async function submit() {
  formError.value = ''
  if (!form.value.name.trim()) { formError.value = '請留下你的名字'; return }
  if (form.value.phone.trim().length < 6) { formError.value = '請留一支能聯絡到你的手機'; return }
  submitting.value = true
  try {
    const res = await fetch('/api/v1/booking/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.value.name.trim(),
        phone: form.value.phone.trim(),
        resource: pickedSlot.value.resource,
        start: pickedSlot.value.start,
        note: form.value.note.trim(),
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      // 多半是「這個時段剛剛被約走了」——顯示後端原句、重新載入空格。
      formError.value = data.detail || '送出失敗,請再試一次'
      pickedSlot.value = null
      await loadSlots()
      return
    }
    ticket.value = {
      booking: data.booking,
      can_self_cancel: data.can_self_cancel,
      self_cancel_hours: data.self_cancel_hours,
    }
    // 把憑證寫進網址：這一頁從此就是他的「我的預約」（存書籤、回頭再看都在）。
    const url = new URL(window.location.href)
    url.searchParams.set('t', data.cancel_token)
    window.history.replaceState({}, '', url)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (e) {
    formError.value = '送出失敗,請檢查網路後再試'
    console.error(e)
  } finally {
    submitting.value = false
  }
}

// ── 我的預約（?t=token）────────────────
const myToken = () => new URL(window.location.href).searchParams.get('t') || ''

async function loadTicket(token) {
  try {
    const res = await fetch(`/api/v1/booking/tickets/${token}`)
    if (!res.ok) {
      // 連結失效（網址少貼一段、或單子不在了）——說一聲、把壞掉的 ?t 拿掉，再讓他往下約。
      ticketGone.value = true
      const url = new URL(window.location.href)
      url.searchParams.delete('t')
      window.history.replaceState({}, '', url)
      return
    }
    ticket.value = await res.json()
  } catch (e) {
    console.error(e)
  }
}

async function cancelMine() {
  cancelError.value = ''
  try {
    const res = await fetch(`/api/v1/booking/tickets/${myToken()}/cancel`, { method: 'POST' })
    const data = await res.json()
    if (!res.ok) { cancelError.value = data.detail || '取消失敗'; return }
    ticket.value = data
    await loadSlots()
  } catch (e) {
    cancelError.value = '取消失敗,請稍後再試'
    console.error(e)
  }
}

function bookAnother() {
  const url = new URL(window.location.href)
  url.searchParams.delete('t')
  window.history.replaceState({}, '', url)
  ticket.value = null
  pickedSlot.value = null
  form.value = { name: '', phone: '', note: '' }
  loadSlots()
}

async function copyMyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch (e) {
    console.error(e)
  }
}

// ── 加入行事曆（.ics）──客人約完最常想做的下一件事。
// 檔案就地生成（浮動本地時間——單一時區的台灣生意夠用，不搞 TZID）。
function icsStamp(dateStr, timeStr, addMin = 0) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  const [h, mi] = timeStr.split(':').map(Number)
  const t = new Date(y, mo - 1, d, h, mi + addMin)
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}T${p(t.getHours())}${p(t.getMinutes())}00`
}
function downloadIcs() {
  const b = ticket.value.booking
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${STORE_NAME}//booking//ZH`,
    'BEGIN:VEVENT',
    `UID:${myToken() || b.id}@booking`,
    `DTSTART:${icsStamp(b.date, b.time)}`,
    `DTEND:${icsStamp(b.date, b.time, info.value.slot_minutes || 30)}`,
    `SUMMARY:${b.service}｜${STORE_NAME}`,
    `DESCRIPTION:${b.resource ? `顧問 ${b.resource}\\n` : ''}我的預約：${window.location.href}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `預約-${b.date}.ics`
  a.click()
  URL.revokeObjectURL(a.href)
}

onMounted(async () => {
  const token = myToken()
  if (token) await loadTicket(token)
  await loadSlots()
})
</script>

<template>
  <div class="page">
    <header class="hd">
      <div class="wrap hd-in">
        <a class="logo rd-serif" href="#top"><img src="/bearhead.png" alt="" class="logo-img" />{{ STORE_NAME }}</a>
        <span class="hd-note">線上預約</span>
      </div>
    </header>

    <main id="top" class="wrap main">
      <!-- ══ 我的預約（送出後 / 帶 ?t= 進來）══ -->
      <section v-if="ticket" class="card done">
        <div class="rd-kicker">我的預約</div>
        <h1 class="rd-serif h1">
          {{ ticket.booking.status === 'CANCELLED' ? '這筆預約已取消'
            : ticket.booking.status === 'PENDING' ? '收到了，等我們確認'
            : '已為你保留' }}
        </h1>

        <dl class="detail">
          <div><dt>時間</dt><dd class="rd-num">{{ ticket.booking.date }}（{{ ticket.booking.weekday }}）{{ ticket.booking.time }}</dd></div>
          <div><dt>顧問</dt><dd>{{ ticket.booking.resource || '—' }}</dd></div>
          <div><dt>項目</dt><dd>{{ ticket.booking.service }}（{{ info.slot_minutes }} 分鐘）</dd></div>
          <div><dt>姓名</dt><dd>{{ ticket.booking.customer.name }}</dd></div>
          <div><dt>電話</dt><dd class="rd-num">{{ ticket.booking.customer.phone }}</dd></div>
          <div v-if="ticket.booking.note"><dt>備註</dt><dd>{{ ticket.booking.note }}</dd></div>
          <div><dt>狀態</dt><dd>{{ ticket.booking.status_display }}</dd></div>
        </dl>

        <p v-if="ticket.booking.status === 'PENDING'" class="hint">
          我們確認後會跟你聯絡。這一頁就是你的預約憑證——存起來，隨時能回來看。
        </p>

        <p v-if="cancelError" class="err">{{ cancelError }}</p>

        <div class="acts">
          <button v-if="ticket.can_self_cancel" class="rd-btn ghost" @click="cancelMine">取消這筆預約</button>
          <button v-if="ticket.booking.status !== 'CANCELLED'" class="rd-btn soft" @click="downloadIcs">加入行事曆</button>
          <button class="rd-btn soft" @click="copyMyLink">{{ copied ? '已複製連結' : '複製這頁連結' }}</button>
          <button class="rd-btn" @click="bookAnother">再約一個時段</button>
        </div>
        <p v-if="!ticket.can_self_cancel && ticket.booking.status !== 'CANCELLED'" class="tiny">
          開始前 {{ ticket.self_cancel_hours }} 小時內就不能自己取消了，要改的話直接聯絡我們。
        </p>
      </section>

      <!-- ══ 預約流程 ══ -->
      <template v-else>
        <p v-if="ticketGone" class="notice">
          這個預約連結已失效或不存在——可能網址少貼了一段。想確認原本那筆的話直接聯絡我們；也可以往下再約一個時段。
        </p>
        <section class="hero">
          <div class="rd-kicker">{{ info.service || '顧問服務' }} · {{ info.slot_minutes }} 分鐘</div>
          <h1 class="rd-serif h1">挑一個時段，<br />我們把時間留給你。</h1>
          <p class="lead">
            線上挑格子就好，不用註冊、不用來回喬時間。
            <template v-if="info.window.first">可約範圍：{{ mmdd(info.window.first) }} – {{ mmdd(info.window.last) }}。</template>
          </p>
        </section>

        <p v-if="loading" class="empty">時段載入中…</p>
        <p v-else-if="errorMsg" class="empty err">{{ errorMsg }}</p>

        <template v-else>
          <!-- 1 挑時段。**沒有選顧問這件事**——時段走聯集、系統指派，送出後才說是誰。 -->
          <section class="card">
            <div class="step"><span class="num">1</span><h2 class="rd-serif h2">哪一天、幾點？</h2></div>

            <!-- 熟客的專屬連結（?r=）才會出現這一列，並給他改回任一位的退路 -->
            <p v-if="pinnedResource" class="pinned">
              指定顧問：<strong>{{ pinnedResource }}</strong>
              <button type="button" class="linkish" @click="unpinResource">改成任一位顧問（時段比較多）</button>
            </p>

            <p v-if="!days.length" class="empty">
              {{ pinnedResource ? `${pinnedResource} 最近沒有開放的時段了。` : '最近沒有開放的時段了，過幾天再看看。' }}
            </p>

            <template v-else>
              <!-- 日期：橫向條（預設）⇄ 月曆（想跳遠時展開）。約滿的日子留著、半透明。 -->
              <div v-if="!calendarOpen" class="days">
                <button
                  v-for="d in days"
                  :key="d.date"
                  type="button"
                  class="day"
                  :class="{ on: pickedDate === d.date, full: !d.open }"
                  @click="pickDate(d.date)"
                >
                  <span class="dow">{{ d.weekday }}</span>
                  <span class="dnum rd-num">{{ d.label }}</span>
                  <span class="bar" :class="barClass(d.open)"></span>
                </button>
              </div>

              <div v-else class="cal">
                <div v-for="ym in months" :key="ym" class="calmonth">
                  <div class="calhd rd-serif">{{ monthLabel(ym) }}</div>
                  <div class="calgrid">
                    <span v-for="w in ['日','一','二','三','四','五','六']" :key="w" class="calwd">{{ w }}</span>
                    <template v-for="(c, i) in cellsOf(ym)" :key="i">
                      <span v-if="!c" class="calpad"></span>
                      <button
                        v-else
                        type="button"
                        class="calday"
                        :class="{ on: pickedDate === c.date }"
                        :disabled="!c.open"
                        @click="pickDate(c.date)"
                      >{{ c.d }}</button>
                    </template>
                  </div>
                </div>
                <p class="tiny">灰掉的日子沒有開放預約。</p>
              </div>

              <button type="button" class="expand" @click="calendarOpen = !calendarOpen">
                {{ calendarOpen ? '收合成日期條' : '展開月曆，挑遠一點的日子' }}
              </button>

              <!-- 那天的時間：分上午／下午。被約走的不列（只列真的能約的）。 -->
              <template v-if="dayParts.length">
                <div v-for="p in dayParts" :key="p.label" class="part">
                  <p class="partlbl">{{ p.label }}</p>
                  <div class="times">
                    <button
                      v-for="s in p.slots"
                      :key="s.resource + s.start"
                      type="button"
                      class="time"
                      :class="{ on: pickedSlot && pickedSlot.start === s.start }"
                      @click="pickSlot(s)"
                    >
                      <span class="rd-num t">{{ s.time }}</span>
                    </button>
                  </div>
                </div>
              </template>

              <!-- 逃生口：這天約滿了不是死路，直接指下一個有空的日子 -->
              <div v-else class="deadend">
                <p>{{ dayLabel(pickedDate) }} 的時段都被約走了。</p>
                <button v-if="nextOpenDay" type="button" class="rd-btn soft" @click="goNextOpen">
                  看下一個有空的日子（{{ nextOpenDay.label }} {{ nextOpenDay.weekday }}）
                </button>
                <p v-else class="tiny">最近兩週都滿了，直接聯絡我們幫你安排。</p>
              </div>
            </template>
          </section>

          <!-- 2 留資料 -->
          <section id="form" class="card" :class="{ dim: !pickedSlot }">
            <div class="step"><span class="num">2</span><h2 class="rd-serif h2">留一下你的聯絡方式</h2></div>

            <!-- 指派給誰在送出前就講明白（Fresha 形）——別讓客人到最後都不知道要見誰 -->
            <p v-if="pickedSlot" class="picked">
              已選：<strong class="rd-num">{{ dayLabel(pickedSlot.date) }} {{ pickedSlot.time }}</strong>
              · {{ info.slot_minutes }} 分鐘<br />
              <span class="who">由 <strong>{{ pickedSlot.resource }}</strong> 為你服務</span>
            </p>
            <p v-else class="hint">先在上面挑一個時段。</p>

            <div class="fields">
              <label class="field">
                <span class="lbl">你的名字 <i>*</i></span>
                <input v-model="form.name" type="text" maxlength="100" placeholder="王小明" :disabled="!pickedSlot" />
              </label>
              <label class="field">
                <span class="lbl">手機 <i>*</i></span>
                <input v-model="form.phone" type="tel" maxlength="30" placeholder="0912-345-678" :disabled="!pickedSlot" />
              </label>
              <label class="field wide">
                <span class="lbl">想聊什麼？（選填）</span>
                <textarea v-model="form.note" rows="3" maxlength="500" placeholder="例：想討論導入 AI 的第一步" :disabled="!pickedSlot" />
              </label>
            </div>

            <p v-if="formError" class="err">{{ formError }}</p>

            <button class="rd-btn submit" :disabled="!pickedSlot || submitting" @click="submit">
              {{ submitting ? '送出中…' : '送出預約' }}
            </button>
            <p class="tiny">送出後我們會確認並跟你聯絡。開始前 {{ info.self_cancel_hours }} 小時以上都可以自己取消。</p>
          </section>
        </template>
      </template>
    </main>

    <footer class="foot">
      <div class="wrap">
        <div class="foot-brand rd-serif"><img src="/bearhead.png" alt="" class="foot-logo" />{{ STORE_NAME }}</div>
        <p class="tiny">線上預約 · 不用註冊，挑格子留電話就好。</p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.page { min-height: 100vh; display: flex; flex-direction: column; }
.wrap { max-width: 720px; margin: 0 auto; padding: 0 20px; width: 100%; }

/* header */
.hd { border-bottom: 1px solid var(--line); background: #fff; position: sticky; top: 0; z-index: 10; }
.hd-in { display: flex; align-items: center; justify-content: space-between; height: 60px; }
.logo { display: flex; align-items: center; gap: 10px; font-size: 19px; font-weight: 600; }
.logo-img { width: 28px; height: 28px; }
.hd-note { font-size: 13px; color: var(--ink400); letter-spacing: 1px; }

.main { flex: 1; padding-top: 28px; padding-bottom: 48px; }

/* hero */
.hero { margin-bottom: 22px; }
.h1 { font-size: 30px; line-height: 1.35; margin: 10px 0 12px; }
.lead { color: var(--ink600); font-size: 15px; line-height: 1.75; margin: 0; }

/* cards */
.card {
  background: #fff; border: 1px solid var(--line); border-radius: var(--r);
  padding: 22px; margin-bottom: 16px;
}
.card.dim { background: #fcfaf7; }
.step { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; }
.num {
  width: 24px; height: 24px; border-radius: 100px; background: var(--accent); color: #fff;
  font: 600 13px 'Plus Jakarta Sans', sans-serif; display: inline-flex; align-items: center; justify-content: center;
}
.h2 { font-size: 17px; margin: 0; }

/* 熟客專屬連結那一列 */
.pinned { background: var(--cream); border-radius: 10px; padding: 10px 14px; font-size: 14px; color: var(--ink700); margin: 0 0 16px; }
.pinned strong { color: var(--ink900); }
.linkish { background: none; border: 0; color: var(--accent-ink); font: 400 13px 'Noto Sans TC', sans-serif; cursor: pointer; text-decoration: underline; padding: 0; margin-left: 10px; }

/* 日期條（橫捲，一次挑一天）＋存量色條 */
.days { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 10px; }
.day {
  flex: 0 0 auto; width: 76px; padding: 10px 0 8px; border: 1px solid var(--line2); background: #fff;
  border-radius: 12px; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 3px;
  transition: all 0.15s;
}
.day:hover { border-color: var(--accent); }
.day.on { background: var(--cream); border-color: var(--accent); }
.day.full { opacity: 0.45; }
.dow { font-size: 12px; color: var(--ink400); }
.dnum { font-size: 15px; font-weight: 600; color: var(--ink900); }
.bar { width: 36px; height: 3px; border-radius: 2px; margin-top: 4px; background: var(--line2); }
.bar.hi { background: #3f9e63; }
.bar.mid { background: #d9a520; }
.bar.lo { background: #c9762b; }

/* 月曆（想跳遠時展開）*/
.cal { display: flex; flex-wrap: wrap; gap: 20px; }
.calmonth { flex: 1 1 240px; }
.calhd { font-size: 15px; font-weight: 700; color: var(--ink900); margin-bottom: 8px; }
.calgrid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.calwd { text-align: center; font-size: 11px; color: var(--ink400); padding-bottom: 3px; }
.calpad { aspect-ratio: 1; }
.calday {
  aspect-ratio: 1; border: 0; border-radius: 9px; background: var(--cream); cursor: pointer;
  font: 600 14px 'Noto Sans TC', sans-serif; color: var(--ink900); transition: all 0.12s;
}
.calday:hover:not(:disabled) { background: var(--line2); }
.calday:disabled { background: transparent; color: var(--ink300); cursor: default; font-weight: 400; }
.calday.on { background: var(--accent); color: #fff; }

.expand {
  width: 100%; margin: 12px 0 16px; padding: 9px; border: 1px dashed var(--line2); border-radius: 10px;
  background: none; color: var(--ink600); font: 500 13px 'Noto Sans TC', sans-serif; cursor: pointer;
}
.expand:hover { border-color: var(--accent); color: var(--accent-ink); }

/* 那天的時間：分上午／下午，滿寬整列（手機好按——Fresha 拿密度換點擊面積）*/
.part + .part { margin-top: 14px; }
.partlbl { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; color: var(--ink400); margin: 0 0 8px; }
.times { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.time {
  border: 1px solid var(--line2); background: #fff; border-radius: 10px; padding: 14px 6px; cursor: pointer;
  display: flex; justify-content: center; transition: all 0.15s;
}
.time:hover { border-color: var(--accent); }
.time.on { background: var(--accent); border-color: var(--accent); }
.time.on .t { color: #fff; }
.t { font-size: 15px; font-weight: 600; color: var(--ink900); }

/* 逃生口 */
.deadend { background: var(--cream); border-radius: 12px; padding: 18px; text-align: center; }
.deadend p { margin: 0 0 12px; font-size: 14px; color: var(--ink700); }
.deadend .tiny { margin: 0; }

/* 表單 */
.picked { background: var(--cream); border-radius: 10px; padding: 12px 14px; font-size: 14px; color: var(--ink700); margin: 0 0 16px; line-height: 1.7; }
.picked .who { color: var(--ink600); font-size: 13px; }
.picked .who strong { color: var(--ink900); }
.hint { font-size: 14px; color: var(--ink400); margin: 0 0 16px; }
.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field.wide { grid-column: 1 / -1; }
.lbl { font-size: 13px; color: var(--ink600); }
.lbl i { color: var(--accent); font-style: normal; }
input, textarea {
  border: 1px solid var(--line2); border-radius: 10px; padding: 11px 13px; font: 400 15px 'Noto Sans TC', sans-serif;
  color: var(--ink900); background: #fff; width: 100%; resize: vertical;
}
input:focus, textarea:focus { outline: none; border-color: var(--accent); }
input:disabled, textarea:disabled { background: #f6f3ee; color: var(--ink300); cursor: not-allowed; }
.submit { width: 100%; margin-top: 18px; }
.submit:disabled { background: var(--line2); cursor: not-allowed; }
.tiny { font-size: 12px; color: var(--ink400); margin: 10px 0 0; line-height: 1.7; }
.err { color: #b4342a; font-size: 14px; margin: 12px 0 0; }
.empty { text-align: center; color: var(--ink400); padding: 32px 0; font-size: 15px; }
.notice {
  background: var(--cream); border: 1px solid var(--line2); border-radius: 12px;
  padding: 12px 16px; font-size: 14px; color: var(--ink700); margin: 0 0 18px; line-height: 1.7;
}

/* 我的預約 */
.done .h1 { font-size: 26px; margin-bottom: 18px; }
.detail { margin: 0 0 18px; display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.detail > div { display: flex; background: #fff; }
.detail dt { width: 88px; flex: 0 0 auto; background: var(--cream); padding: 11px 14px; font-size: 13px; color: var(--ink600); margin: 0; }
.detail dd { flex: 1; padding: 11px 14px; margin: 0; font-size: 15px; color: var(--ink900); }
.acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.acts .rd-btn { flex: 1 1 auto; padding: 12px 20px; font-size: 14px; }
.rd-btn.soft { background: var(--soft); color: var(--ink); }
.rd-btn.ghost { background: #fff; color: #b4342a; border: 1px solid var(--line2); }

/* footer */
.foot { border-top: 1px solid var(--line); background: var(--cream); padding: 28px 0; text-align: center; }
.foot-brand { display: inline-flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; }
.foot-logo { width: 22px; height: 22px; }

@media (max-width: 560px) {
  .h1 { font-size: 25px; }
  .fields { grid-template-columns: 1fr; }
  .card { padding: 18px 16px; }
  .acts .rd-btn { flex: 1 1 100%; }
}
</style>

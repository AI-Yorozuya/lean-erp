<script setup>
// 智能萬事屋・線上預約頁——這是丟進 LINE / bio 的那個連結。
//
// 設計立場（LINE 共存鐵則）：客人**不註冊、不登入**。挑格子 → 留名字＋手機 → 送出，三步。
// 送出後這一頁就變成他的「我的預約」（網址帶 ?t=<token>）——自己看、自己取消，不用帳號。
//
// 空格是後端算的（GET /api/v1/booking/slots：週班表 → 扣公休、扣已約、扣過去），
// 前端只負責顯示與挑選。送出時撞到別人剛約走的格子 → 後端回 422，
// 這裡把原句顯示出來並重新載入空格（鐵則的真相在後端，見 apps/booking/availability.py）。
//
// 原本這裡是電商櫥窗（選物小舖）——這間店做的是預約，所以前台換成預約頁；
// 舊版還在 git 歷史裡，要拿回來隨時可以。
import { ref, computed, watch, onMounted } from 'vue'

const STORE_NAME = '智能萬事屋' // ← 換招牌改這裡

const loading = ref(true)
const errorMsg = ref('')
const info = ref({ service: '', slot_minutes: 30, resources: [], window: {}, self_cancel_hours: 12 })
const slots = ref([])

const pickedResource = ref('')   // '' = 都可以
const pickedDate = ref('')
const pickedSlot = ref(null)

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

// 依「選的顧問」篩過的空格。
const visibleSlots = computed(() =>
  pickedResource.value ? slots.value.filter((s) => s.resource === pickedResource.value) : slots.value,
)

// 「都可以」＝客人不在意誰接——同一時間兩位都有空就只出**一顆**（按鈕直接少一半），
// 送出時就指派那位。指定了顧問才逐位顯示。
// 同一時間「一位空、一位被約走」→ 留空的那顆（有人能接就是可約）。
const slotPool = computed(() => {
  if (pickedResource.value) return visibleSlots.value
  const best = new Map()
  for (const s of visibleSlots.value) {
    const key = `${s.date} ${s.time}`
    const cur = best.get(key)
    if (!cur || (cur.taken && !s.taken)) best.set(key, s)
  }
  return [...best.values()].sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
})

// ── 日期條：可約窗的每一天都列（沒空位的那天也在，標「已滿」）──
// 為什麼不是整片 14 天 × 12 列的矩陣：一次只挑一天，客人腦裡就是「哪天方便 → 那天還有幾點」。
const days = computed(() => {
  const w = info.value.window || {}
  if (!w.first || !w.last) return []
  const byDate = new Map()
  for (const s of slotPool.value) {
    if (!byDate.has(s.date)) byDate.set(s.date, { open: 0, total: 0 })
    const d = byDate.get(s.date)
    d.total += 1
    if (!s.taken) d.open += 1
  }
  const out = []
  const cur = new Date(`${w.first}T00:00:00`)
  const last = new Date(`${w.last}T00:00:00`)
  while (cur <= last && out.length < 21) {
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
    const d = byDate.get(iso)
    if (d) out.push({ date: iso, weekday: '週' + '日一二三四五六'[cur.getDay()], label: `${cur.getMonth() + 1}/${cur.getDate()}`, open: d.open })
    cur.setDate(cur.getDate() + 1)
  }
  return out
})

// 選定那天的所有格子（含被約走的——灰著，讓客人看得到這天多滿）。
const daySlots = computed(() =>
  slotPool.value.filter((s) => s.date === pickedDate.value).sort((a, b) => a.time.localeCompare(b.time)),
)

const mmdd = (d) => (d ? d.slice(5).replace('-', '/') : '')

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
function pickResource(r) {
  pickedResource.value = r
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
          <!-- 1 挑時段（顧問只是篩選，不是獨立步驟——跟日期/時間同一塊）-->
          <section class="card">
            <div class="step"><span class="num">1</span><h2 class="rd-serif h2">哪一天、幾點？</h2></div>

            <div class="chips who">
              <button type="button" class="chip" :class="{ on: pickedResource === '' }" @click="pickResource('')">都可以</button>
              <button
                v-for="r in info.resources"
                :key="r"
                type="button"
                class="chip"
                :class="{ on: pickedResource === r }"
                @click="pickResource(r)"
              >{{ r }}</button>
            </div>

            <p v-if="!days.length" class="empty">這位顧問最近沒有開放的時段了，換一位或過幾天再看看。</p>

            <template v-else>
              <!-- 日期條：一次挑一天（沒空位的那天也留著標「已滿」，客人才知道不是沒開）-->
              <div class="days">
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
                  <span class="dcnt">{{ d.open ? `${d.open} 個時段` : '已滿' }}</span>
                </button>
              </div>

              <!-- 那天的時間：被約走的照樣列出來（灰、不可點）——看得到這天多滿 -->
              <div class="times">
                <button
                  v-for="s in daySlots"
                  :key="s.resource + s.start"
                  type="button"
                  class="time"
                  :class="{ on: pickedSlot && pickedSlot.start === s.start, taken: s.taken }"
                  :disabled="s.taken"
                  :title="s.taken ? '這個時段已經有人約了' : ''"
                  @click="pickSlot(s)"
                >
                  <span class="rd-num t">{{ s.time }}</span>
                </button>
              </div>
            </template>
          </section>

          <!-- 2 留資料 -->
          <section id="form" class="card" :class="{ dim: !pickedSlot }">
            <div class="step"><span class="num">2</span><h2 class="rd-serif h2">留一下你的聯絡方式</h2></div>

            <p v-if="pickedSlot" class="picked">
              已選：<strong class="rd-num">{{ pickedSlot.date }}（{{ pickedSlot.weekday }}）{{ pickedSlot.time }}</strong>
              · {{ pickedSlot.resource }} · {{ info.slot_minutes }} 分鐘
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

/* 顧問 chips（時段卡裡的篩選列，下面接日期條）*/
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chips.who { margin-bottom: 16px; }
.chip {
  border: 1px solid var(--line2); background: #fff; color: var(--ink700);
  font: 500 14px 'Noto Sans TC', sans-serif; padding: 9px 18px; border-radius: 100px; cursor: pointer;
  transition: all 0.15s;
}
.chip:hover { border-color: var(--accent); color: var(--accent-ink); }
.chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }

/* 日期條（橫捲，一次挑一天）*/
.days { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 10px; margin-bottom: 16px; }
.day {
  flex: 0 0 auto; width: 76px; padding: 10px 0; border: 1px solid var(--line2); background: #fff;
  border-radius: 12px; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 3px;
  transition: all 0.15s;
}
.day:hover { border-color: var(--accent); }
.day.on { background: var(--cream); border-color: var(--accent); }
.day.full { opacity: 0.5; }
.dow { font-size: 12px; color: var(--ink400); }
.dnum { font-size: 15px; font-weight: 600; color: var(--ink900); }
.dcnt { font-size: 11px; color: var(--ink400); }

/* 那天的時間格（已被約走的照樣列出來，灰、不可點——同小樹屋）*/
.times { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 8px; }
.time {
  border: 1px solid var(--line2); background: #fff; border-radius: 10px; padding: 11px 6px; cursor: pointer;
  display: flex; justify-content: center; transition: all 0.15s;
}
.time:hover:not(.taken) { border-color: var(--accent); }
.time.on { background: var(--accent); border-color: var(--accent); }
.time.on .t { color: #fff; }
.time.taken { background: #f4f0ea; border-color: transparent; cursor: not-allowed; }
.time.taken .t { color: var(--ink300); text-decoration: line-through; }
.t { font-size: 15px; font-weight: 600; color: var(--ink900); }

/* 表單 */
.picked { background: var(--cream); border-radius: 10px; padding: 10px 14px; font-size: 14px; color: var(--ink700); margin: 0 0 16px; }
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

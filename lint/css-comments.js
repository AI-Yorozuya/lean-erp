import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const RULES = JSON.parse(readFileSync(new URL('./allowed-comments.json', import.meta.url), 'utf8'))
const ALLOWED = RULES.patterns.map((p) => new RegExp(p))
const ROOTS = ['apps/lean-admin/src', 'apps/lean-web/src']

const args = process.argv.slice(2)
const files = (args.length ? args : execFileSync('git', ['ls-files', ...ROOTS], { encoding: 'utf8' }).split('\n'))
  .filter((f) => /\.(css|vue)$/.test(f) && !/\/components\/ui\//.test(f) && ROOTS.some((r) => f.startsWith(`${r}/`)))

let bad = 0
for (const f of files) {
  let text
  try { text = readFileSync(f, 'utf8') } catch { continue }
  const blocks = f.endsWith('.vue')
    ? [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => ({ body: m[1], at: m.index + m[0].indexOf(m[1]) }))
    : [{ body: text, at: 0 }]
  for (const { body, at } of blocks) {
    for (const m of body.matchAll(/\/\*([\s\S]*?)\*\//g)) {
      const said = m[1].split('\n').map((l) => l.replace(/^\s*\*?\s?/, '').trim()).filter(Boolean).join(' ').trim()
      if (ALLOWED.some((re) => re.test(said))) continue
      const line = text.slice(0, at + m.index).split('\n').length
      const shown = said.length > 40 ? `${said.slice(0, 40)}…` : said
      console.log(`${f}:${line}  ${RULES.message.replace('{text}', shown)}`)
      bad++
    }
  }
}
if (bad) { console.log(`✗ CSS 註解 ${bad} 處`); process.exit(1) }

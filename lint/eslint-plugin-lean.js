import { readFileSync } from 'node:fs'

const RULES = JSON.parse(readFileSync(new URL('./allowed-comments.json', import.meta.url), 'utf8'))
const ALLOWED = RULES.patterns.map((p) => new RegExp(p))

const commentText = (raw) => raw
  .split('\n')
  .map((l) => l.replace(/^\s*\*?\s?/, '').trim())
  .filter(Boolean)
  .join(' ')
  .trim()
const allowed = (text) => ALLOWED.some((re) => re.test(text))
const short = (text) => (text.length > 40 ? `${text.slice(0, 40)}…` : text)

const noComments = {
  meta: { type: 'problem', schema: [], messages: { comment: RULES.message.replace('{text}', '{{text}}') } },
  create(context) {
    const sc = context.sourceCode
    const check = (node, raw) => {
      const text = commentText(raw)
      if (!allowed(text)) context.report({ loc: node.loc, messageId: 'comment', data: { text: short(text) } })
    }
    return {
      Program() {
        sc.getAllComments().forEach((c) => check(c, c.value))
        const body = sc.ast.templateBody
        if (body && body.comments) body.comments.forEach((c) => check(c, c.value))
      },
    }
  },
}

const PALETTE = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone'
const HARDCODED = new RegExp(`(?:^|\\s|:)(?:bg|text|border|ring|fill|stroke|outline|from|via|to|shadow|decoration|divide|accent|caret)-(?:\\[#[0-9a-fA-F]{3,8}\\]|(?:${PALETTE})-\\d{2,3}|black|white)(?=\\s|$|/)`)

const noHardcodedColor = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      color: '這裡把顏色寫死了：「{{cls}}」。正確的做法：用 theme.css 的 token（bg-primary、text-muted-foreground、bg-destructive…），沒有合適的就在 theme.css 加一個 token，前台、後台各自的 theme.css 都要看。規則在工程作法〈前端做法〉第一節「顏色和尺寸走 token，不寫死」。不確定該用哪個 token，停下來問人，不要寫死。',
    },
  },
  create(context) {
    const sc = context.sourceCode
    if (!sc.parserServices?.defineTemplateBodyVisitor) return {}
    const look = (node, value) => {
      const m = String(value).match(HARDCODED)
      if (m) context.report({ node, messageId: 'color', data: { cls: m[0].trim().replace(/^:/, '') } })
    }
    const strings = (n, out = []) => {
      if (!n || typeof n !== 'object') return out
      if (n.type === 'Literal' && typeof n.value === 'string') out.push(n)
      else if (n.type === 'TemplateElement') out.push({ ...n, value: n.value.cooked })
      for (const k of Object.keys(n)) if (k !== 'parent' && n[k] && typeof n[k] === 'object') strings(n[k], out)
      return out
    }
    return sc.parserServices.defineTemplateBodyVisitor({
      'VAttribute[directive=false][key.name="class"]'(node) { if (node.value) look(node, node.value.value) },
      'VAttribute[directive=true][key.argument.name="class"]'(node) {
        if (node.value && node.value.expression) strings(node.value.expression).forEach((s) => look(node, s.value))
      },
    })
  },
}

export default { rules: { 'no-comments': noComments, 'no-hardcoded-color': noHardcodedColor } }

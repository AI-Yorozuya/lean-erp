import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import lean from './lint/eslint-plugin-lean.js'

const NATIVE = '原生控制項樣式改不動，還會露出瀏覽器的語系。規則在工程作法〈前端做法〉第一節「不用原生控制項」。現有的元件做不到你要的，停下來問人，不要用原生的。'

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/playwright-report/**', '**/test-results/**', '.agents/**', 'intents/**', 'infra/**', 'ops/**'] },
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  js.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['apps/lean-admin/**/*.{js,vue}', 'apps/lean-web/**/*.{js,vue}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['apps/*/vite.config.js', 'e2e/**/*.js', 'eslint.config.js', 'lint/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
  },
  {
    files: ['e2e/**/*.js'],
    rules: { 'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }] },
  },
  {
    files: ['**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  {
    files: ['**/*.{js,vue}'],
    ignores: ['apps/*/src/components/ui/**'],
    plugins: { lean },
    rules: {
      'lean/no-comments': 'error',
      'lean/no-hardcoded-color': 'error',
      'vue/no-restricted-html-elements': ['error', { element: 'select', message: `這裡用了原生的 <select>。正確的做法：用 BaseSelect（components/base），從很多筆裡挑一筆用選取對話框。${NATIVE}` }],
      'vue/no-restricted-static-attribute': ['error',
        { key: 'type', value: 'date', element: 'input', message: `這裡用了原生的 <input type="date">。正確的做法：用 DatePicker.vue。${NATIVE}` },
        { key: 'type', value: 'month', element: 'input', message: `這裡用了原生的 <input type="month">。正確的做法：用 MonthPicker.vue。${NATIVE}` },
      ],
    },
  },
]

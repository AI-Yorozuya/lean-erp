# 前端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 畫面

- 員工登入：apps/lean-admin/src/views/LoginView.vue
- 儀表板：apps/lean-admin/src/views/DashboardView.vue
- 客戶列表：apps/lean-admin/src/views/CustomerListView.vue
- 客戶編輯對話框：apps/lean-admin/src/views/CustomerListView.vue
- 品項列表：apps/lean-admin/src/views/ItemListView.vue
- 品項編輯對話框：apps/lean-admin/src/views/ItemListView.vue
- 報價單列表：apps/lean-admin/src/views/QuoteListView.vue
- 報價單編輯：apps/lean-admin/src/views/QuoteEditView.vue
- 報價單異動紀錄：apps/lean-admin/src/views/QuoteEditView.vue
- 報價單作廢對話框：apps/lean-admin/src/views/QuoteEditView.vue
- 印出來的報價單：apps/lean-admin/src/views/QuoteEditView.vue
- 員工列表：apps/lean-admin/src/views/EmployeeListView.vue
- 員工編輯對話框：apps/lean-admin/src/views/EmployeeListView.vue
- 公司資料：apps/lean-admin/src/views/CompanyProfileView.vue

## 路由

- /admin/login：員工登入｜不用登入
- /admin：儀表板
- /admin/customers：客戶列表、客戶編輯對話框｜老闆、業務
- /admin/items：品項列表、品項編輯對話框｜老闆、業務
- /admin/quotes：報價單列表｜老闆、業務
- /admin/quotes/new：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單｜老闆、業務
- /admin/quotes/:id(\\d+)：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單｜老闆、業務
- /admin/employees：員工列表、員工編輯對話框｜老闆
- /admin/company：公司資料｜老闆

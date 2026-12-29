# 前端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 畫面

- 員工登入：apps/lean-admin/src/views/LoginView.vue
- 儀表板：apps/lean-admin/src/views/DashboardView.vue
- 客戶列表：apps/lean-admin/src/views/CustomerListView.vue
- 客戶資料：apps/lean-admin/src/views/CustomerDetailView.vue
- 品項列表：apps/lean-admin/src/views/ItemListView.vue
- 品項編輯對話框：apps/lean-admin/src/views/ItemListView.vue
- 報價單列表：apps/lean-admin/src/views/QuoteListView.vue
- 報價單編輯：apps/lean-admin/src/views/QuoteEditView.vue
- 報價單異動紀錄：apps/lean-admin/src/views/QuoteEditView.vue
- 報價單作廢對話框：apps/lean-admin/src/views/QuoteEditView.vue
- 印出來的報價單：apps/lean-admin/src/views/QuoteEditView.vue
- 訂單列表：apps/lean-admin/src/views/OrderListView.vue
- 訂單編輯：apps/lean-admin/src/views/OrderEditView.vue
- 訂單生產：apps/lean-admin/src/views/OrderEditView.vue
- 訂單出貨：apps/lean-admin/src/views/OrderEditView.vue
- 訂單異動紀錄：apps/lean-admin/src/views/OrderEditView.vue
- 訂單全部出貨對話框：apps/lean-admin/src/views/OrderEditView.vue
- 訂單取消對話框：apps/lean-admin/src/views/OrderEditView.vue
- 銷貨單列表：apps/lean-admin/src/views/DeliveryListView.vue
- 銷貨單編輯：apps/lean-admin/src/views/DeliveryEditView.vue
- 銷貨單異動紀錄：apps/lean-admin/src/views/DeliveryEditView.vue
- 銷貨單列印對話框：apps/lean-admin/src/views/DeliveryEditView.vue
- 銷貨單作廢對話框：apps/lean-admin/src/views/DeliveryEditView.vue
- 生產進度列表：apps/lean-admin/src/views/ProductionListView.vue
- 站別完成對話框：apps/lean-admin/src/views/ProductionListView.vue
- 站別退回對話框：apps/lean-admin/src/views/ProductionListView.vue
- 生產內容：apps/lean-admin/src/views/ProductionDetailView.vue
- 印出來的生產單：apps/lean-admin/src/views/ProductionDetailView.vue
- 站別列表：apps/lean-admin/src/views/WorkStationListView.vue
- 站別編輯對話框：apps/lean-admin/src/views/WorkStationListView.vue
- 員工列表：apps/lean-admin/src/views/EmployeeListView.vue
- 員工編輯對話框：apps/lean-admin/src/views/EmployeeListView.vue
- 公司資料：apps/lean-admin/src/views/CompanyProfileView.vue

## 路由

- /login：員工登入｜不用登入
- /：儀表板｜老闆、業務
- /customers：客戶列表｜老闆、業務
- /customers/new：客戶資料｜老闆、業務
- /customers/:id(\\d+)：客戶資料｜老闆、業務
- /items：品項列表、品項編輯對話框｜老闆、業務
- /quotes：報價單列表｜老闆、業務
- /quotes/new：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單｜老闆、業務
- /quotes/:id(\\d+)：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單｜老闆、業務
- /orders：訂單列表｜老闆、業務
- /orders/new：訂單編輯、訂單生產、訂單出貨、訂單異動紀錄、訂單全部出貨對話框、訂單取消對話框｜老闆、業務
- /orders/:id(\\d+)：訂單編輯、訂單生產、訂單出貨、訂單異動紀錄、訂單全部出貨對話框、訂單取消對話框｜老闆、業務
- /deliveries：銷貨單列表｜老闆、業務
- /deliveries/new：銷貨單編輯、銷貨單異動紀錄、銷貨單列印對話框、銷貨單作廢對話框｜老闆、業務
- /deliveries/:id(\\d+)：銷貨單編輯、銷貨單異動紀錄、銷貨單列印對話框、銷貨單作廢對話框｜老闆、業務
- /production：生產進度列表、站別完成對話框、站別退回對話框
- /production/:id(\\d+)：生產內容、印出來的生產單
- /work-stations：站別列表、站別編輯對話框｜老闆
- /employees：員工列表、員工編輯對話框｜老闆
- /company：公司資料｜老闆

# 前端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 畫面

- 員工登入：apps/lean-admin/src/views/LoginView.vue
- 儀表板：apps/lean-admin/src/views/DashboardView.vue
- 背景任務：apps/lean-admin/src/views/BackgroundTaskView.vue
- 員工列表：apps/lean-admin/src/views/EmployeeListView.vue
- 員工編輯對話框：apps/lean-admin/src/views/EmployeeListView.vue
- 會員帳號列表：apps/lean-admin/src/views/MemberListView.vue
- 會員帳號重設密碼對話框：apps/lean-admin/src/views/MemberListView.vue
- 首頁：apps/lean-web/src/views/HomeView.vue
- 註冊：apps/lean-web/src/views/RegisterView.vue
- 登入：apps/lean-web/src/views/LoginView.vue
- 我的資料：apps/lean-web/src/views/MeView.vue

## 路由

- /admin/login：員工登入｜不用登入
- /admin：儀表板
- /admin/tasks：背景任務
- /admin/employees：員工列表、員工編輯對話框｜老闆
- /admin/members：會員帳號列表、會員帳號重設密碼對話框｜老闆
- /：首頁
- /register：註冊｜訪客
- /login：登入｜訪客
- /me：我的資料｜會員

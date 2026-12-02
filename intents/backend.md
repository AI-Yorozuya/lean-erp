# 後端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 資料

- 登入帳號：User｜顯示名稱｜apps/lean-backend/apps/accounts/models.py
- 會員帳號：MemberAccount｜名字、Email、密碼｜apps/lean-backend/apps/members/models.py
- 寄件匣：OutboxMessage｜外部系統、送給誰、標題、內容、真的送出去了、沒送成的原因｜apps/lean-backend/apps/outbox/models.py
- 背景任務：Job｜name、created_by、trigger、status、progress、message、started_at、completed_at｜apps/lean-backend/apps/progress/models.py
- 員工：Employee｜名字、角色、在職、user｜apps/lean-backend/apps/staff/models.py

## API

- GET /api/v1/auth/csrf：｜csrf｜apps/lean-backend/apps/accounts/apis.py
- POST /api/v1/auth/login：｜login_view｜apps/lean-backend/apps/accounts/apis.py
- POST /api/v1/auth/logout：｜logout_view｜apps/lean-backend/apps/accounts/apis.py
- GET /api/v1/auth/me：｜me｜apps/lean-backend/apps/accounts/apis.py
- GET /api/v1/health：｜health｜apps/lean-backend/apps/health/apis.py
- POST /api/v1/member/register：註冊會員｜member_register｜apps/lean-backend/apps/members/apis.py
- GET /api/v1/member/me：查看我的資料｜member_me｜apps/lean-backend/apps/members/apis.py
- POST /api/v1/member/login：｜member_login｜apps/lean-backend/apps/members/auth.py
- POST /api/v1/member/logout：｜member_logout｜apps/lean-backend/apps/members/auth.py
- GET /api/v1/members：查詢會員帳號｜list_members｜apps/lean-backend/apps/members/staff_apis.py
- POST /api/v1/members/{member_id}/password：重設會員密碼｜reset_member_password｜apps/lean-backend/apps/members/staff_apis.py
- GET /api/v1/outbox：｜list_outbox｜apps/lean-backend/apps/outbox/apis.py
- GET /api/v1/progress：｜list_jobs｜apps/lean-backend/apps/progress/apis.py
- POST /api/v1/progress/demo：｜start_demo_job｜apps/lean-backend/apps/progress/apis.py
- GET /api/v1/progress/{job_id}：｜get_job｜apps/lean-backend/apps/progress/apis.py
- GET /api/v1/employees：查詢員工｜list_employees｜apps/lean-backend/apps/staff/apis.py
- GET /api/v1/employees/{emp_id}：查看員工｜get_employee｜apps/lean-backend/apps/staff/apis.py
- POST /api/v1/employees：新增員工｜create_employee｜apps/lean-backend/apps/staff/apis.py
- PATCH /api/v1/employees/{emp_id}：修改員工、員工離職｜update_employee｜apps/lean-backend/apps/staff/apis.py

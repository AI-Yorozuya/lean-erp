# 後端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 資料

- 寄件匣：OutboxMessage｜外部系統、送給誰、標題、內容、真的送出去了、沒送成的原因｜apps/lean-backend/db/model/outboxmessage.go
- 登入中的裝置：RefreshToken｜員工、token 的雜湊、同一次登入的編號、登入時間、過期時間、用過的時間｜apps/lean-backend/db/model/refreshtoken.go
- 員工：Staff｜帳號、密碼的雜湊、名字、角色、在職｜apps/lean-backend/db/model/staff.go

## API

- GET /api/v1/outbox：｜list｜apps/lean-backend/apps/outbox/api.go
- POST /api/v1/staff/auth/login：｜login｜apps/lean-backend/apps/staff/api.go
- POST /api/v1/staff/auth/refresh：｜refresh｜apps/lean-backend/apps/staff/api.go
- POST /api/v1/staff/auth/logout：｜logout｜apps/lean-backend/apps/staff/api.go
- GET /api/v1/staff/auth/me：｜me｜apps/lean-backend/apps/staff/api.go
- GET /api/v1/staff：查詢員工｜list｜apps/lean-backend/apps/staff/api.go
- POST /api/v1/staff：新增員工｜create｜apps/lean-backend/apps/staff/api.go
- GET /api/v1/staff/{id}：查看員工｜get｜apps/lean-backend/apps/staff/api.go
- PUT /api/v1/staff/{id}：修改員工｜update｜apps/lean-backend/apps/staff/api.go
- POST /api/v1/staff/{id}/deactivate：員工離職｜deactivate｜apps/lean-backend/apps/staff/api.go
- POST /api/v1/staff/{id}/activate：員工復職｜activate｜apps/lean-backend/apps/staff/api.go
- GET /api/v1/health/live：｜live｜apps/lean-backend/core/web/web.go
- GET /api/v1/health/ready：｜handle｜apps/lean-backend/core/web/web.go

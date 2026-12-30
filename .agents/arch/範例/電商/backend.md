# 後端

<!-- 程式照 app/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 資料

- 訂單：Order｜會員、狀態、金額、物流單號｜app/lean-backend/db/model/order.go
- 訂單品項：OrderItem｜訂單、商品、單價、數量｜app/lean-backend/db/model/orderitem.go
- 會員：Member｜名字、LINE 名稱、電話｜app/lean-backend/db/model/member.go

## API

- POST /api/v1/orders：建立訂單｜create｜app/lean-backend/apps/order/api.go
- POST /api/v1/orders/{id}/pay：登記收款｜markPaid｜app/lean-backend/apps/order/api.go
- POST /api/v1/orders/{id}/ship：登記出貨、通知出貨｜markShipped｜app/lean-backend/apps/order/api.go
- POST /api/v1/members：新增會員｜create｜app/lean-backend/apps/member/api.go

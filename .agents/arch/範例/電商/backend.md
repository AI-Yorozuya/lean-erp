# 後端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 資料

- 訂單：Order｜會員、狀態、金額、物流單號｜apps/lean-backend/apps/orders/models.py
- 訂單品項：OrderItem｜訂單、商品、單價、數量｜apps/lean-backend/apps/orders/models.py
- 會員：Member｜名字、LINE 名稱、電話｜apps/lean-backend/apps/members/models.py

## API

- POST /api/v1/orders：建立訂單｜create_order｜apps/lean-backend/apps/orders/apis.py
- POST /api/v1/orders/{order_id}/pay：登記收款｜mark_paid｜apps/lean-backend/apps/orders/apis.py
- POST /api/v1/orders/{order_id}/ship：登記出貨、通知出貨｜mark_shipped｜apps/lean-backend/apps/orders/apis.py
- POST /api/v1/members：新增會員｜create_member｜apps/lean-backend/apps/members/apis.py

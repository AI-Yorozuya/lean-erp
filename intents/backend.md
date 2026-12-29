# 後端

<!-- 程式照 apps/ 寫的，不手改。重寫：node .agents/arch/arch.cjs --scan -->

## 資料

- 公司資料：CompanyProfile｜公司名稱、統編、電話、地址、固定說明、每才尺寸（平方公厘）、公司章、公司章的圖檔格式｜apps/lean-backend/db/model/companyprofile.go
- 客戶：Customer｜名稱、統編、電話、來源、付款條件、結帳日（31 是月底）、備註、發票抬頭、收發票的 email、公司地址、送貨地址、使用中｜apps/lean-backend/db/model/customer.go
- 客戶銀行帳號：CustomerBankAccount｜客戶、第幾個、銀行、分行、帳號、備註｜apps/lean-backend/db/model/customerbankaccount.go
- 客戶聯絡人：CustomerContact｜客戶、第幾個、姓名、職稱、電話、LINE、email｜apps/lean-backend/db/model/customercontact.go
- 銷貨單：DeliveryNote｜單號、訂單、出貨日、送貨地址、聯絡人、電話、備註、出貨時的客戶名稱、出貨時的客戶統編、狀態、作廢原因｜apps/lean-backend/db/model/deliverynote.go
- 銷貨單品項：DeliveryNoteItem｜銷貨單、訂單的哪一項、這次出的數量（百分之一）｜apps/lean-backend/db/model/deliverynoteitem.go
- 品項：Item｜料號、品名、規格、分類、計價方式、最低才數（百分之一；0 是沒有最低）、單位、單價（分，未稅；0 是沒填）、使用中｜apps/lean-backend/db/model/item.go
- 發號：NumberSequence｜哪種單、期間、發到第幾號｜apps/lean-backend/db/model/numbersequence.go
- 寄件匣：OutboxMessage｜外部系統、送給誰、標題、內容、真的送出去了、沒送成的原因｜apps/lean-backend/db/model/outboxmessage.go
- 報價單：Quote｜單號、客戶、業務、報價日、有效期、交期、付款條件、備註、單價含稅、每才尺寸（平方公厘）、狀態、作廢原因、第一次列印的時間、成交時的公司資料、成交時的客戶名稱、成交時的客戶統編、成交時的客戶聯絡人、成交時的客戶電話｜apps/lean-backend/db/model/quote.go
- 報價單品項：QuoteItem｜報價單、第幾項、品名、規格、計價方式、寬（公厘）、高（公厘）、長（公厘）、單件重量（公克）、最低才數（百分之一；0 是沒有最低）、單位、數量（百分之一）、單價（分）、對到的品項｜apps/lean-backend/db/model/quoteitem.go
- 登入中的裝置：RefreshToken｜員工、token 的雜湊、同一次登入的編號、登入時間、過期時間、用過的時間｜apps/lean-backend/db/model/refreshtoken.go
- 訂單：SalesOrder｜草稿的暫時號、正式單號（草稿是空的）、來自哪張報價單、客戶、業務、客戶採購單號、訂單日、送貨地址、付款條件、單價含稅、每才尺寸（平方公厘）、狀態、取消原因｜apps/lean-backend/db/model/salesorder.go
- 訂單品項：SalesOrderItem｜訂單、第幾項、品名、規格、計價方式、寬（公厘）、高（公厘）、長（公厘）、單件重量（公克）、最低才數（百分之一；0 是沒有最低）、單位、數量（百分之一）、已出的數量（百分之一）、單價（分）、交期、對到的品項｜apps/lean-backend/db/model/salesorderitem.go
- 員工：Staff｜帳號、密碼的雜湊、姓名、角色、在職｜apps/lean-backend/db/model/staff.go

## API

- GET /api/v1/company-profile：設定公司資料｜get｜apps/lean-backend/apps/company/api.go
- PUT /api/v1/company-profile：設定公司資料｜save｜apps/lean-backend/apps/company/api.go
- GET /api/v1/customers：管理客戶｜list｜apps/lean-backend/apps/customer/api.go
- GET /api/v1/customers/{id}：管理客戶｜get｜apps/lean-backend/apps/customer/api.go
- POST /api/v1/customers：管理客戶｜create｜apps/lean-backend/apps/customer/api.go
- PUT /api/v1/customers/{id}：管理客戶｜update｜apps/lean-backend/apps/customer/api.go
- POST /api/v1/customers/{id}/deactivate：管理客戶｜deactivate｜apps/lean-backend/apps/customer/api.go
- POST /api/v1/customers/{id}/activate：管理客戶｜activate｜apps/lean-backend/apps/customer/api.go
- GET /api/v1/delivery-notes：建立銷貨單｜list｜apps/lean-backend/apps/delivery/api.go
- POST /api/v1/delivery-notes：建立銷貨單｜create｜apps/lean-backend/apps/delivery/api.go
- POST /api/v1/delivery-notes/ship-all：建立銷貨單｜shipAll｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/delivery-notes/blank：建立銷貨單｜blank｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/delivery-notes/{id}：建立銷貨單｜get｜apps/lean-backend/apps/delivery/api.go
- PUT /api/v1/delivery-notes/{id}：建立銷貨單｜update｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/delivery-notes/{id}/paper：列印銷貨單｜paper｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/delivery-notes/{id}/history：建立銷貨單｜history｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/delivery-notes/{id}/compare：建立銷貨單｜compare｜apps/lean-backend/apps/delivery/api.go
- POST /api/v1/delivery-notes/{id}/cancel：建立銷貨單｜cancel｜apps/lean-backend/apps/delivery/api.go
- GET /api/v1/items：管理品項｜list｜apps/lean-backend/apps/item/api.go
- GET /api/v1/items/categories：管理品項｜categories｜apps/lean-backend/apps/item/api.go
- POST /api/v1/items：管理品項｜create｜apps/lean-backend/apps/item/api.go
- PUT /api/v1/items/{id}：管理品項｜update｜apps/lean-backend/apps/item/api.go
- POST /api/v1/items/{id}/deactivate：管理品項｜deactivate｜apps/lean-backend/apps/item/api.go
- POST /api/v1/items/{id}/activate：管理品項｜activate｜apps/lean-backend/apps/item/api.go
- GET /api/v1/outbox：｜list｜apps/lean-backend/apps/outbox/api.go
- GET /api/v1/quotes：建立報價單｜list｜apps/lean-backend/apps/quote/api.go
- POST /api/v1/quotes：建立報價單｜create｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/quotes/last-prices：建立報價單｜lastPrices｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/quotes/settings：建立報價單｜settings｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/quotes/{id}：建立報價單｜get｜apps/lean-backend/apps/quote/api.go
- PUT /api/v1/quotes/{id}：建立報價單｜update｜apps/lean-backend/apps/quote/api.go
- DELETE /api/v1/quotes/{id}：作廢報價單｜delete｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/quotes/{id}/history：建立報價單｜history｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/quotes/{id}/compare：建立報價單｜compare｜apps/lean-backend/apps/quote/api.go
- POST /api/v1/quotes/{id}/cancel：作廢報價單｜cancel｜apps/lean-backend/apps/quote/api.go
- POST /api/v1/quotes/{id}/print：列印報價單｜print｜apps/lean-backend/apps/quote/api.go
- GET /api/v1/sales-orders：建立訂單｜list｜apps/lean-backend/apps/salesorder/api.go
- POST /api/v1/sales-orders：建立訂單｜create｜apps/lean-backend/apps/salesorder/api.go
- POST /api/v1/sales-orders/from-quote：建立訂單｜convert｜apps/lean-backend/apps/salesorder/api.go
- GET /api/v1/sales-orders/{id}：建立訂單｜get｜apps/lean-backend/apps/salesorder/api.go
- PUT /api/v1/sales-orders/{id}：建立訂單｜update｜apps/lean-backend/apps/salesorder/api.go
- DELETE /api/v1/sales-orders/{id}：建立訂單｜delete｜apps/lean-backend/apps/salesorder/api.go
- GET /api/v1/sales-orders/{id}/history：建立訂單｜history｜apps/lean-backend/apps/salesorder/api.go
- GET /api/v1/sales-orders/{id}/compare：建立訂單｜compare｜apps/lean-backend/apps/salesorder/api.go
- POST /api/v1/sales-orders/{id}/confirm：建立訂單｜confirm｜apps/lean-backend/apps/salesorder/api.go
- POST /api/v1/sales-orders/{id}/adjust：建立訂單｜adjust｜apps/lean-backend/apps/salesorder/api.go
- POST /api/v1/sales-orders/{id}/cancel：建立訂單｜cancel｜apps/lean-backend/apps/salesorder/api.go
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

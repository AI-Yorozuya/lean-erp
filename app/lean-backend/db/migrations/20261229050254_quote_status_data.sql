-- +goose Up
-- 報價單只剩報價中、成交、作廢：未成交的改成作廢，有訂單的才是成交，其他的回到報價中。
UPDATE "quotes" SET "status" = 'CANCELLED', "cancel_reason" = '未成交' WHERE "status" = 'LOST';
UPDATE "quotes" SET "status" = 'QUOTING', "company_profile_id" = NULL, "customer_name" = '', "customer_tax_id" = '', "customer_contact" = '', "customer_phone" = ''
WHERE "status" IN ('DRAFT', 'SENT') OR ("status" = 'WON' AND NOT EXISTS (SELECT 1 FROM "sales_orders" WHERE "sales_orders"."quote_id" = "quotes"."id" AND "sales_orders"."status" <> 'CANCELLED'));

-- +goose Down
UPDATE "quotes" SET "status" = 'DRAFT' WHERE "status" = 'QUOTING' OR "company_profile_id" IS NULL AND "status" = 'WON';

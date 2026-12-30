-- +goose Up
-- 銷貨單的金額：原本每次現算，照異動紀錄最後一筆記下的金額填進新欄位。
UPDATE "delivery_notes" SET "total" = COALESCE((
  SELECT "audit_logs"."total" FROM "audit_logs"
  WHERE "audit_logs"."doc_type" = 'DELIVERY_NOTE' AND "audit_logs"."doc_id" = "delivery_notes"."id" AND "audit_logs"."total" IS NOT NULL
  ORDER BY "audit_logs"."create_time" DESC, "audit_logs"."id" DESC LIMIT 1), 0);

-- +goose Down
UPDATE "delivery_notes" SET "total" = 0;

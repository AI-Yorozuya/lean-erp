-- +goose Up
-- 異動紀錄多記做完之後的總計（元）；以前的紀錄沒有，留空。
ALTER TABLE "audit_logs" ADD COLUMN "total" bigint NULL;

-- +goose Down
ALTER TABLE "audit_logs" DROP COLUMN "total";

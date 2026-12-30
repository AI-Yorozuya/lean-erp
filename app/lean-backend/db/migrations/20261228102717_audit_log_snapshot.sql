-- +goose Up
-- 異動紀錄多存做完之後的完整內容，拿來比對兩版；以前的紀錄沒有，留空。
ALTER TABLE "audit_logs" ADD COLUMN "snapshot" jsonb NULL;

-- +goose Down
ALTER TABLE "audit_logs" DROP COLUMN "snapshot";

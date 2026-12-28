-- +goose Up
-- 手寫的 migration：item_simple
-- 刪除原因：圖號、版次拿掉，內容併進規格
ALTER TABLE "items" RENAME COLUMN "material" TO "spec";
UPDATE "items" SET "spec" = btrim(concat_ws(' ', NULLIF("spec", ''), NULLIF("drawing_no", ''), NULLIF("drawing_rev", '')));
ALTER TABLE "items" DROP COLUMN "drawing_no", DROP COLUMN "drawing_rev", ADD COLUMN "category" character varying NOT NULL DEFAULT '', ADD COLUMN "pricing" character varying NOT NULL DEFAULT 'COUNT', ADD COLUMN "min_cai_hundredths" bigint NOT NULL DEFAULT 0, ADD COLUMN "unit_price_cents" bigint NOT NULL DEFAULT 0;
ALTER TABLE "quote_items" RENAME COLUMN "material" TO "spec";
ALTER TABLE "quote_items" RENAME COLUMN "quantity" TO "quantity_hundredths";
UPDATE "quote_items" SET "quantity_hundredths" = "quantity_hundredths" * 100, "spec" = btrim(concat_ws(' ', NULLIF("spec", ''), NULLIF("drawing_no", ''), NULLIF("drawing_rev", '')));
ALTER TABLE "quote_items" DROP COLUMN "drawing_no", DROP COLUMN "drawing_rev", ADD COLUMN "pricing" character varying NOT NULL DEFAULT 'COUNT', ADD COLUMN "width_mm" bigint NOT NULL DEFAULT 0, ADD COLUMN "height_mm" bigint NOT NULL DEFAULT 0, ADD COLUMN "length_mm" bigint NOT NULL DEFAULT 0, ADD COLUMN "weight_grams" bigint NOT NULL DEFAULT 0, ADD COLUMN "min_cai_hundredths" bigint NOT NULL DEFAULT 0;
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_size_filled" CHECK (CASE pricing WHEN 'AREA' THEN width_mm > 0 AND height_mm > 0 WHEN 'LENGTH' THEN length_mm > 0 WHEN 'WEIGHT' THEN weight_grams > 0 ELSE true END);
ALTER TABLE "quotes" ADD COLUMN "cai_mm2" bigint NOT NULL DEFAULT 90000;
ALTER TABLE "company_profiles" ADD COLUMN "cai_mm2" bigint NOT NULL DEFAULT 90000;

-- +goose Down
ALTER TABLE "company_profiles" DROP COLUMN "cai_mm2";
ALTER TABLE "quotes" DROP COLUMN "cai_mm2";
ALTER TABLE "quote_items" DROP CONSTRAINT "quote_items_size_filled", DROP COLUMN "pricing", DROP COLUMN "width_mm", DROP COLUMN "height_mm", DROP COLUMN "length_mm", DROP COLUMN "weight_grams", DROP COLUMN "min_cai_hundredths", ADD COLUMN "drawing_no" character varying NOT NULL DEFAULT '', ADD COLUMN "drawing_rev" character varying NOT NULL DEFAULT '';
UPDATE "quote_items" SET "quantity_hundredths" = GREATEST("quantity_hundredths" / 100, 1);
ALTER TABLE "quote_items" RENAME COLUMN "quantity_hundredths" TO "quantity";
ALTER TABLE "quote_items" RENAME COLUMN "spec" TO "material";
ALTER TABLE "items" DROP COLUMN "category", DROP COLUMN "pricing", DROP COLUMN "min_cai_hundredths", DROP COLUMN "unit_price_cents", ADD COLUMN "drawing_no" character varying NOT NULL DEFAULT '', ADD COLUMN "drawing_rev" character varying NOT NULL DEFAULT '';
ALTER TABLE "items" RENAME COLUMN "spec" TO "material";

-- +goose Up
-- modify "quotes" table
ALTER TABLE "quotes" ADD COLUMN "note" character varying NOT NULL DEFAULT '';

-- +goose Down
-- reverse: modify "quotes" table
ALTER TABLE "quotes" DROP COLUMN "note";

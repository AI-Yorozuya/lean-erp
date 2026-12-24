-- +goose Up
-- modify "quotes" table
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_sent_keeps_parties" CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'CANCELLED'::character varying])::text[])) OR ((company_profile_id IS NOT NULL) AND ((customer_name)::text <> ''::text))), ADD COLUMN "print_time" timestamptz NULL, ADD COLUMN "customer_name" character varying NOT NULL DEFAULT '', ADD COLUMN "customer_tax_id" character varying NOT NULL DEFAULT '', ADD COLUMN "customer_contact" character varying NOT NULL DEFAULT '', ADD COLUMN "customer_phone" character varying NOT NULL DEFAULT '', ADD COLUMN "company_profile_id" bigint NULL, ADD CONSTRAINT "quotes_company_profiles_quotes" FOREIGN KEY ("company_profile_id") REFERENCES "company_profiles" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
-- create index "quote_company_profile_id" to table: "quotes"
CREATE INDEX "quote_company_profile_id" ON "quotes" ("company_profile_id");

-- +goose Down
-- reverse: create index "quote_company_profile_id" to table: "quotes"
DROP INDEX "quote_company_profile_id";
-- reverse: modify "quotes" table
ALTER TABLE "quotes" DROP CONSTRAINT "quotes_company_profiles_quotes", DROP COLUMN "company_profile_id", DROP COLUMN "customer_phone", DROP COLUMN "customer_contact", DROP COLUMN "customer_tax_id", DROP COLUMN "customer_name", DROP COLUMN "print_time", DROP CONSTRAINT "quotes_sent_keeps_parties";

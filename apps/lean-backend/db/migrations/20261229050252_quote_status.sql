-- +goose Up
-- modify "quotes" table
ALTER TABLE "quotes" DROP CONSTRAINT "quotes_sent_keeps_parties", ADD CONSTRAINT "quotes_won_keeps_customer" CHECK (((status)::text <> 'WON'::text) OR ((customer_name)::text <> ''::text)), ALTER COLUMN "status" SET DEFAULT 'QUOTING';

-- +goose Down
-- reverse: modify "quotes" table
ALTER TABLE "quotes" ALTER COLUMN "status" SET DEFAULT 'DRAFT', DROP CONSTRAINT "quotes_won_keeps_customer", ADD CONSTRAINT "quotes_sent_keeps_parties" CHECK (((status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('CANCELLED'::character varying)::text])) OR ((company_profile_id IS NOT NULL) AND ((customer_name)::text <> ''::text)));

package quote

import (
	"context"

	"lean-backend/core/dbx"
)

func selectLastPrices(ctx context.Context, q dbx.Querier, p LastPriceParams) ([]lastPriceRow, error) {
	return dbx.Select[lastPriceRow](ctx, q, `
		SELECT DISTINCT ON (i.item_id)
			i.item_id, i.pricing, i.unit_price_cents, i.quantity_hundredths, i.unit, q.quote_date, q.tax_included
		FROM quote_items i
		JOIN quotes q ON q.id = i.quote_id
		WHERE q.customer_id = $1 AND i.item_id = ANY($2) AND q.status <> 'CANCELLED' AND q.id <> $3
		ORDER BY i.item_id, q.quote_date DESC, q.id DESC, i.position`, p.CustomerID, p.ItemIDs, p.QuoteID)
}

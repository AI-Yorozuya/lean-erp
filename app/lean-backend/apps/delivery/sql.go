package delivery

import (
	"context"

	"lean-backend/core/dbx"
)

func recountShipped(ctx context.Context, q dbx.Querier, orderID int) error {
	_, err := q.ExecContext(ctx, `
		UPDATE sales_order_items i
		SET update_time = now(), shipped_hundredths = COALESCE((
			SELECT SUM(d.quantity_hundredths)
			FROM delivery_note_items d
			JOIN delivery_notes n ON n.id = d.delivery_note_id
			WHERE d.sales_order_item_id = i.id AND n.status = 'SHIPPED'), 0)
		WHERE i.sales_order_id = $1`, orderID)
	return err
}

func hasReceipt(ctx context.Context, q dbx.Querier, noteID int) (bool, error) {
	found, err := dbx.Select[struct {
		ID int `db:"id"`
	}](ctx, q, `
		SELECT a.id
		FROM receipt_allocations a
		JOIN receipts r ON r.id = a.receipt_id
		WHERE a.delivery_note_id = $1 AND r.status = 'RECEIVED'
		LIMIT 1`, noteID)
	return len(found) > 0, err
}

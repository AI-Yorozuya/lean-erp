package receivable

import (
	"context"
	"time"

	"lean-backend/core/dbx"
)

type noteFilter struct {
	CustomerID int
	NoteIDs    []int
	From       *time.Time
	To         *time.Time
	OpenOnly   bool
}

func selectNotes(ctx context.Context, q dbx.Querier, f noteFilter) ([]noteRow, error) {
	ids := make([]int64, len(f.NoteIDs))
	for i, id := range f.NoteIDs {
		ids[i] = int64(id)
	}
	return dbx.Select[noteRow](ctx, q, `
		SELECT n.id, n.number, n.ship_date, n.total, o.customer_id, c.name AS customer_name,
			COALESCE(o.number, o.draft_number) AS order_number, o.customer_po,
			c.settlement_day, c.payment_from, c.payment_days,
			COALESCE(a.received, 0)::bigint AS received, COALESCE(a.pending, 0)::bigint AS pending, COALESCE(a.short, 0)::bigint AS short
		FROM delivery_notes n
		JOIN sales_orders o ON o.id = n.sales_order_id
		JOIN customers c ON c.id = o.customer_id
		LEFT JOIN LATERAL (
			SELECT SUM(ra.amount) FILTER (WHERE r.method <> 'CHECK' OR r.cashed_date IS NOT NULL) AS received,
				SUM(ra.amount) FILTER (WHERE r.method = 'CHECK' AND r.cashed_date IS NULL) AS pending,
				SUM(ra.short_amount) AS short
			FROM receipt_allocations ra
			JOIN receipts r ON r.id = ra.receipt_id
			WHERE ra.delivery_note_id = n.id AND r.status = 'RECEIVED') a ON true
		WHERE n.status = 'SHIPPED'
			AND ($1 = 0 OR o.customer_id = $1)
			AND (cardinality($2::bigint[]) = 0 OR n.id = ANY($2::bigint[]))
			AND ($3::date IS NULL OR n.ship_date >= $3::date)
			AND ($4::date IS NULL OR n.ship_date <= $4::date)
			AND (NOT $5 OR n.total - COALESCE(a.received, 0) - COALESCE(a.short, 0) > 0)
		ORDER BY n.ship_date, n.id`, f.CustomerID, ids, f.From, f.To, f.OpenOnly)
}

func lockNotes(ctx context.Context, q dbx.Querier, customerID int, noteIDs []int) ([]int, error) {
	ids := make([]int64, len(noteIDs))
	for i, id := range noteIDs {
		ids[i] = int64(id)
	}
	found, err := dbx.Select[struct {
		ID int `db:"id"`
	}](ctx, q, `
		SELECT n.id
		FROM delivery_notes n
		JOIN sales_orders o ON o.id = n.sales_order_id
		WHERE n.id = ANY($2::bigint[]) AND o.customer_id = $1 AND n.status = 'SHIPPED'
		ORDER BY n.id
		FOR UPDATE OF n`, customerID, ids)
	out := make([]int, len(found))
	for i, row := range found {
		out[i] = row.ID
	}
	return out, err
}

func receivedByMonth(ctx context.Context, q dbx.Querier) ([]monthAmount, error) {
	return dbx.Select[monthAmount](ctx, q, `
		SELECT date_trunc('month', COALESCE(cashed_date, receive_date))::date AS month, SUM(amount)::bigint AS amount
		FROM receipts
		WHERE status = 'RECEIVED' AND (method <> 'CHECK' OR cashed_date IS NOT NULL)
		GROUP BY 1
		ORDER BY 1`)
}

func selectClosings(ctx context.Context, q dbx.Querier) ([]closingRow, error) {
	return dbx.Select[closingRow](ctx, q, `
		SELECT b.month, b.action, b.reason, b.create_time, s.display_name AS staff_name
		FROM book_closings b
		JOIN staff s ON s.id = b.staff_id
		ORDER BY b.id DESC
		LIMIT 200`)
}

package salesorder

import (
	"context"

	"lean-backend/core/dbx"
)

type LastStation struct {
	ID   int    `db:"id"`
	Name string `db:"name"`
}

func SelectLastStations(ctx context.Context, q dbx.Querier, customerID int) ([]LastStation, error) {
	return dbx.Select[LastStation](ctx, q, `
		SELECT w.id, w.name
		FROM production_steps p
		JOIN work_stations w ON w.id = p.work_station_id AND w.active
		WHERE p.sales_order_id = (
			SELECT max(s.sales_order_id)
			FROM production_steps s
			JOIN sales_orders o ON o.id = s.sales_order_id AND o.customer_id = $1 AND o.status <> 'CANCELLED'
		)
		ORDER BY w.position, w.id`, customerID)
}

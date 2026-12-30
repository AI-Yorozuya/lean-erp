package production

import (
	"context"
	"time"

	"lean-backend/core/dbx"
)

func selectOpenOrders(ctx context.Context, q dbx.Querier, workStationID int) ([]openOrder, error) {
	return dbx.Select[openOrder](ctx, q, `
		SELECT o.id,
			CASE
				WHEN NOT o.production_started THEN 'NONE'
				WHEN EXISTS (SELECT 1 FROM production_steps p WHERE p.sales_order_id = o.id AND p.finish_time IS NULL) THEN 'MAKING'
				ELSE 'READY'
			END AS production
		FROM sales_orders o
		JOIN sales_order_items i ON i.sales_order_id = o.id
		WHERE o.status = 'CONFIRMED'
			AND ($1 = 0 OR o.production_started AND EXISTS (
				SELECT 1 FROM production_steps p WHERE p.sales_order_id = o.id AND p.work_station_id = $1 AND p.finish_time IS NULL))
		GROUP BY o.id
		HAVING bool_or(i.shipped_hundredths < i.quantity_hundredths)
		ORDER BY min(i.due_date) FILTER (WHERE i.shipped_hundredths < i.quantity_hundredths) NULLS LAST, o.id`, workStationID)
}

func selectWaiting(ctx context.Context, q dbx.Querier) ([]StationWaiting, error) {
	return dbx.Select[StationWaiting](ctx, q, `
		WITH open_orders AS (
			SELECT o.id
			FROM sales_orders o
			WHERE o.status = 'CONFIRMED' AND o.production_started AND EXISTS (
				SELECT 1 FROM sales_order_items x
				WHERE x.sales_order_id = o.id AND x.shipped_hundredths < x.quantity_hundredths)
		)
		SELECT w.id, w.name, count(o.id) FILTER (WHERE p.finish_time IS NULL) AS waiting
		FROM work_stations w
		LEFT JOIN (production_steps p JOIN open_orders o ON o.id = p.sales_order_id) ON p.work_station_id = w.id
		GROUP BY w.id
		HAVING w.active OR count(o.id) > 0
		ORDER BY w.position, w.id`)
}

func selectProgress(ctx context.Context, q dbx.Querier, today time.Time) (Progress, error) {
	found, err := dbx.Select[Progress](ctx, q, `
		WITH started AS (
			SELECT o.id, bool_and(p.finish_time IS NOT NULL) AS done, max(p.finish_time) AS last_finish
			FROM sales_orders o
			JOIN production_steps p ON p.sales_order_id = o.id
			WHERE o.status = 'CONFIRMED' AND o.production_started
			GROUP BY o.id
		)
		SELECT
			count(*) FILTER (WHERE NOT s.done AND EXISTS (
				SELECT 1 FROM sales_order_items x
				WHERE x.sales_order_id = s.id AND x.shipped_hundredths < x.quantity_hundredths))::int AS making,
			count(*) FILTER (WHERE s.done AND s.last_finish >= $1)::int AS finished_today
		FROM started s`, today)
	if err != nil {
		return Progress{}, err
	}
	return found[0], nil
}

package document

import (
	"context"

	"lean-backend/core/dbx"
)

func takeNumber(ctx context.Context, q dbx.Querier, docType DocType, period string) ([]int, error) {
	rows, err := dbx.Select[struct {
		LastNo int `db:"last_no"`
	}](ctx, q, `
		INSERT INTO number_sequences (doc_type, period, last_no, create_time, update_time)
		VALUES ($1, $2, 1, now(), now())
		ON CONFLICT (doc_type, period)
		DO UPDATE SET last_no = number_sequences.last_no + 1, update_time = now()
		RETURNING last_no`, string(docType), period)
	out := make([]int, len(rows))
	for i, row := range rows {
		out[i] = row.LastNo
	}
	return out, err
}

func insertLog(ctx context.Context, q dbx.Querier, p RecordParams, changes string) error {
	_, err := q.ExecContext(ctx, `
		INSERT INTO audit_logs (doc_type, doc_id, action, staff_id, changes)
		VALUES ($1, $2, $3, $4, $5::jsonb)`, string(p.DocType), p.DocID, string(p.Action), p.StaffID, changes)
	return err
}

func selectLogs(ctx context.Context, q dbx.Querier, docType DocType, docID int) ([]logRow, error) {
	return dbx.Select[logRow](ctx, q, `
		SELECT a.id, a.create_time, a.action, s.display_name AS staff_name, a.changes
		FROM audit_logs a
		JOIN staff s ON s.id = a.staff_id
		WHERE a.doc_type = $1 AND a.doc_id = $2
		ORDER BY a.create_time DESC, a.id DESC`, string(docType), docID)
}

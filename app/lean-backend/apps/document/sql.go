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

func insertLog(ctx context.Context, q dbx.Querier, p RecordParams, changes string, snapshot *string) error {
	_, err := q.ExecContext(ctx, `
		INSERT INTO audit_logs (doc_type, doc_id, action, staff_id, changes, total, snapshot)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb)`, string(p.DocType), p.DocID, string(p.Action), p.StaffID, changes, p.Total, snapshot)
	return err
}

func selectLogs(ctx context.Context, q dbx.Querier, docType DocType, docID int) ([]logRow, error) {
	return dbx.Select[logRow](ctx, q, `
		SELECT a.id, a.create_time, a.action, s.display_name AS staff_name, a.changes, a.total, a.snapshot IS NOT NULL AS comparable,
			lag(a.total) OVER (ORDER BY a.create_time, a.id) AS total_before
		FROM audit_logs a
		JOIN staff s ON s.id = a.staff_id
		WHERE a.doc_type = $1 AND a.doc_id = $2 AND a.action <> $3
		ORDER BY a.create_time DESC, a.id DESC`, string(docType), docID, string(Printed))
}

func selectVersions(ctx context.Context, q dbx.Querier, p VersionsParams) ([]Version, error) {
	return dbx.Select[Version](ctx, q, `
		SELECT a.id, a.create_time, s.display_name AS staff_name, a.snapshot
		FROM audit_logs a
		JOIN staff s ON s.id = a.staff_id
		WHERE a.doc_type = $1 AND a.doc_id = $2 AND a.id IN ($3, $4) AND a.action <> $5 AND a.snapshot IS NOT NULL
		ORDER BY a.create_time, a.id`, string(p.DocType), p.DocID, p.LogIDs[0], p.LogIDs[1], string(Printed))
}

func lockBooksToWrite(ctx context.Context, q dbx.Querier) error {
	_, err := q.ExecContext(ctx, `SELECT pg_advisory_xact_lock_shared(20261230)`)
	return err
}

func lockBooksToClose(ctx context.Context, q dbx.Querier) error {
	_, err := q.ExecContext(ctx, `SELECT pg_advisory_xact_lock(20261230)`)
	return err
}

func selectClosedThrough(ctx context.Context, q dbx.Querier) ([]closedRow, error) {
	return dbx.Select[closedRow](ctx, q, `SELECT closed_through FROM book_closings ORDER BY id DESC LIMIT 1`)
}

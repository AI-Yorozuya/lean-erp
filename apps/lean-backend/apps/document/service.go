package document

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	"lean-backend/core/dbx"
)

func Today() time.Time {
	now := time.Now().In(time.FixedZone("Asia/Taipei", 8*60*60))
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

type NumberParams struct {
	DocType DocType
	Prefix  string
	Day     time.Time
}

func NextNumber(ctx context.Context, tx *sql.Tx, p NumberParams) (string, error) {
	period := p.Day.Format("200601")
	taken, err := takeNumber(ctx, tx, p.DocType, period)
	if err != nil {
		return "", err
	}
	if len(taken) != 1 {
		return "", fmt.Errorf("發號沒有拿到號碼：%s %s", p.DocType, period)
	}
	return fmt.Sprintf("%s%s-%04d", p.Prefix, period, taken[0]), nil
}

type RecordParams struct {
	DocType DocType
	DocID   int
	Action  Action
	StaffID int
	Before  []Field
	After   []Field
}

func Record(ctx context.Context, tx *sql.Tx, p RecordParams) error {
	changes := diff(p.Before, p.After)
	if len(changes) == 0 && p.Action == Updated {
		return nil
	}
	encoded, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	return insertLog(ctx, tx, p, string(encoded))
}

func History(ctx context.Context, q dbx.Querier, docType DocType, docID int) ([]LogOut, error) {
	rows, err := selectLogs(ctx, q, docType, docID)
	if err != nil {
		return nil, err
	}
	out := make([]LogOut, len(rows))
	for i, row := range rows {
		out[i] = LogOut{ID: row.ID, Time: row.Time, Action: row.Action, ActionLabel: actionLabel(row.Action), StaffName: row.StaffName}
		if err := json.Unmarshal(row.Changes, &out[i].Changes); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func diff(before, after []Field) []Change {
	old := map[string]string{}
	for _, f := range before {
		old[f.Name] = f.Value
	}
	changes := []Change{}
	seen := map[string]bool{}
	for _, f := range after {
		seen[f.Name] = true
		if old[f.Name] != f.Value {
			changes = append(changes, Change{Field: f.Name, Before: old[f.Name], After: f.Value})
		}
	}
	for _, f := range before {
		if !seen[f.Name] && f.Value != "" {
			changes = append(changes, Change{Field: f.Name, Before: f.Value})
		}
	}
	return changes
}

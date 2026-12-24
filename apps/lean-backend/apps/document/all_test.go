package document

import (
	"context"
	"database/sql"
	"errors"
	"sync"
	"testing"
	"time"

	"lean-backend/apps/staff"
	"lean-backend/core/dbx"
	"lean-backend/core/testkit"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

var ctx = context.Background()

func next(db *dbx.DB, day time.Time) (string, error) {
	var number string
	err := db.WithTx(ctx, func(tx *sql.Tx) (err error) {
		number, err = NextNumber(ctx, tx, NumberParams{DocType: Quote, Prefix: "Q", Day: day})
		return err
	})
	return number, err
}

func TestNumbersNeverRepeat(t *testing.T) {
	db := testkit.DB(t, migrations.FS)
	december := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	numbers := make([]string, 20)
	failures := make([]error, 20)
	var wait sync.WaitGroup
	for i := range numbers {
		wait.Go(func() { numbers[i], failures[i] = next(db, december) })
	}
	wait.Wait()
	if err := errors.Join(failures...); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, number := range numbers {
		seen[number] = true
	}
	if len(seen) != 20 || !seen["Q202612-0001"] || !seen["Q202612-0020"] {
		t.Errorf("20 個人同時開單，要剛好是 0001 到 0020：%v", numbers)
	}
	if number, err := next(db, december.AddDate(0, 0, 1)); err != nil || number != "Q202701-0001" {
		t.Errorf("換月從 0001 開始：%s %v", number, err)
	}
}

func TestHistoryIsAppendOnly(t *testing.T) {
	db := testkit.DB(t, migrations.FS)
	who, err := (&staff.Service{DB: db, Ent: store.Client(db)}).Create(ctx, staff.CreateParams{Username: "a", Password: "pass-1234", DisplayName: "小美", Role: staff.Sales})
	if err != nil {
		t.Fatal(err)
	}
	record := func(p RecordParams) {
		t.Helper()
		p.DocType, p.DocID, p.StaffID = Quote, 7, who.ID
		if err := db.WithTx(ctx, func(tx *sql.Tx) error { return Record(ctx, tx, p) }); err != nil {
			t.Fatal(err)
		}
	}
	record(RecordParams{Action: Created, After: []Field{{Name: "客戶", Value: "甲"}}})
	record(RecordParams{Action: Updated, Before: []Field{{Name: "客戶", Value: "甲"}}, After: []Field{{Name: "客戶", Value: "乙"}}})
	record(RecordParams{Action: Cancelled, Before: []Field{{Name: "備註", Value: "x"}}})

	logs, err := History(ctx, db.Q(), Quote, 7)
	if err != nil || len(logs) != 3 {
		t.Fatalf("要有三筆：%+v %v", logs, err)
	}
	if logs[1].Changes[0] != (Change{Field: "客戶", Before: "甲", After: "乙"}) || logs[0].ActionLabel != "作廢" || logs[0].StaffName != "小美" {
		t.Errorf("要記誰、做什麼、改前改後：%+v", logs)
	}
	for _, query := range []string{"UPDATE audit_logs SET doc_id = 8", "DELETE FROM audit_logs"} {
		if _, err := db.Pool().ExecContext(ctx, query); err == nil {
			t.Errorf("異動紀錄不能改也不能刪：%s", query)
		}
	}
	if label := actionLabel("OTHER"); label != "OTHER" {
		t.Errorf("不認得的動作照原樣顯示：%s", label)
	}
}

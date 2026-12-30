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
	"lean-backend/core/errs"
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
	if logs[1].Changes[0] != (Change{Kind: Edited, Field: "客戶", Before: "甲", After: "乙"}) || logs[0].ActionLabel != "作廢" || logs[0].StaffName != "小美" {
		t.Errorf("要記誰、做什麼、改前改後：%+v", logs)
	}
	for _, query := range []string{"UPDATE audit_logs SET doc_id = 8", "DELETE FROM audit_logs"} {
		if _, err := db.Pool().ExecContext(ctx, query); err == nil {
			t.Errorf("異動紀錄不能改也不能刪：%s", query)
		}
	}
	if label := actionLabel(Quote, "OTHER"); label != "OTHER" {
		t.Errorf("不認得的動作照原樣顯示：%s", label)
	}
}

func TestVersionsReturnOlderFirst(t *testing.T) {
	db := testkit.DB(t, migrations.FS)
	who, err := (&staff.Service{DB: db, Ent: store.Client(db)}).Create(ctx, staff.CreateParams{Username: "a", Password: "pass-1234", DisplayName: "小美", Role: staff.Sales})
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []RecordParams{
		{Action: Created, Snapshot: map[string]int{"total": 100}},
		{Action: Cancelled},
		{Action: Moved, Snapshot: map[string]int{"total": 250}},
	} {
		p.DocType, p.DocID, p.StaffID = Quote, 7, who.ID
		if err := db.WithTx(ctx, func(tx *sql.Tx) error { return Record(ctx, tx, p) }); err != nil {
			t.Fatal(err)
		}
	}
	logs, err := History(ctx, db.Q(), Quote, 7)
	if err != nil || len(logs) != 3 || !logs[0].Comparable || logs[1].Comparable || !logs[2].Comparable {
		t.Fatalf("有存完整內容的才能比對：%+v %v", logs, err)
	}
	newest, empty, oldest := logs[0].ID, logs[1].ID, logs[2].ID
	older, newer, err := Versions(ctx, db.Q(), VersionsParams{DocType: Quote, DocID: 7, LogIDs: [2]int{newest, oldest}})
	if err != nil {
		t.Fatal(err)
	}
	if older.ID != oldest || string(older.Snapshot) != `{"total": 100}` || newer.ID != newest || string(newer.Snapshot) != `{"total": 250}` || newer.StaffName != "小美" {
		t.Errorf("不管先給哪一筆，舊的在前：%+v %+v", older, newer)
	}
	for name, p := range map[string]VersionsParams{
		"沒存完整內容的": {DocType: Quote, DocID: 7, LogIDs: [2]int{empty, oldest}},
		"別張單的":    {DocType: Quote, DocID: 8, LogIDs: [2]int{newest, oldest}},
	} {
		if _, _, err := Versions(ctx, db.Q(), p); err == nil {
			t.Errorf("%s不能比對", name)
		}
	}
}

func TestLineAmounts(t *testing.T) {
	for name, c := range map[string]struct {
		in     LineBody
		caiMM2 int
		want   [3]int
	}{
		"玻璃 900×2100 是 21 才": {LineBody{Pricing: Area, WidthMM: 900, HeightMM: 2100, UnitPriceCents: 18000, QuantityHundredths: 200}, 90000, [3]int{2100, 378000, 7560}},
		"一才 30.3 公分的，才數比較少":  {LineBody{Pricing: Area, WidthMM: 900, HeightMM: 2100, UnitPriceCents: 18000, QuantityHundredths: 200}, 91809, [3]int{2059, 370620, 7412}},
		"不到最低才數，用最低才數":       {LineBody{Pricing: Area, WidthMM: 200, HeightMM: 200, MinCaiHundredths: 100, UnitPriceCents: 18000, QuantityHundredths: 100}, 90000, [3]int{100, 18000, 180}},
		"3 公尺半，每公尺 150":      {LineBody{Pricing: Length, LengthMM: 3500, UnitPriceCents: 15000, QuantityHundredths: 400}, 90000, [3]int{0, 52500, 2100}},
		"一件 2.345 公斤，每公斤 65": {LineBody{Pricing: Weight, WeightGrams: 2345, UnitPriceCents: 6500, QuantityHundredths: 1000}, 90000, [3]int{0, 15243, 1524}},
		"便宜的小零件，一件不先進位到元":    {LineBody{Pricing: Count, UnitPriceCents: 450, QuantityHundredths: 1_000_000}, 90000, [3]int{0, 450, 45000}},
		"數量有小數":              {LineBody{Pricing: Count, UnitPriceCents: 10000, QuantityHundredths: 250}, 90000, [3]int{0, 10000, 250}},
	} {
		line := c.in.priced(c.caiMM2)
		if got := [3]int{line.CaiHundredths, line.PieceCents, line.Amount}; got != c.want {
			t.Errorf("%s：要 %+v，算出 %+v", name, c.want, got)
		}
	}
}

func TestClosedMonthsAreLocked(t *testing.T) {
	db := testkit.DB(t, migrations.FS)
	client := store.Client(db)
	who, err := (&staff.Service{DB: db, Ent: client}).Create(ctx, staff.CreateParams{Username: "boss", Password: "pass-1234", DisplayName: "老闆", Role: staff.Boss})
	if err != nil {
		t.Fatal(err)
	}
	check := func(day time.Time) error {
		return db.WithTx(ctx, func(tx *sql.Tx) error { return CheckOpen(ctx, tx, day) })
	}
	march := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	if closed, err := ClosedThrough(ctx, db.Q()); err != nil || closed != nil {
		t.Fatalf("還沒關過帳：%v %v", closed, err)
	}
	if err := check(march); err != nil {
		t.Fatalf("沒關帳都能寫：%v", err)
	}
	err = db.WithTx(ctx, func(tx *sql.Tx) error {
		if err := LockBooks(ctx, tx); err != nil {
			return err
		}
		return store.InTx(tx).BookClosing.Create().SetMonth(march).SetAction("CLOSE").SetClosedThrough(march).SetStaffID(who.ID).Exec(ctx)
	})
	if err != nil {
		t.Fatal(err)
	}
	var failure *errs.Error
	for _, day := range []time.Time{march.AddDate(0, 1, -1), march, march.AddDate(0, -2, 0)} {
		if err := check(day); !errors.As(err, &failure) || failure.Code != "MONTH_CLOSED" {
			t.Errorf("%s 在關帳的月份以前，不能寫：%v", day.Format(DateFormat), err)
		}
	}
	if err := check(march.AddDate(0, 1, 0)); err != nil {
		t.Errorf("下個月還能寫：%v", err)
	}
	if err := client.BookClosing.Create().SetMonth(march).SetAction("REOPEN").SetStaffID(who.ID).Exec(ctx); err == nil {
		t.Error("重開沒填原因，資料庫要擋")
	}
	if err := client.BookClosing.Create().SetMonth(march).SetAction("REOPEN").SetReason("補單").SetStaffID(who.ID).Exec(ctx); err != nil {
		t.Fatal(err)
	}
	if err := check(march); err != nil {
		t.Errorf("重開以後能寫：%v", err)
	}
}

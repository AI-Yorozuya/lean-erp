package salesorder

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"strings"
	"sync"
	"testing"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/apps/quote"
	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

var ctx = context.Background()

type fixture struct {
	t      *testing.T
	svc    *Service
	quotes *quote.Service
	api    *testkit.Client
	boss   int
	sales  int
}

func setup(t *testing.T) *fixture {
	t.Helper()
	db := testkit.DB(t, migrations.FS)
	client := store.Client(db)
	people := &staff.Service{DB: db, Ent: client}
	tokens, err := auth.New("test-secret-at-least-32-bytes-long!!", false, db, store.RefreshTokens{})
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{t: t, svc: &Service{DB: db, Ent: client}, quotes: &quote.Service{DB: db, Ent: client}}
	f.api = testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{
		App(f.svc, staff.Require(people, tokens, staff.Boss, staff.Sales)),
	}}))
	if status, _ := f.api.Do("GET", "/api/v1/sales-orders", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看訂單：%d", status)
	}
	for _, p := range []staff.CreateParams{
		{Username: "sales", Password: "pass-1234", DisplayName: "小美", Role: staff.Sales},
		{Username: "boss", Password: "pass-1234", DisplayName: "老闆", Role: staff.Boss},
	} {
		who, err := people.Create(ctx, p)
		if err != nil {
			t.Fatal(err)
		}
		f.sales, f.boss = f.boss, who.ID
	}
	cookie, err := tokens.CookieFor(staff.Kind, f.boss)
	if err != nil {
		t.Fatal(err)
	}
	f.api.SetCookie(cookie)
	if err := (&customer.Service{DB: db, Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	if err := (&company.Service{Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	return f
}

func body() SalesOrderBody {
	return SalesOrderBody{
		CustomerID: 1, CustomerPO: " PO-778 ", OrderDate: "2026-12-28", ShipAddress: "示範路 1 號", PaymentTerms: "月結 30 天",
		Items: []SalesOrderItemBody{
			{LineBody: document.LineBody{Name: "支架", Spec: "A-001", Pricing: document.Count, Unit: "個", QuantityHundredths: 300, UnitPriceCents: 1250}, DueDate: "2027-01-20"},
			{LineBody: document.LineBody{Name: "底板", Pricing: document.Count, Unit: "片", QuantityHundredths: 10000, UnitPriceCents: 3333}},
		},
	}
}

func (f *fixture) do(method, path string, in any, want int) (SalesOrderOut, string) {
	f.t.Helper()
	status, raw := f.api.Do(method, "/api/v1/sales-orders"+path, in, nil)
	if status != want {
		f.t.Fatalf("%s %s 要回 %d：%d %s", method, path, want, status, raw)
	}
	var out SalesOrderOut
	var failure struct{ Code string }
	var err error
	switch {
	case status >= 400:
		err = json.Unmarshal([]byte(raw), &failure)
	case status == 200:
		err = json.Unmarshal([]byte(raw), &out)
	}
	if err != nil {
		f.t.Fatal(err)
	}
	return out, failure.Code
}

func (f *fixture) openQuote() *quote.QuoteOut {
	f.t.Helper()
	made, err := f.quotes.Create(ctx, quote.SaveParams{
		ByID: f.sales, CustomerID: 1, QuoteDate: "2026-12-24", PaymentTerms: "現金", TaxIncluded: true,
		Items: []document.LineBody{
			{Name: "清玻", Pricing: document.Area, WidthMM: 900, HeightMM: 2100, MinCaiHundredths: 100, Unit: "片", QuantityHundredths: 200, UnitPriceCents: 18000},
			{Name: "把手", Pricing: document.Count, Unit: "個", QuantityHundredths: 250, UnitPriceCents: 10000},
		},
	})
	if err != nil {
		f.t.Fatal(err)
	}
	return made
}

func convert(quoteID int, again bool) map[string]any {
	return map[string]any{"quote_id": quoteID, "again": again}
}

func draftNumber(n int) string {
	return fmt.Sprintf("TSO%s-%04d", document.Today().Format("200601"), n)
}

func reason(text string) map[string]string {
	return map[string]string{"reason": text}
}

func adjust(items ...AdjustItemBody) map[string]any {
	return map[string]any{"items": items}
}

func TestQuoteBecomesOrder(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	if _, err := (&company.Service{Ent: f.svc.Ent}).Save(ctx, company.SaveParams{Name: "甲公司", CaiMM2: 91809}); err != nil {
		t.Fatal(err)
	}
	order, _ := f.do("POST", "/from-quote", convert(source.ID, false), 200)
	if order.Status != Draft || order.Number != draftNumber(1) || order.QuoteID != source.ID || order.QuoteNumber != source.Number {
		t.Errorf("轉過來是草稿、用暫時號、記得來自哪張報價單：%+v", order)
	}
	if order.CustomerID != 1 || order.StaffName != "小美" || order.PaymentTerms != "現金" || !order.TaxIncluded || order.CaiMM2 != source.CaiMM2 {
		t.Errorf("老闆按的，業務也是報價的那個人；條件照報價單：%+v", order)
	}
	if len(order.Items) != 2 || order.Items[0].LineOut != source.Items[0] || order.Items[1].LineOut != source.Items[1] || order.Total != source.Total || order.Items[0].DueDate != "" {
		t.Errorf("品項和金額要跟報價單一模一樣，交期空著：%+v 報價是 %+v", order, source)
	}
	if order.OrderDate != document.Today().Format(document.DateFormat) {
		t.Errorf("訂單日是今天：%s", order.OrderDate)
	}
}

func (f *fixture) quoteStatus(id int) quote.Status {
	f.t.Helper()
	found, err := f.quotes.Get(ctx, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return found.Status
}

func TestCancelledQuoteCannotBecomeOrder(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	if _, err := f.quotes.Cancel(ctx, quote.CancelParams{ID: source.ID, ByID: f.sales, Reason: "不做"}); err != nil {
		t.Fatal(err)
	}
	if _, code := f.do("POST", "/from-quote", convert(source.ID, false), 409); code != "QUOTE_CANCELLED" {
		t.Errorf("作廢的不能轉：%s", code)
	}
	f.do("POST", "/from-quote", convert(999, false), 404)
}

func TestConvertingAgainAsksFirst(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	first, _ := f.do("POST", "/from-quote", convert(source.ID, false), 200)
	status, raw := f.api.Do("POST", "/api/v1/sales-orders/from-quote", convert(source.ID, false), nil)
	if status != 409 || !strings.Contains(raw, "QUOTE_ALREADY_ORDERED") || !strings.Contains(raw, first.Number) {
		t.Errorf("要說已經有哪一張：%d %s", status, raw)
	}
	second, _ := f.do("POST", "/from-quote", convert(source.ID, true), 200)
	if second.ID == first.ID || second.QuoteID != source.ID {
		t.Errorf("確認了還是能再轉：%+v", second)
	}
	f.do("DELETE", fmt.Sprintf("/%d", first.ID), nil, 204)
	if third, _ := f.do("POST", "", body(), 200); third.Number != draftNumber(3) {
		t.Errorf("刪掉的暫時號不再用：%s", third.Number)
	}
	f.do("POST", fmt.Sprintf("/%d/confirm", second.ID), nil, 200)
	f.do("POST", fmt.Sprintf("/%d/cancel", second.ID), reason("客戶不做了"), 200)
	f.do("POST", "/from-quote", convert(source.ID, false), 200)
}

func TestDoubleClickMakesOneOrder(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	failures := make([]error, 5)
	var wait sync.WaitGroup
	for i := range failures {
		wait.Go(func() { _, failures[i] = f.svc.Convert(ctx, ConvertParams{QuoteID: source.ID, ByID: f.sales}) })
	}
	wait.Wait()
	made, err := f.svc.Ent.SalesOrder.Query().Count(ctx)
	if err != nil || made != 1 {
		t.Errorf("同時按好幾次只能有一張：%d %v %v", made, err, errors.Join(failures...))
	}
}

func TestQuoteFollowsItsOrders(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	first, _ := f.do("POST", "/from-quote", convert(source.ID, false), 200)
	second, _ := f.do("POST", "/from-quote", convert(source.ID, true), 200)
	if got := f.quoteStatus(source.ID); got != quote.Won {
		t.Errorf("轉訂單，報價單就是成交：%s", got)
	}
	drop := func() error {
		_, err := f.quotes.Cancel(ctx, quote.CancelParams{ID: source.ID, ByID: f.sales, Reason: "不做"})
		return err
	}
	if err := drop(); err == nil || !strings.Contains(err.Error(), "已經有訂單") {
		t.Errorf("有訂單就不能作廢：%v", err)
	}
	f.do("DELETE", fmt.Sprintf("/%d", first.ID), nil, 204)
	if got := f.quoteStatus(source.ID); got != quote.Won {
		t.Errorf("還有另一張訂單，還是成交：%s", got)
	}
	f.do("POST", fmt.Sprintf("/%d/confirm", second.ID), nil, 200)
	f.do("POST", fmt.Sprintf("/%d/cancel", second.ID), reason("客戶不做了"), 200)
	if got := f.quoteStatus(source.ID); got != quote.Quoting {
		t.Errorf("訂單都沒了就回到報價中：%s", got)
	}
	if err := f.quotes.Delete(ctx, quote.DeleteParams{ID: source.ID, ByID: f.sales}); err == nil || !strings.Contains(err.Error(), "轉過訂單") {
		t.Errorf("轉過訂單的不能刪：%v", err)
	}
	if err := drop(); err != nil {
		t.Errorf("可以作廢：%v", err)
	}
}

func TestOrderWithoutQuote(t *testing.T) {
	f := setup(t)
	order, _ := f.do("POST", "", body(), 200)
	if order.QuoteID != 0 || order.StaffName != "老闆" || order.CustomerPO != "PO-778" || order.Items[0].DueDate != "2027-01-20" || order.Items[1].DueDate != "" {
		t.Errorf("直接開的訂單：%+v", order)
	}
	if order.Subtotal != 3371 || order.Tax != 169 || order.Total != 3540 {
		t.Errorf("12.5×3=37.5→38，加 3333 是 3371，稅 168.55→169：%+v", order)
	}
	again := body()
	again.CustomerID, again.Items = 2, again.Items[:1]
	if updated, _ := f.do("PUT", "/1", again, 200); updated.CustomerID != 2 || len(updated.Items) != 1 || updated.Total != 40 {
		t.Errorf("草稿全部都能改：%+v", updated)
	}
}

func TestOrderFieldsAreChecked(t *testing.T) {
	f := setup(t)
	for code, change := range map[string]func(*SalesOrderBody){
		"CUSTOMER_REQUIRED":  func(b *SalesOrderBody) { b.CustomerID = 0 },
		"CUSTOMER_NOT_FOUND": func(b *SalesOrderBody) { b.CustomerID = 999 },
		"ITEMS_REQUIRED":     func(b *SalesOrderBody) { b.Items = []SalesOrderItemBody{} },
		"ORDER_DATE_INVALID": func(b *SalesOrderBody) { b.OrderDate = "2026-02-30" },
		"DUE_DATE_INVALID":   func(b *SalesOrderBody) { b.Items[1].DueDate = "x" },
		"INVALID_INPUT":      func(b *SalesOrderBody) { b.Items[0].QuantityHundredths = 0 },
		"AMOUNT_TOO_LARGE": func(b *SalesOrderBody) {
			b.Items[0].QuantityHundredths, b.Items[0].UnitPriceCents = 100_000_000, 1_000_000_000
		},
	} {
		in := body()
		change(&in)
		if _, got := f.do("POST", "", in, 400); got != code {
			t.Errorf("要回 %s：%s", code, got)
		}
	}
	made, _ := f.do("POST", "", body(), 200)
	if _, err := (&customer.Service{DB: f.svc.DB, Ent: f.svc.Ent}).SetActive(ctx, customer.SetActiveParams{ID: 2, Active: false}); err != nil {
		t.Fatal(err)
	}
	other := body()
	other.CustomerID = 2
	for _, step := range [][2]string{{"POST", ""}, {"PUT", fmt.Sprintf("/%d", made.ID)}} {
		if _, code := f.do(step[0], step[1], other, 409); code != "CUSTOMER_INACTIVE" {
			t.Errorf("不能選停用的客戶：%s", code)
		}
	}
	source := f.openQuote()
	order, _ := f.do("POST", "/from-quote", convert(source.ID, false), 200)
	other.CustomerID = 3
	if _, code := f.do("PUT", fmt.Sprintf("/%d", order.ID), other, 409); code != "CUSTOMER_LOCKED" {
		t.Errorf("從報價單來的不能換客戶：%s", code)
	}
}

func TestConfirmedOrder(t *testing.T) {
	f := setup(t)
	f.do("POST", "", body(), 200)
	if _, code := f.do("POST", "/1/cancel", reason("不做"), 409); code != "CANCEL_NOT_ALLOWED" {
		t.Errorf("草稿用刪的，不用取消：%s", code)
	}
	if _, code := f.do("POST", "/1/adjust", adjust(AdjustItemBody{QuantityHundredths: 100}, AdjustItemBody{QuantityHundredths: 100}), 409); code != "ADJUST_NOT_ALLOWED" {
		t.Errorf("草稿直接改：%s", code)
	}
	confirmed, _ := f.do("POST", "/1/confirm", nil, 200)
	if want := "SO" + document.Today().Format("200601") + "-0001"; confirmed.Number != want || confirmed.StatusLabel != "已確認" || confirmed.StageLabel != "未出貨" {
		t.Errorf("確認後才給正式單號 %s：%+v", want, confirmed)
	}
	for _, step := range []struct {
		method, path string
		in           any
		code         string
	}{
		{"POST", "/1/confirm", nil, "STATUS_NOT_ALLOWED"}, {"PUT", "/1", body(), "ORDER_LOCKED"}, {"DELETE", "/1", nil, "DELETE_NOT_ALLOWED"},
	} {
		if _, code := f.do(step.method, step.path, step.in, 409); code != step.code {
			t.Errorf("確認後不能 %s %s：%s", step.method, step.path, code)
		}
	}
	changed, _ := f.do("POST", "/1/adjust", adjust(AdjustItemBody{QuantityHundredths: 500, DueDate: "2027-02-01"}, AdjustItemBody{QuantityHundredths: 10000}), 200)
	if changed.Items[0].QuantityHundredths != 500 || changed.Items[0].DueDate != "2027-02-01" || changed.Items[0].UnitPriceCents != 1250 || changed.Subtotal != 3396 || changed.Number != confirmed.Number {
		t.Errorf("確認後改得了數量和交期：%+v", changed)
	}
	if cleared, _ := f.do("POST", "/1/adjust", adjust(AdjustItemBody{QuantityHundredths: 500}, AdjustItemBody{QuantityHundredths: 10000}), 200); cleared.Items[0].DueDate != "" {
		t.Errorf("交期可以清掉：%+v", cleared.Items[0])
	}
	if dropped, _ := f.do("POST", "/1/adjust", adjust(AdjustItemBody{QuantityHundredths: 500}, AdjustItemBody{QuantityHundredths: 0}), 200); dropped.Items[1].Amount != 0 || dropped.Subtotal != 63 {
		t.Errorf("整項不要可以改成 0：%+v", dropped)
	}
	for code, items := range map[string][]AdjustItemBody{
		"ITEMS_MISMATCH":    {{QuantityHundredths: 100}},
		"DUE_DATE_INVALID":  {{QuantityHundredths: 100, DueDate: "x"}, {QuantityHundredths: 100}},
		"INVALID_INPUT":     {{QuantityHundredths: -1}, {QuantityHundredths: 100}},
		"QUANTITY_REQUIRED": {{QuantityHundredths: 0}, {QuantityHundredths: 0}},
	} {
		if _, got := f.do("POST", "/1/adjust", adjust(items...), 400); got != code {
			t.Errorf("要回 %s：%s", code, got)
		}
	}
	if _, code := f.do("POST", "/1/cancel", reason(" "), 400); code != "REASON_REQUIRED" {
		t.Errorf("取消要填原因：%s", code)
	}
	cancelled, _ := f.do("POST", "/1/cancel", reason("客戶不做了"), 200)
	if cancelled.StatusLabel != "已取消" || cancelled.CancelReason != "客戶不做了" || cancelled.Number != confirmed.Number {
		t.Errorf("取消後單號留著：%+v", cancelled)
	}
	f.do("POST", "/1/cancel", reason("再一次"), 409)
	f.do("GET", "/9", nil, 404)
	f.do("DELETE", "/9", nil, 404)
}

func TestOrderHistory(t *testing.T) {
	f := setup(t)
	f.do("POST", "", body(), 200)
	f.do("POST", "/1/confirm", nil, 200)
	f.do("POST", "/1/adjust", adjust(AdjustItemBody{QuantityHundredths: 500, DueDate: "2027-02-01"}, AdjustItemBody{QuantityHundredths: 10000}), 200)
	f.do("POST", "/1/cancel", reason("客戶不做了"), 200)
	var logs []document.LogOut
	f.api.Do("GET", "/api/v1/sales-orders/1/history", nil, &logs)
	labels := make([]string, len(logs))
	for i, log := range logs {
		labels[i] = log.ActionLabel
	}
	if got := strings.Join(labels, " "); got != "取消 修改 變更狀態 新增" {
		t.Fatalf("每一步都要留紀錄：%s", got)
	}
	if got := fmt.Sprint(logs[1].Changes); got != "[{EDIT 支架 數量 3 5} {EDIT 支架 交期 2027-01-20 2027-02-01}]" {
		t.Errorf("改數量、改交期都要記：%s", got)
	}
	if got := fmt.Sprint(logs[2].Changes); !strings.Contains(got, "單號 "+draftNumber(1)+" SO") {
		t.Errorf("要記暫時號換成哪個正式單號：%s", got)
	}
	var out SalesOrderCompareOut
	path := fmt.Sprintf("/api/v1/sales-orders/1/compare?a=%d&b=%d", logs[0].ID, logs[3].ID)
	if status, raw := f.api.Do("GET", path, nil, &out); status != 200 || out.Before.Order.Items[0].QuantityHundredths != 300 || out.After.Order.Items[0].DueDate != "2027-02-01" || len(out.Items) != 2 {
		t.Errorf("兩版要比對得出來：%d %s", status, raw)
	}
	if _, err := f.svc.Compare(ctx, CompareParams{ID: 2, LogIDs: [2]int{logs[0].ID, logs[3].ID}}); err == nil {
		t.Error("別張單的不能比對")
	}
}

func TestListOrders(t *testing.T) {
	f := setup(t)
	source := f.openQuote()
	late := body()
	late.Items[0].DueDate, late.Items[1].DueDate = "2026-01-20", "2026-01-10"
	f.do("POST", "", late, 200)
	confirmed, _ := f.do("POST", "/1/confirm", nil, 200)
	f.do("POST", "", late, 200)
	f.do("POST", "/from-quote", convert(source.ID, false), 200)
	other := body()
	other.CustomerID, other.CustomerPO = 2, ""
	f.do("POST", "", other, 200)
	f.do("POST", "/4/confirm", nil, 200)
	dropped, _ := f.do("POST", "/4/cancel", reason("不做"), 200)

	list := func(query string) (rows []SalesOrderRow, counts map[string]int) {
		t.Helper()
		var out struct {
			Results []SalesOrderRow
			Counts  map[string]int
		}
		if status, raw := f.api.Do("GET", "/api/v1/sales-orders"+query, nil, &out); status != 200 {
			t.Fatalf("列表要打得開：%d %s", status, raw)
		}
		return out.Results, out.Counts
	}
	for query, want := range map[string]int{
		"": 3, "?status=ALL": 4, "?status=DRAFT": 2, "?status=WAITING": 1, "?status=PARTIAL": 0, "?status=DONE": 0, "?status=CANCELLED": 1,
		"?search=" + confirmed.Number: 1, "?search=" + dropped.Number: 1, "?search=" + strings.ToLower(draftNumber(2)): 1, "?search=" + draftNumber(1): 1, "?search=" + draftNumber(9): 0, "?search=TSO": 2,
		"?search=po-778": 2, "?search=" + source.Number: 1, "?search=%E6%B8%85%E7%8E%BB": 1,
		fmt.Sprintf("?quote_id=%d", source.ID): 1, "?customer_id=2": 0, "?customer_id=2&status=ALL": 1,
	} {
		if rows, _ := list(query); len(rows) != want {
			t.Errorf("%q 要有 %d 筆：%d", query, want, len(rows))
		}
	}
	rows, counts := list("?status=ALL")
	if want := map[string]int{"ACTIVE": 3, "DRAFT": 2, "WAITING": 1, "PARTIAL": 0, "DONE": 0, "CANCELLED": 1}; !maps.Equal(counts, want) {
		t.Errorf("每個狀態的張數：%v", counts)
	}
	for _, row := range rows {
		if row.Overdue != (row.ID == 1) {
			t.Errorf("已確認又過了交期的才標出來：%+v", row)
		}
		if row.ID == 1 && (row.DueDate != "2026-01-10" || row.ItemsText != "支架 等 2 項" || row.Total != 3540) {
			t.Errorf("交期要顯示最早的：%+v", row)
		}
	}
}

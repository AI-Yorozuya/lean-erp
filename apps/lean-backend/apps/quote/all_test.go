package quote

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"lean-backend/apps/customer"
	"lean-backend/apps/document"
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
	t   *testing.T
	svc *Service
	api *testkit.Client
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
	svc := &Service{DB: db, Ent: client}
	api := testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{
		App(svc, staff.Require(people, tokens, staff.Boss, staff.Sales)),
	}}))
	if status, _ := api.Do("GET", "/api/v1/quotes", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看報價單：%d", status)
	}
	who, err := people.Create(ctx, staff.CreateParams{Username: "sales", Password: "pass-1234", DisplayName: "小美", Role: staff.Sales})
	if err != nil {
		t.Fatal(err)
	}
	cookie, err := tokens.CookieFor(staff.Kind, who.ID)
	if err != nil {
		t.Fatal(err)
	}
	api.SetCookie(cookie)
	if err := (&customer.Service{Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	return &fixture{t: t, svc: svc, api: api}
}

func body() QuoteBody {
	return QuoteBody{
		CustomerID: 1, QuoteDate: "2026-12-24", ValidUntil: "2027-01-23", Delivery: "30 天", PaymentTerms: "月結 30 天",
		Items: []ItemBody{
			{Name: "支架", DrawingNo: "A-001", DrawingRev: "B", Material: "SUS304", Quantity: 3, UnitPriceCents: 1250},
			{Name: "底板", Quantity: 100, UnitPriceCents: 3333},
		},
	}
}

func (f *fixture) do(method, path string, in any, want int) (QuoteOut, string) {
	f.t.Helper()
	status, raw := f.api.Do(method, "/api/v1/quotes"+path, in, nil)
	if status != want {
		f.t.Fatalf("%s %s 要回 %d：%d %s", method, path, want, status, raw)
	}
	var out QuoteOut
	var failure struct{ Code string }
	switch {
	case status >= 400:
		f.decode(raw, &failure)
	case status == 200:
		f.decode(raw, &out)
	}
	return out, failure.Code
}

func (f *fixture) decode(raw string, into any) {
	f.t.Helper()
	if err := json.Unmarshal([]byte(raw), into); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) list(query string) []QuoteRow {
	f.t.Helper()
	var out struct{ Results []QuoteRow }
	if status, raw := f.api.Do("GET", "/api/v1/quotes"+query, nil, &out); status != 200 {
		f.t.Fatalf("列表要打得開：%d %s", status, raw)
	}
	return out.Results
}

func TestCreateQuote(t *testing.T) {
	f := setup(t)
	period := document.Today().Format("200601")
	first, _ := f.do("POST", "", body(), 200)
	if first.Number != "Q"+period+"-0001" || first.Status != Draft || first.StaffName != "小美" || first.CustomerName == "" {
		t.Errorf("一建立就有單號、是草稿、記得是誰開的：%+v", first)
	}
	if first.Items[0].Amount != 38 || first.Items[1].Amount != 3333 || first.Subtotal != 3371 || first.Tax != 169 || first.Total != 3540 {
		t.Errorf("12.5×3=37.5→38，33.33×100=3333，小計 3371，稅 168.55→169，總計 3540：%+v", first)
	}

	included := body()
	included.TaxIncluded, included.ValidUntil = true, ""
	second, _ := f.do("POST", "", included, 200)
	if second.Number != "Q"+period+"-0002" || second.Tax != 0 || second.Total != 3371 || second.ValidUntil != "" {
		t.Errorf("號碼接著發；含稅的不另加稅；有效期可以空著：%+v", second)
	}
}

func TestQuoteFieldsAreChecked(t *testing.T) {
	f := setup(t)
	for code, change := range map[string]func(*QuoteBody){
		"CUSTOMER_REQUIRED":   func(b *QuoteBody) { b.CustomerID = 0 },
		"CUSTOMER_NOT_FOUND":  func(b *QuoteBody) { b.CustomerID = 999 },
		"ITEMS_REQUIRED":      func(b *QuoteBody) { b.Items = []ItemBody{} },
		"ITEM_NAME_REQUIRED":  func(b *QuoteBody) { b.Items[1].Name = " " },
		"QUOTE_DATE_INVALID":  func(b *QuoteBody) { b.QuoteDate = "2026-02-30" },
		"VALID_UNTIL_INVALID": func(b *QuoteBody) { b.ValidUntil = "2026-12-23" },
		"INVALID_INPUT":       func(b *QuoteBody) { b.Items[0].Quantity = 0 },
	} {
		in := body()
		change(&in)
		if _, got := f.do("POST", "", in, 400); got != code {
			t.Errorf("要回 %s：%s", code, got)
		}
	}
	bad := body()
	bad.ValidUntil = "x"
	if _, got := f.do("POST", "", bad, 400); got != "VALID_UNTIL_INVALID" {
		t.Errorf("有效期不是日期：%s", got)
	}
	if created, _ := f.do("POST", "", body(), 200); !strings.HasSuffix(created.Number, "-0001") {
		t.Errorf("沒存成的不能吃掉號碼：%s", created.Number)
	}
}

func TestOnlyDraftsCanBeEditedOrDeleted(t *testing.T) {
	f := setup(t)
	f.do("POST", "", body(), 200)
	in := body()
	in.Items, in.ValidUntil, in.Delivery = in.Items[:1], "", "45 天"
	in.Items[0].UnitPriceCents = 2000
	updated, _ := f.do("PUT", "/1", in, 200)
	if len(updated.Items) != 1 || updated.Subtotal != 60 || updated.ValidUntil != "" || updated.Delivery != "45 天" {
		t.Errorf("草稿要改得了：%+v", updated)
	}
	f.do("PUT", "/1", in, 200)
	f.do("POST", "/1/send", nil, 200)
	if _, code := f.do("PUT", "/1", in, 409); code != "QUOTE_LOCKED" {
		t.Errorf("送出後不能改：%s", code)
	}
	if _, code := f.do("DELETE", "/1", nil, 409); code != "DELETE_NOT_ALLOWED" {
		t.Errorf("送出後不能刪：%s", code)
	}

	f.do("POST", "", body(), 200)
	f.do("DELETE", "/2", nil, 204)
	f.do("GET", "/2", nil, 404)
	f.do("DELETE", "/2", nil, 404)
	f.do("PUT", "/2", in, 404)
	if third, _ := f.do("POST", "", body(), 200); !strings.HasSuffix(third.Number, "-0003") {
		t.Errorf("刪掉的號碼跳過、不重用：%s", third.Number)
	}

	var logs []document.LogOut
	f.api.Do("GET", "/api/v1/quotes/1/history", nil, &logs)
	if len(logs) != 3 || logs[0].ActionLabel != "改狀態" || logs[1].ActionLabel != "修改" || logs[2].ActionLabel != "新增" || logs[0].StaffName != "小美" {
		t.Fatalf("新的在前面；沒改到東西的存檔不記：%+v", logs)
	}
	if got := fmt.Sprint(logs[0].Changes); got != "[{狀態 草稿 已送出}]" {
		t.Errorf("要記改前和改後：%s", got)
	}
	if got := fmt.Sprint(logs[1].Changes); !strings.Contains(got, "{第 1 項 單價 12.50 20.00}") || !strings.Contains(got, "{第 2 項 品名 底板 }") {
		t.Errorf("改單價、拿掉品項都要記：%s", got)
	}
	deleted, err := f.svc.History(ctx, 2)
	if err != nil || len(deleted) != 2 || deleted[0].ActionLabel != "刪除" {
		t.Errorf("刪掉的草稿，紀錄還在：%+v %v", deleted, err)
	}
}

func TestQuoteStatus(t *testing.T) {
	f := setup(t)
	f.do("POST", "", body(), 200)
	if _, code := f.do("POST", "/1/win", nil, 409); code != "STATUS_NOT_ALLOWED" {
		t.Errorf("草稿不能直接成交：%s", code)
	}
	for _, step := range []struct {
		path string
		want Status
	}{{"/1/send", Sent}, {"/1/lose", Lost}, {"/1/win", Won}, {"/1/lose", Lost}} {
		if out, _ := f.do("POST", step.path, nil, 200); out.Status != step.want {
			t.Errorf("%s 之後要是 %s：%s", step.path, step.want, out.Status)
		}
	}
	f.do("POST", "/1/send", nil, 409)

	if _, code := f.do("POST", "/1/cancel", map[string]string{"reason": " "}, 400); code != "REASON_REQUIRED" {
		t.Errorf("作廢要填原因：%s", code)
	}
	out, _ := f.do("POST", "/1/cancel", map[string]string{"reason": "客戶改圖"}, 200)
	if out.Status != Cancelled || out.CancelReason != "客戶改圖" || out.StatusLabel != "作廢" {
		t.Errorf("作廢要記原因：%+v", out)
	}
	if _, code := f.do("POST", "/1/cancel", map[string]string{"reason": "再一次"}, 409); code != "ALREADY_CANCELLED" {
		t.Errorf("作廢過的不能再作廢：%s", code)
	}
	f.do("POST", "/1/win", nil, 409)
}

func TestListQuotes(t *testing.T) {
	f := setup(t)
	first, _ := f.do("POST", "", body(), 200)
	other := body()
	other.CustomerID, other.Items = 2, other.Items[1:]
	f.do("POST", "", other, 200)
	f.do("POST", "/1/cancel", map[string]string{"reason": "客戶改圖"}, 200)

	for query, want := range map[string]int{
		"": 1, "?status=CANCELLED": 1, "?status=SENT": 0, "?status=DRAFT": 1,
		"?search=" + first.Number: 1, "?search=" + strings.ToLower(first.Number): 1,
		"?search=Q": 1, "?search=A-001": 0, "?search=A-001&status=CANCELLED": 1, "?search=%E5%BA%95%E6%9D%BF": 1,
	} {
		if got := len(f.list(query)); got != want {
			t.Errorf("%q 要有 %d 筆：%d", query, want, got)
		}
	}
	if row := f.list("?search=" + first.Number)[0]; row.ItemsText != "支架 等 2 項" || row.Total != 3540 || row.StatusLabel != "作廢" {
		t.Errorf("打完整單號找得到作廢的：%+v", row)
	}
}

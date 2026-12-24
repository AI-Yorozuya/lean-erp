package quote

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/apps/item"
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
	if err := (&company.Service{Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	return &fixture{t: t, svc: svc, api: api}
}

func body() QuoteBody {
	return QuoteBody{
		CustomerID: 1, QuoteDate: "2026-12-24", ValidUntil: "2027-01-23", Delivery: "30 天", PaymentTerms: "月結 30 天",
		Items: []QuoteItemBody{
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
		"ITEMS_REQUIRED":      func(b *QuoteBody) { b.Items = []QuoteItemBody{} },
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

const onePixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

func (f *fixture) print(id, want int) (PrintOut, string) {
	f.t.Helper()
	status, raw := f.api.Do("POST", fmt.Sprintf("/api/v1/quotes/%d/print", id), nil, nil)
	if status != want {
		f.t.Fatalf("印第 %d 張要回 %d：%d %s", id, want, status, raw)
	}
	var out PrintOut
	var failure struct{ Code string }
	if status == 200 {
		f.decode(raw, &out)
	} else {
		f.decode(raw, &failure)
	}
	return out, failure.Code
}

func (f *fixture) saveCompany(name string) {
	f.t.Helper()
	if _, err := (&company.Service{Ent: f.svc.Ent}).Save(ctx, company.SaveParams{Name: name, Terms: "匯款帳號", Stamp: onePixel}); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) saveCustomer(name, phone string) {
	f.t.Helper()
	if err := f.svc.Ent.Customer.UpdateOneID(1).SetName(name).SetTaxID("12345678").SetContact("王小姐").SetPhone(phone).Exec(ctx); err != nil {
		f.t.Fatal(err)
	}
}

func TestPrintDraft(t *testing.T) {
	f := setup(t)
	f.saveCompany("甲公司")
	f.saveCustomer("乙客戶", "02-1111")
	if created, _ := f.do("POST", "", body(), 200); created.Printed {
		t.Errorf("還沒印過：%+v", created)
	}
	draft, _ := f.print(1, 200)
	if draft.Company.Name != "甲公司" || draft.Company.Terms != "匯款帳號" || draft.Company.Stamp != "" {
		t.Errorf("草稿有抬頭、沒有章：%+v", draft.Company)
	}
	if want := (PrintCustomer{Name: "乙客戶", TaxID: "12345678", Contact: "王小姐", Phone: "02-1111"}); draft.Customer != want {
		t.Errorf("要印客戶資料：%+v", draft.Customer)
	}
	if !draft.Quote.Printed || draft.Quote.Status != Draft || draft.Quote.Total != 3540 || len(draft.Quote.Items) != 2 {
		t.Errorf("印的就是這張：%+v", draft.Quote)
	}
	f.saveCompany("甲公司新名")
	if again, _ := f.print(1, 200); again.Company.Name != "甲公司新名" {
		t.Errorf("草稿每次都印現在的公司資料：%+v", again.Company)
	}

	if _, code := f.do("DELETE", "/1", nil, 409); code != "DELETE_NOT_ALLOWED" {
		t.Errorf("印過的草稿不能刪：%s", code)
	}
	f.do("PUT", "/1", body(), 200)
	f.do("POST", "/1/cancel", map[string]string{"reason": "不做了"}, 200)
	if _, code := f.print(1, 409); code != "PRINT_NOT_ALLOWED" {
		t.Errorf("作廢的不能印：%s", code)
	}
	f.print(9, 404)

	logs, err := f.svc.History(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	labels := make([]string, len(logs))
	for i, log := range logs {
		labels[i] = log.ActionLabel
	}
	if got := strings.Join(labels, " "); got != "作廢 列印 列印 新增" || logs[1].StaffName != "小美" {
		t.Errorf("每次列印都要記、記得是誰印的：%s %+v", got, logs)
	}
}

func TestSentQuotePrintsWhatWasSent(t *testing.T) {
	f := setup(t)
	f.saveCompany("甲公司")
	f.saveCustomer("乙客戶", "02-1111")
	f.do("POST", "", body(), 200)
	f.do("POST", "/1/send", nil, 200)
	f.saveCompany("甲公司新名")
	f.saveCustomer("乙客戶新名", "02-2222")
	for _, step := range []string{"/1/win", "/1/lose"} {
		sent, _ := f.print(1, 200)
		if sent.Company.Name != "甲公司" || sent.Company.Stamp != onePixel {
			t.Errorf("要印送出時的抬頭和章：%+v", sent.Company)
		}
		if want := (PrintCustomer{Name: "乙客戶", TaxID: "12345678", Contact: "王小姐", Phone: "02-1111"}); sent.Customer != want {
			t.Errorf("要印送出時的客戶資料：%+v", sent.Customer)
		}
		f.do("POST", step, nil, 200)
	}
}

func TestSendingNeedsCompanyName(t *testing.T) {
	f := setup(t)
	if _, err := f.svc.Ent.CompanyProfile.Delete().Exec(ctx); err != nil {
		t.Fatal(err)
	}
	f.do("POST", "", body(), 200)
	if _, code := f.do("POST", "/1/send", nil, 409); code != "COMPANY_REQUIRED" {
		t.Errorf("沒填公司名稱不能送出：%s", code)
	}
	if draft, _ := f.print(1, 200); draft.Company != (company.ProfileOut{}) || draft.Quote.Status != Draft {
		t.Errorf("草稿照印，抬頭空著：%+v", draft)
	}
}

func TestQuoteLimitsCountCharacters(t *testing.T) {
	f := setup(t)
	text := func(n int) string { return strings.Repeat("長", n) }
	in := body()
	in.Delivery, in.PaymentTerms = text(100), text(100)
	in.Items[0] = QuoteItemBody{Name: text(100), DrawingNo: text(50), DrawingRev: text(20), Material: text(100), Unit: text(10), Quantity: 1}
	if created, _ := f.do("POST", "", in, 200); created.Delivery != in.Delivery || created.Items[0].Name != in.Items[0].Name {
		t.Errorf("中文也要填得到上限：%+v", created)
	}
	f.do("POST", "/1/cancel", map[string]string{"reason": text(200)}, 200)
	in.Items[0].Name = text(101)
	f.do("POST", "", in, 400)
}

func (f *fixture) lastPrices(query string) []LastPriceOut {
	f.t.Helper()
	var out []LastPriceOut
	if status, raw := f.api.Do("GET", "/api/v1/quotes/last-prices?"+query, nil, &out); status != 200 {
		f.t.Fatalf("上次報的價要查得到：%d %s", status, raw)
	}
	return out
}

func TestQuoteKeepsItsOwnCopyOfItem(t *testing.T) {
	f := setup(t)
	items := &item.Service{Ent: f.svc.Ent}
	bracket, err := items.Create(ctx, item.SaveParams{Name: "支架", DrawingNo: "A-001", Unit: "個"})
	if err != nil {
		t.Fatal(err)
	}
	in := body()
	in.Items[0].ItemID, in.Items[0].Unit = bracket.ID, " 個 "
	created, _ := f.do("POST", "", in, 200)
	if created.Items[0].ItemID != bracket.ID || created.Items[0].Unit != "個" || created.Items[1].ItemID != 0 || created.Items[1].Unit != "" {
		t.Errorf("選的要記得是哪個品項，直接打的是 0：%+v", created.Items)
	}
	if _, err := items.Update(ctx, item.SaveParams{ID: bracket.ID, Name: "改名的支架", Unit: "組"}); err != nil {
		t.Fatal(err)
	}
	if _, err := items.SetActive(ctx, item.SetActiveParams{ID: bracket.ID, Active: false}); err != nil {
		t.Fatal(err)
	}
	if again, _ := f.do("PUT", "/1", in, 200); again.Items[0].Name != "支架" || again.Items[0].Unit != "個" || again.Items[0].ItemID != bracket.ID {
		t.Errorf("品項改了、停用了，報價單不變也還能存：%+v", again.Items[0])
	}
	in.Items[0].ItemID = 999
	f.do("POST", "", in, 400)
}

func TestLastPrices(t *testing.T) {
	f := setup(t)
	items := &item.Service{Ent: f.svc.Ent}
	for _, name := range []string{"支架", "底板"} {
		if _, err := items.Create(ctx, item.SaveParams{Name: name}); err != nil {
			t.Fatal(err)
		}
	}
	quote := func(customerID int, day string, cents int, moves ...string) {
		in := body()
		in.CustomerID, in.QuoteDate, in.ValidUntil, in.TaxIncluded = customerID, day, "", true
		in.Items = []QuoteItemBody{{Name: "支架", Unit: "個", Quantity: 10, UnitPriceCents: cents, ItemID: 1}}
		out, _ := f.do("POST", "", in, 200)
		for _, move := range moves {
			f.do("POST", fmt.Sprintf("/%d/%s", out.ID, move), map[string]string{"reason": "測試"}, 200)
		}
	}
	quote(1, "2026-12-01", 100, "send")
	quote(1, "2026-12-10", 200, "send", "lose")
	quote(1, "2026-12-05", 300, "send", "win")
	quote(1, "2026-12-20", 400)
	quote(1, "2026-12-21", 500, "send", "cancel")
	quote(2, "2026-12-22", 600, "send")

	want := LastPriceOut{ItemID: 1, UnitPriceCents: 200, TaxIncluded: true, Quantity: 10, Unit: "個", QuoteDate: "2026-12-10"}
	if got := f.lastPrices("customer_id=1&item_ids=1,2"); len(got) != 1 || got[0] != want {
		t.Errorf("要報價日最新的那張，草稿、作廢、別的客戶都不算：%+v", got)
	}
	if got := f.lastPrices("customer_id=2&item_ids=1"); len(got) != 1 || got[0].UnitPriceCents != 600 {
		t.Errorf("每個客戶各看各的：%+v", got)
	}
	if got := f.lastPrices("customer_id=3&item_ids=1"); len(got) != 0 {
		t.Errorf("沒報過就是空的：%+v", got)
	}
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

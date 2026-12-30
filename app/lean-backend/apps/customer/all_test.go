package customer

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/page"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

var ctx = context.Background()

func setup(t *testing.T) (*Service, *testkit.Client, func(role staff.Role)) {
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
	return svc, api, func(role staff.Role) {
		who, err := people.Create(ctx, staff.CreateParams{Username: string(role), Password: "pass-1234", DisplayName: string(role), Role: role})
		if err != nil {
			t.Fatal(err)
		}
		cookie, err := tokens.CookieFor(staff.Kind, who.ID)
		if err != nil {
			t.Fatal(err)
		}
		api.SetCookie(cookie)
	}
}

func TestSalesManagesCustomers(t *testing.T) {
	_, api, loginAs := setup(t)
	if status, _ := api.Do("GET", "/api/v1/customers", nil, nil); status != 401 {
		t.Errorf("沒登入不能看客戶：%d", status)
	}
	loginAs(staff.Sales)

	week := 7
	body := CustomerBody{
		Name: " 甲公司 ", Phone: "02-1111", Source: "展覽", PaymentTerms: "月結 30 天", SettlementDay: 25, PaymentFrom: "SHIP", PaymentDays: &week, Note: "早上不收貨",
		TaxID: "12345678", InvoiceTitle: "甲股份有限公司", InvoiceEmail: "a@example.com", Address: "甲路 1 號", ShipAddress: "乙路 2 號",
		Contacts:     []Contact{{Name: " 王小姐 ", Title: "採購", Phone: "0900", LineID: "wang", Email: "w@example.com"}, {Name: "許會計"}},
		BankAccounts: []BankAccount{{Bank: "示範銀行", Branch: "分行", Account: "000-1", Note: "主要"}},
	}
	var created, found CustomerOut
	if status, raw := api.Do("POST", "/api/v1/customers", body, &created); status != 200 {
		t.Fatalf("業務要能新增客戶：%d %s", status, raw)
	}
	want := CustomerOut{ID: created.ID, Active: true, CustomerBody: body}
	want.Name, want.Contacts = "甲公司", []Contact{{Name: "王小姐", Title: "採購", Phone: "0900", LineID: "wang", Email: "w@example.com"}, {Name: "許會計"}}
	if !reflect.DeepEqual(created, want) {
		t.Errorf("存進去的要跟填的一樣、頭尾空白去掉：%+v", created)
	}
	if api.Do("GET", "/api/v1/customers/1", nil, &found); !reflect.DeepEqual(found, want) {
		t.Errorf("再讀要一樣：%+v", found)
	}

	body.TaxID, body.Contacts, body.BankAccounts = "", []Contact{{Name: "許會計"}, {Name: "王小姐"}}, []BankAccount{}
	var updated CustomerOut
	if status, raw := api.Do("PUT", "/api/v1/customers/1", body, &updated); status != 200 || updated.TaxID != "" || !reflect.DeepEqual(updated.Contacts, body.Contacts) || len(updated.BankAccounts) != 0 {
		t.Errorf("要改得了，統編可以清空，聯絡人照新的順序，帳號拿得掉：%d %s", status, raw)
	}
	for _, missing := range []struct{ method, path string }{{"GET", ""}, {"PUT", ""}, {"POST", "/deactivate"}} {
		var in any
		if missing.method == "PUT" {
			in = body
		}
		if status, _ := api.Do(missing.method, "/api/v1/customers/999"+missing.path, in, nil); status != 404 {
			t.Errorf("沒有這個客戶要回 404：%s%s %d", missing.method, missing.path, status)
		}
	}
}

func TestCustomerFieldsAreChecked(t *testing.T) {
	_, api, loginAs := setup(t)
	loginAs(staff.Boss)
	for code, change := range map[string]func(*CustomerBody){
		"NAME_REQUIRED":         func(b *CustomerBody) { b.Name = "  " },
		"TAX_ID_INVALID":        func(b *CustomerBody) { b.TaxID = "1234567A" },
		"EMAIL_INVALID":         func(b *CustomerBody) { b.InvoiceEmail = "abc" },
		"CONTACT_NAME_REQUIRED": func(b *CustomerBody) { b.Contacts = []Contact{{Name: "甲"}, {Phone: "09"}} },
		"ACCOUNT_REQUIRED":      func(b *CustomerBody) { b.BankAccounts = []BankAccount{{Bank: "示範銀行"}} },
		"INVALID_INPUT":         func(b *CustomerBody) { b.SettlementDay = 32 },
	} {
		body := CustomerBody{Name: "甲公司", SettlementDay: endOfMonth, Contacts: []Contact{}, BankAccounts: []BankAccount{}}
		change(&body)
		var failure struct{ Code string }
		if status, _ := api.Do("POST", "/api/v1/customers", body, &failure); status != 400 || failure.Code != code {
			t.Errorf("要回 %s：%d %s", code, status, failure.Code)
		}
	}
	body := CustomerBody{Name: "甲", SettlementDay: endOfMonth, Contacts: []Contact{{Name: "乙", Email: "bad"}}, BankAccounts: []BankAccount{}}
	if status, _ := api.Do("POST", "/api/v1/customers", body, nil); status != 400 {
		t.Errorf("聯絡人的 email 不對要擋：%d", status)
	}
}

func TestCustomerLimitsCountCharacters(t *testing.T) {
	_, api, loginAs := setup(t)
	loginAs(staff.Sales)
	text := func(n int) string { return strings.Repeat("長", n) }
	body := CustomerBody{
		Name: text(100), Phone: text(50), Source: text(50), PaymentTerms: text(100), SettlementDay: 1, Note: text(500), InvoiceTitle: text(100),
		Address: text(200), ShipAddress: text(200), Contacts: []Contact{{Name: text(50), Title: text(50), Phone: text(50), LineID: text(50)}},
		BankAccounts: []BankAccount{{Bank: text(50), Branch: text(50), Account: text(30), Note: text(100)}},
	}
	if status, raw := api.Do("POST", "/api/v1/customers", body, nil); status != 200 {
		t.Errorf("中文也要填得到上限：%d %s", status, raw)
	}
	body.Name = text(101)
	if status, _ := api.Do("POST", "/api/v1/customers", body, nil); status != 400 {
		t.Errorf("超過上限要擋：%d", status)
	}
}

func TestSearchAndDeactivate(t *testing.T) {
	svc, api, loginAs := setup(t)
	loginAs(staff.Sales)
	for range 2 {
		if err := svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	count := func(p ListParams) int {
		found, err := svc.List(ctx, p)
		if err != nil {
			t.Fatal(err)
		}
		return found.Count
	}
	for search, want := range map[string]int{"": 3, "範例": 1, "00000002": 1, "黃老闆": 1, "許會計": 1, "0900-000-001": 1, "0000-0003": 1, "沒有這家": 0} {
		if got := count(ListParams{Params: page.Params{Search: search}}); got != want {
			t.Errorf("搜尋 %q 要找到 %d 筆：%d", search, want, got)
		}
	}
	var stopped CustomerOut
	if status, _ := api.Do("POST", "/api/v1/customers/1/deactivate", nil, &stopped); status != 200 || stopped.Active || len(stopped.Contacts) != 2 {
		t.Errorf("要能停用，資料還在：%d %+v", status, stopped)
	}
	for status, want := range map[string]int{"": 2, "active": 2, "inactive": 1, "all": 3} {
		if got := count(ListParams{Status: status}); got != want {
			t.Errorf("狀態 %q 要有 %d 筆：%d", status, want, got)
		}
	}
	if status, _ := api.Do("POST", "/api/v1/customers/1/activate", nil, nil); status != 200 || count(ListParams{}) != 3 {
		t.Errorf("要能恢復：%d", status)
	}
}

func TestRowShowsPrimaryContact(t *testing.T) {
	svc, _, _ := setup(t)
	if _, err := svc.Create(ctx, CustomerBody{Name: "沒有公司電話", SettlementDay: 1, Contacts: []Contact{{Name: "甲", Phone: "0911"}, {Name: "乙"}}}); err != nil {
		t.Fatal(err)
	}
	found, err := svc.List(ctx, ListParams{})
	if err != nil || found.Results[0].Contact != "甲" || found.Results[0].Phone != "0911" {
		t.Errorf("列表顯示第一位聯絡人，沒有公司電話就用他的：%+v %v", found, err)
	}
}

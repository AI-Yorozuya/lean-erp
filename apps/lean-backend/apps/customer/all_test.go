package customer

import (
	"context"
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
	svc := &Service{Ent: client}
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

	var created CustomerOut
	body := map[string]string{"name": " 甲公司 ", "tax_id": "12345678", "contact": "王小姐", "phone": "02-1111", "source": "展覽"}
	if status, raw := api.Do("POST", "/api/v1/customers", body, &created); status != 200 {
		t.Fatalf("業務要能新增客戶：%d %s", status, raw)
	}
	want := CustomerOut{ID: created.ID, Name: "甲公司", TaxID: "12345678", Contact: "王小姐", Phone: "02-1111", Source: "展覽"}
	if created != want {
		t.Errorf("存進去的要跟填的一樣、頭尾空白去掉：%+v", created)
	}

	body["contact"], body["tax_id"] = "李先生", ""
	var updated CustomerOut
	if status, raw := api.Do("PUT", "/api/v1/customers/1", body, &updated); status != 200 || updated.Contact != "李先生" || updated.TaxID != "" {
		t.Errorf("要改得了，統編可以清空：%d %s", status, raw)
	}
	if status, _ := api.Do("PUT", "/api/v1/customers/999", body, nil); status != 404 {
		t.Errorf("沒有這個客戶要回 404：%d", status)
	}
}

func TestCustomerFieldsAreChecked(t *testing.T) {
	_, api, loginAs := setup(t)
	loginAs(staff.Boss)
	for _, c := range []struct{ name, taxID, code string }{
		{"  ", "", "NAME_REQUIRED"},
		{"甲公司", "1234567", "TAX_ID_INVALID"},
		{"甲公司", "1234567A", "TAX_ID_INVALID"},
	} {
		var failure struct{ Code string }
		body := map[string]string{"name": c.name, "tax_id": c.taxID, "contact": "", "phone": "", "source": ""}
		if status, _ := api.Do("POST", "/api/v1/customers", body, &failure); status != 400 || failure.Code != c.code {
			t.Errorf("名稱 %q、統編 %q 要回 %s：%d %s", c.name, c.taxID, c.code, status, failure.Code)
		}
	}
}

func TestCustomerLimitsCountCharacters(t *testing.T) {
	_, api, loginAs := setup(t)
	loginAs(staff.Sales)
	text := func(n int) string { return strings.Repeat("長", n) }
	body := map[string]string{"name": text(100), "tax_id": "", "contact": text(50), "phone": text(50), "source": text(50)}
	if status, raw := api.Do("POST", "/api/v1/customers", body, nil); status != 200 {
		t.Errorf("中文也要填得到上限：%d %s", status, raw)
	}
	body["name"] = text(101)
	if status, _ := api.Do("POST", "/api/v1/customers", body, nil); status != 400 {
		t.Errorf("超過上限要擋：%d", status)
	}
}

func TestSearchCustomers(t *testing.T) {
	svc, _, _ := setup(t)
	for range 2 {
		if err := svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	for search, want := range map[string]int{"": 3, "範例": 1, "00000002": 1, "黃老闆": 1, "0000-0003": 1, "沒有這家": 0} {
		found, err := svc.List(ctx, page.Params{Search: search})
		if err != nil {
			t.Fatal(err)
		}
		if found.Count != want {
			t.Errorf("搜尋 %q 要找到 %d 筆：%d", search, want, found.Count)
		}
	}
}

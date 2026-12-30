package item

import (
	"context"
	"fmt"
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

func setup(t *testing.T) (*Service, *testkit.Client) {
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
	if status, _ := api.Do("GET", "/api/v1/items", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看品項：%d", status)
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
	return svc, api
}

func TestSalesManagesItems(t *testing.T) {
	_, api := setup(t)
	body := ItemBody{Code: " P-1 ", Name: " 支架 ", Spec: "SUS304 A-001", Category: " 鈑金 ", Pricing: Area, MinCaiHundredths: 150, Unit: "個", UnitPriceCents: 18050}
	var created ItemOut
	if status, raw := api.Do("POST", "/api/v1/items", body, &created); status != 200 {
		t.Fatalf("業務要能新增品項：%d %s", status, raw)
	}
	want := ItemOut{ID: created.ID, Code: "P-1", Name: "支架", Spec: "SUS304 A-001", Category: "鈑金", Pricing: Area, MinCaiHundredths: 150, Unit: "個", UnitPriceCents: 18050, Active: true}
	if created != want {
		t.Errorf("存進去的要跟填的一樣、頭尾空白去掉：%+v", created)
	}
	body.Spec, body.Code, body.Pricing = "SUS316", "", Length
	path := fmt.Sprintf("/api/v1/items/%d", created.ID)
	var updated ItemOut
	if status, raw := api.Do("PUT", path, body, &updated); status != 200 || updated.Spec != "SUS316" || updated.Code != "" || updated.Pricing != Length || updated.MinCaiHundredths != 0 {
		t.Errorf("要改得了，料號可以清空，不是照才算的沒有最低才數：%d %s", status, raw)
	}
	for _, missing := range []struct{ method, path string }{{"PUT", ""}, {"POST", "/deactivate"}} {
		if status, _ := api.Do(missing.method, "/api/v1/items/999"+missing.path, body, nil); status != 404 {
			t.Errorf("沒有這個品項要回 404：%s %d", missing.method, status)
		}
	}
}

func TestItemFieldsAreChecked(t *testing.T) {
	_, api := setup(t)
	text := func(n int) string { return strings.Repeat("長", n) }
	full := ItemBody{Code: text(50), Name: text(100), Spec: text(200), Category: text(50), Pricing: Count, Unit: text(10)}
	if status, raw := api.Do("POST", "/api/v1/items", full, nil); status != 200 {
		t.Errorf("中文也要填得到上限：%d %s", status, raw)
	}
	for _, c := range []struct {
		body   ItemBody
		status int
		code   string
	}{
		{ItemBody{Name: "  ", Pricing: Count}, 400, "NAME_REQUIRED"},
		{ItemBody{Name: text(101), Pricing: Count}, 400, "INVALID_INPUT"},
		{ItemBody{Name: "沒選計價方式"}, 400, "INVALID_INPUT"},
		{ItemBody{Name: "別的", Code: text(50), Pricing: Count}, 409, "CODE_TAKEN"},
		{ItemBody{Name: "沒有料號", Pricing: Count}, 200, ""},
		{ItemBody{Name: "也沒有料號", Pricing: Count}, 200, ""},
	} {
		var failure struct{ Code string }
		if status, raw := api.Do("POST", "/api/v1/items", c.body, &failure); status != c.status || (c.status >= 400 && failure.Code != c.code) {
			t.Errorf("%.6s 要回 %d %s：%d %s", c.body.Name, c.status, c.code, status, raw)
		}
	}
}

func TestDeactivatedItemsAreHidden(t *testing.T) {
	svc, api := setup(t)
	for range 2 {
		if err := svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	var stopped ItemOut
	if status, _ := api.Do("POST", "/api/v1/items/1/deactivate", nil, &stopped); status != 200 || stopped.Active {
		t.Fatalf("要能停用：%d %+v", status, stopped)
	}
	count := func(p ListParams) int {
		found, err := svc.List(ctx, p)
		if err != nil {
			t.Fatal(err)
		}
		return found.Count
	}
	for status, want := range map[string]int{"": 5, "active": 5, "inactive": 1, "all": 6} {
		if got := count(ListParams{Status: status}); got != want {
			t.Errorf("狀態 %q 要有 %d 筆：%d", status, want, got)
		}
	}
	for search, want := range map[string]int{"軸心": 1, "demo-002": 1, "5mm": 1, "鋁料": 1, "sus304": 1, "固定座": 0, "沒有這個": 0} {
		if got := count(ListParams{Params: page.Params{Search: search}}); got != want {
			t.Errorf("搜尋 %q 要找到 %d 筆：%d", search, want, got)
		}
	}
	if status, _ := api.Do("POST", "/api/v1/items/1/activate", nil, nil); status != 200 || count(ListParams{}) != 6 {
		t.Errorf("要能恢復使用：%d", status)
	}
}

func TestCategories(t *testing.T) {
	svc, api := setup(t)
	if err := svc.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	var names []string
	if status, raw := api.Do("GET", "/api/v1/items/categories", nil, &names); status != 200 || len(names) != 4 {
		t.Errorf("用過的分類各出現一次，空的不算：%d %s", status, raw)
	}
	var found struct{ Results []ItemOut }
	if status, raw := api.Do("GET", "/api/v1/items?category=%E9%9B%B6%E4%BB%B6", nil, &found); status != 200 || len(found.Results) != 2 {
		t.Errorf("照分類只看零件：%d %s", status, raw)
	}
}

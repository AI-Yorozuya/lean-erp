package production

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
	"testing"

	"lean-backend/apps/customer"
	"lean-backend/apps/delivery"
	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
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
	orders *salesorder.Service
	ships  *delivery.Service
	api    *testkit.Client
	as     map[staff.Role]func()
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
	f := &fixture{t: t, svc: &Service{DB: db, Ent: client}, orders: &salesorder.Service{DB: db, Ent: client}, ships: &delivery.Service{DB: db, Ent: client}, as: map[staff.Role]func(){}}
	sales := staff.Require(people, tokens, staff.Boss, staff.Sales)
	f.api = testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{
		App(f.svc, Logins{Boss: staff.Require(people, tokens, staff.Boss), Sales: sales, Floor: staff.Require(people, tokens, staff.Boss, staff.Sales, staff.Worker)}),
		salesorder.App(f.orders, sales),
	}}))
	if status, _ := f.api.Do("GET", "/api/v1/production-orders", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看生產進度：%d", status)
	}
	for _, role := range []staff.Role{staff.Boss, staff.Sales, staff.Worker} {
		who, err := people.Create(ctx, staff.CreateParams{Username: string(role), Password: "pass-1234", DisplayName: "人" + string(role), Role: role})
		if err != nil {
			t.Fatal(err)
		}
		cookie, err := tokens.CookieFor(staff.Kind, who.ID)
		if err != nil {
			t.Fatal(err)
		}
		f.as[role] = func() { f.api.SetCookie(cookie) }
		if role == staff.Sales {
			f.sales = who.ID
		}
	}
	f.as[staff.Boss]()
	for range 2 {
		if err := f.svc.Seed(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if err := (&customer.Service{DB: db, Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	return f
}

func items(due string) []salesorder.SalesOrderItemBody {
	return []salesorder.SalesOrderItemBody{
		{LineBody: document.LineBody{Name: "支架", Spec: "A-001", Pricing: document.Count, Unit: "個", QuantityHundredths: 10000, UnitPriceCents: 12000}, DueDate: due},
		{LineBody: document.LineBody{Name: "清玻", Pricing: document.Area, WidthMM: 900, HeightMM: 2100, Unit: "片", QuantityHundredths: 250, UnitPriceCents: 18000}},
	}
}

func (f *fixture) draft(due string) *salesorder.SalesOrderOut {
	f.t.Helper()
	made, err := f.orders.Create(ctx, salesorder.SaveParams{ByID: f.sales, SalesOrderBody: salesorder.SalesOrderBody{
		CustomerID: 1, OrderDate: "2026-12-28",
		Items: items(due),
	}})
	if err != nil {
		f.t.Fatal(err)
	}
	return made
}

func (f *fixture) order(due string) *salesorder.SalesOrderOut {
	f.t.Helper()
	confirmed, err := f.orders.Confirm(ctx, salesorder.ConfirmParams{ID: f.draft(due).ID, ByID: f.sales})
	if err != nil {
		f.t.Fatal(err)
	}
	return confirmed
}

func (f *fixture) do(method, path string, in any, want int) (ProductionOut, string) {
	f.t.Helper()
	status, raw := f.api.Do(method, "/api/v1"+path, in, nil)
	if status != want {
		f.t.Fatalf("%s %s 要回 %d：%d %s", method, path, want, status, raw)
	}
	var out ProductionOut
	var failure struct{ Code string }
	var err error
	if status >= 400 {
		err = json.Unmarshal([]byte(raw), &failure)
	} else {
		err = json.Unmarshal([]byte(raw), &out)
	}
	if err != nil {
		f.t.Fatal(err)
	}
	return out, failure.Code
}

func orderPath(id int) string { return fmt.Sprintf("/production-orders/%d", id) }

func (f *fixture) pick(o *salesorder.SalesOrderOut, want int, stations ...int) string {
	f.t.Helper()
	items := []salesorder.AdjustItemBody{}
	for _, item := range o.Items {
		items = append(items, salesorder.AdjustItemBody{QuantityHundredths: item.QuantityHundredths, DueDate: item.DueDate})
	}
	_, code := f.do("POST", fmt.Sprintf("/sales-orders/%d/adjust", o.ID), map[string]any{"items": items, "work_station_ids": append([]int{}, stations...)}, want)
	return code
}

func (f *fixture) start(o *salesorder.SalesOrderOut, stations ...int) ProductionOut {
	f.t.Helper()
	f.pick(o, 200, stations...)
	started, _ := f.do("POST", orderPath(o.ID)+"/start", nil, 200)
	return started
}

func station(orderID, stationID int, action string) string {
	return fmt.Sprintf("%s/stations/%d/%s", orderPath(orderID), stationID, action)
}

func names(stations []StationProgress) string {
	out := []string{}
	for _, s := range stations {
		name := s.StationName
		if s.Finished {
			name += "✓"
		}
		out = append(out, name)
	}
	return strings.Join(out, "、")
}

func (f *fixture) stations(query string) string {
	f.t.Helper()
	var found []StationOut
	if status, raw := f.api.Do("GET", "/api/v1/work-stations"+query, nil, &found); status != 200 {
		f.t.Fatalf("要看得到站別：%d %s", status, raw)
	}
	out := []string{}
	for _, station := range found {
		out = append(out, station.Name)
	}
	return strings.Join(out, "、")
}

func TestStations(t *testing.T) {
	f := setup(t)
	if got := f.stations(""); got != "雷射、折彎、焊接、烤漆、包裝" {
		t.Fatalf("種子的站照順序：%s", got)
	}
	f.do("POST", "/work-stations", map[string]string{"name": " 攻牙 "}, 200)
	for _, c := range []struct {
		method, path, name string
		status             int
		code               string
	}{
		{"POST", "", "雷射", 409, "NAME_TAKEN"}, {"POST", "", "  ", 400, "NAME_REQUIRED"}, {"PUT", "/1", " ", 400, "NAME_REQUIRED"},
		{"PUT", "/1", "攻牙", 409, "NAME_TAKEN"}, {"PUT", "/99", "沒有", 404, ""}, {"PUT", "/1", "雷射切割", 200, ""},
	} {
		if _, code := f.do(c.method, "/work-stations"+c.path, map[string]string{"name": c.name}, c.status); c.code != "" && code != c.code {
			t.Errorf("%s 要回 %s：%s", c.name, c.code, code)
		}
	}
	f.do("POST", "/work-stations/2/deactivate", nil, 200)
	if got := f.stations(""); got != "雷射切割、焊接、烤漆、包裝、攻牙" {
		t.Errorf("停用的選不到：%s", got)
	}
	if _, code := f.do("PUT", "/work-stations/order", map[string][]int{"ids": {5, 4, 3}}, 409); code != "STATIONS_CHANGED" {
		t.Errorf("少了一站要擋：%s", code)
	}
	if status, raw := f.api.Do("PUT", "/api/v1/work-stations/order", map[string][]int{"ids": {6, 1, 3, 4, 5}}, nil); status != 200 {
		t.Fatalf("要能改順序：%d %s", status, raw)
	}
	if got := f.stations("?status=all"); got != "攻牙、雷射切割、焊接、烤漆、包裝、折彎" {
		t.Errorf("照新的順序，停用的在最後：%s", got)
	}
	f.do("POST", "/work-stations/2/activate", nil, 200)
	if got := f.stations(""); got != "攻牙、雷射切割、焊接、烤漆、包裝、折彎" {
		t.Errorf("啟用後排在最後：%s", got)
	}
}

func TestRoles(t *testing.T) {
	f := setup(t)
	order := f.order("")
	f.as[staff.Worker]()
	if status, _ := f.api.Do("GET", fmt.Sprintf("/api/v1/sales-orders/%d", order.ID), nil, nil); status != 403 {
		t.Errorf("師傅不能看訂單：%d", status)
	}
	f.do("POST", orderPath(order.ID)+"/start", nil, 403)
	f.pick(order, 403, 1)
	f.do("POST", "/work-stations", map[string]string{"name": "x"}, 403)
	f.as[staff.Sales]()
	f.do("POST", "/work-stations", map[string]string{"name": "x"}, 403)
	f.start(order, 1)
	f.as[staff.Worker]()
	done, _ := f.do("POST", station(order.ID, 1, "finish"), nil, 200)
	if done.Production != salesorder.Ready || done.Stations[0].StaffName != "人WORKER" || done.Stations[0].FinishTime == nil {
		t.Errorf("師傅按完成要記是誰、什麼時候：%+v", done)
	}
	for _, path := range []string{"/production-orders", orderPath(order.ID)} {
		_, raw := f.api.Do("GET", "/api/v1"+path, nil, nil)
		for _, word := range []string{"unit_price", "piece_cents", "subtotal", "amount", "tax"} {
			if strings.Contains(raw, word) {
				t.Errorf("%s 不能有金額：%s", path, raw)
			}
		}
	}
}

func TestPlanAndFinish(t *testing.T) {
	f := setup(t)
	order := f.order("2026-01-10")
	before, _ := f.do("GET", orderPath(order.ID), nil, 200)
	if before.Production != salesorder.NotStarted || !before.Editable || len(before.Stations) != 0 || len(before.Items) != 2 {
		t.Fatalf("還沒開始：%+v", before)
	}
	if _, code := f.do("POST", orderPath(order.ID)+"/start", nil, 400); code != "STATION_REQUIRED" {
		t.Errorf("都沒勾不能開始：%s", code)
	}
	f.pick(order, 200, 5, 1, 2, 1)
	planned, _ := f.do("GET", orderPath(order.ID), nil, 200)
	if planned.Production != salesorder.NotStarted || names(planned.Stations) != "雷射、折彎、包裝" {
		t.Fatalf("還沒開始就看得到要經過的站，照設定的順序，重複勾的算一次：%+v", planned)
	}
	if _, code := f.do("POST", station(order.ID, 1, "finish"), nil, 409); code != "PRODUCTION_NOT_STARTED" {
		t.Errorf("還沒開始不能按完成：%s", code)
	}
	started, _ := f.do("POST", orderPath(order.ID)+"/start", nil, 200)
	if started.Production != salesorder.Making || names(started.Stations) != "雷射、折彎、包裝" {
		t.Fatalf("開始了：%+v", started)
	}
	if _, code := f.do("POST", orderPath(order.ID)+"/start", nil, 409); code != "PRODUCTION_STARTED" {
		t.Errorf("不能開始兩次：%s", code)
	}
	if done, _ := f.do("POST", station(order.ID, 1, "finish"), nil, 200); names(done.Stations) != "雷射✓、折彎、包裝" || done.Production != salesorder.Making {
		t.Errorf("一站完成，別站不動：%+v", done)
	}
	if _, code := f.do("POST", station(order.ID, 1, "finish"), nil, 409); code != "STATION_FINISHED" {
		t.Errorf("做完了不能再按：%s", code)
	}
	if code := f.pick(order, 409, 2, 5); code != "STEP_FINISHED" {
		t.Errorf("做完的站不能拿掉：%s", code)
	}
	if back, _ := f.do("POST", station(order.ID, 1, "undo"), nil, 200); names(back.Stations) != "雷射、折彎、包裝" || back.Stations[0].StaffName != "" || back.Stations[0].FinishTime != nil {
		t.Errorf("退回成還沒做：%+v", back)
	}
	if _, code := f.do("POST", station(order.ID, 1, "undo"), nil, 409); code != "STATION_NOT_DONE" {
		t.Errorf("沒做完不能退回：%s", code)
	}
	if code := f.pick(order, 400); code != "STATION_REQUIRED" {
		t.Errorf("開始之後不能全部拿掉：%s", code)
	}
	f.pick(order, 200, 2, 4)
	f.do("POST", station(order.ID, 1, "finish"), nil, 404)
	f.do("POST", station(order.ID, 2, "finish"), nil, 200)
	if ready, _ := f.do("POST", station(order.ID, 4, "finish"), nil, 200); names(ready.Stations) != "折彎✓、烤漆✓" || ready.Production != salesorder.Ready {
		t.Fatalf("退回後可以改站別，全部做完是可出貨：%+v", ready)
	}
	if _, err := f.orders.Adjust(ctx, salesorder.AdjustParams{ID: order.ID, ByID: f.sales, Items: []salesorder.AdjustItemBody{{QuantityHundredths: 12000}, {QuantityHundredths: 250}}}); err != nil {
		t.Fatal(err)
	}
	if more, err := f.orders.Get(ctx, order.ID); err != nil || more.Production != salesorder.Ready || len(more.Stations) != 2 {
		t.Errorf("只改數量、沒給站別，站別和進度不動：%v %+v", err, more)
	}
	logs, err := f.orders.History(ctx, order.ID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, log := range logs {
		for _, change := range log.Changes {
			if change.Field == "站別" && change.Before == "雷射、折彎、包裝" && change.After == "折彎、烤漆" {
				found = log.StaffName == "人BOSS"
			}
		}
	}
	if !found {
		t.Errorf("改站別要留在訂單的異動紀錄：%+v", logs)
	}
}

func TestStationsAreChecked(t *testing.T) {
	f := setup(t)
	draft, order := f.draft(""), f.order("")
	f.do("POST", "/work-stations/4/deactivate", nil, 200)
	f.do("GET", orderPath(draft.ID), nil, 404)
	f.do("POST", orderPath(999)+"/start", nil, 404)
	if _, code := f.do("POST", orderPath(draft.ID)+"/start", nil, 409); code != "ORDER_NOT_CONFIRMED" {
		t.Errorf("草稿不能開始生產：%s", code)
	}
	for name, id := range map[string]int{"停用的站": 4, "沒有這一站": 99} {
		if code := f.pick(order, 400, id); code != "STATION_NOT_ACTIVE" {
			t.Errorf("%s不能勾：%s", name, code)
		}
	}
	f.pick(order, 200, 1)
	if _, err := f.ships.ShipAll(ctx, delivery.ShipAllParams{SalesOrderID: order.ID, ByID: f.sales, ShipDate: "2027-01-15"}); err != nil {
		t.Fatalf("沒開始生產也能出貨：%v", err)
	}
	if _, code := f.do("POST", orderPath(order.ID)+"/start", nil, 409); code != "ORDER_DONE" {
		t.Errorf("出完了不能再開始生產：%s", code)
	}
	if code := f.pick(order, 409, 2); code != "ORDER_DONE" {
		t.Errorf("出完了不能再改站別：%s", code)
	}
	f.pick(order, 200, 1)
}

func (f *fixture) save(o *salesorder.SalesOrderOut, customerID int, stations []int) *salesorder.SalesOrderOut {
	f.t.Helper()
	saved, err := f.orders.Update(ctx, salesorder.SaveParams{ID: o.ID, ByID: f.sales, SalesOrderBody: salesorder.SalesOrderBody{CustomerID: customerID, OrderDate: "2026-12-28", Items: items(""), WorkStationIDs: stations}})
	if err != nil {
		f.t.Fatal(err)
	}
	return saved
}

func picked(o *salesorder.SalesOrderOut) string {
	out := []string{}
	for _, s := range o.Stations {
		out = append(out, s.Name)
	}
	return strings.Join(out, "、")
}

func TestDraftKeepsStations(t *testing.T) {
	f := setup(t)
	draft := f.save(f.draft(""), 1, []int{5, 1, 1})
	if picked(draft) != "雷射、包裝" {
		t.Fatalf("草稿就存得了站別：%+v", draft.Stations)
	}
	f.do("POST", "/work-stations/5/deactivate", nil, 200)
	if again := f.save(draft, 1, []int{1, 5, 2}); picked(again) != "雷射、折彎、包裝" {
		t.Errorf("已經勾的站停用了不受影響：%+v", again.Stations)
	}
	if same := f.save(draft, 1, nil); picked(same) != "雷射、折彎、包裝" {
		t.Errorf("沒給站別就不改：%+v", same.Stations)
	}
	confirmed, err := f.orders.Confirm(ctx, salesorder.ConfirmParams{ID: draft.ID, ByID: f.sales})
	if err != nil || picked(confirmed) != "雷射、折彎、包裝" || confirmed.Production != salesorder.NotStarted {
		t.Fatalf("確認後站別還在，還沒開始生產：%v %+v", err, confirmed)
	}
	gone := f.save(f.draft(""), 1, []int{1})
	if err := f.orders.Delete(ctx, salesorder.DeleteParams{ID: gone.ID, ByID: f.sales}); err != nil {
		t.Errorf("勾了站的草稿也刪得掉：%v", err)
	}
}

func TestLastStations(t *testing.T) {
	f := setup(t)
	if first := f.draft(""); picked(first) != "" {
		t.Fatalf("這個客戶沒勾過，不帶：%+v", first.Stations)
	}
	f.save(f.draft(""), 1, []int{3, 1})
	if again := f.draft(""); picked(again) != "雷射、焊接" {
		t.Errorf("沒給站別的，帶這個客戶上一張訂單的站：%+v", again.Stations)
	}
	other := f.save(f.draft(""), 2, []int{})
	if picked(other) != "" {
		t.Errorf("給空的就是不用生產：%+v", other.Stations)
	}
	made, err := f.orders.Create(ctx, salesorder.SaveParams{ByID: f.sales, SalesOrderBody: salesorder.SalesOrderBody{CustomerID: 2, OrderDate: "2026-12-28", Items: items(""), WorkStationIDs: []int{2}}})
	if err != nil || picked(made) != "折彎" {
		t.Fatalf("有給就照給的：%v %+v", err, made)
	}
	if _, err := f.orders.Confirm(ctx, salesorder.ConfirmParams{ID: made.ID, ByID: f.sales}); err != nil {
		t.Fatal(err)
	}
	f.do("POST", "/work-stations/3/deactivate", nil, 200)
	for query, want := range map[string]string{"customer_id=1": "雷射", "customer_id=2": "折彎", "customer_id=3": "", "": ""} {
		if got := f.stations("/last?" + query); got != want {
			t.Errorf("%s 要帶出 %q：%q", query, want, got)
		}
	}
	if _, err := f.orders.Cancel(ctx, salesorder.CancelParams{ID: made.ID, ByID: f.sales, Reason: "不做"}); err != nil {
		t.Fatal(err)
	}
	if got := f.stations("/last?customer_id=2"); got != "" {
		t.Errorf("取消的訂單不算上一張：%q", got)
	}
}

func TestList(t *testing.T) {
	f := setup(t)
	f.draft("")
	late, soon, none, gone := f.order("2026-01-10"), f.order("2099-01-10"), f.order(""), f.order("2026-01-01")
	f.start(late, 1, 2)
	f.start(soon, 2)
	f.pick(none, 200, 2)
	f.do("POST", station(soon.ID, 2, "finish"), nil, 200)
	if _, err := f.orders.Cancel(ctx, salesorder.CancelParams{ID: gone.ID, ByID: f.sales, Reason: "不做"}); err != nil {
		t.Fatal(err)
	}
	var progress Progress
	list := func(query string) (rows []ProductionRow, counts map[string]int) {
		t.Helper()
		var out struct {
			Results  []ProductionRow
			Counts   map[string]int
			Progress Progress
		}
		if status, raw := f.api.Do("GET", "/api/v1/production-orders"+query, nil, &out); status != 200 {
			t.Fatalf("列表要打得開：%d %s", status, raw)
		}
		progress = out.Progress
		return out.Results, out.Counts
	}
	for query, want := range map[string][]int{
		"": {late.ID, soon.ID, none.ID}, "?status=NONE": {none.ID}, "?status=MAKING": {late.ID}, "?status=READY": {soon.ID},
		"?work_station_id=2": {late.ID}, "?work_station_id=5": {}, "?search=" + soon.Number: {soon.ID}, "?page_size=1&page=2": {soon.ID},
	} {
		rows, _ := list(query)
		ids := []int{}
		for _, row := range rows {
			ids = append(ids, row.ID)
		}
		if !slices.Equal(ids, want) {
			t.Errorf("%q 要是 %v：%v", query, want, ids)
		}
	}
	rows, counts := list("")
	if want := (Progress{Making: 1, FinishedToday: 1, FinishRate: 50}); progress != want {
		t.Errorf("今天做完 1 張、生產中 1 張，完成率 50：%+v", progress)
	}
	if want := map[string]int{"ALL": 3, "NONE": 1, "MAKING": 1, "READY": 1}; !maps.Equal(counts, want) {
		t.Errorf("每種狀態幾張：%v", counts)
	}
	if first := rows[0]; !first.Overdue || first.ProductionLabel != "生產中" || names(first.Stations) != "雷射、折彎" {
		t.Errorf("一張訂單每一站做完沒：%+v", first)
	}
	if names(rows[1].Stations) != "折彎✓" || rows[1].Stations[0].StaffName != "人BOSS" {
		t.Errorf("做完的站：%+v", rows[1].Stations)
	}
	if planned := rows[2]; planned.ProductionLabel != "未開始" || names(planned.Stations) != "折彎" {
		t.Errorf("還沒開始的也看得到要經過哪幾站：%+v", planned)
	}
	if _, err := f.ships.ShipAll(ctx, delivery.ShipAllParams{SalesOrderID: soon.ID, ByID: f.sales, ShipDate: "2027-01-15"}); err != nil {
		t.Fatal(err)
	}
	if rows, _ := list(""); len(rows) != 2 || progress.FinishedToday != 1 {
		t.Errorf("出完的不列，但還是算今天做完的：%d %+v", len(rows), progress)
	}
}

func TestWaiting(t *testing.T) {
	f := setup(t)
	order, other, planned := f.order("2026-01-10"), f.order(""), f.order("")
	f.start(order, 1, 5)
	f.start(other, 1)
	f.pick(planned, 200, 1)
	f.do("POST", "/work-stations/5/deactivate", nil, 200)
	waiting := func(want string) {
		t.Helper()
		var out ProductionList
		if status, raw := f.api.Do("GET", "/api/v1/production-orders?search=沒有這張", nil, &out); status != 200 {
			t.Fatalf("列表要打得開：%d %s", status, raw)
		}
		got := []string{}
		for _, s := range out.Stations {
			got = append(got, fmt.Sprintf("%s%d", s.Name, s.Waiting))
		}
		if strings.Join(got, " ") != want {
			t.Errorf("每站剩幾張要是 %s：%v", want, got)
		}
	}
	waiting("雷射2 折彎0 焊接0 烤漆0 包裝1")
	f.do("POST", station(order.ID, 1, "finish"), nil, 200)
	waiting("雷射1 折彎0 焊接0 烤漆0 包裝1")
	f.do("POST", station(order.ID, 5, "finish"), nil, 200)
	waiting("雷射1 折彎0 焊接0 烤漆0 包裝0")
	f.do("POST", station(order.ID, 1, "undo"), nil, 200)
	waiting("雷射2 折彎0 焊接0 烤漆0 包裝0")
	if _, err := f.ships.ShipAll(ctx, delivery.ShipAllParams{SalesOrderID: order.ID, ByID: f.sales, ShipDate: "2027-01-15"}); err != nil {
		t.Fatal(err)
	}
	waiting("雷射1 折彎0 焊接0 烤漆0")
}

func TestTwoTapsAtOnce(t *testing.T) {
	f := setup(t)
	order := f.order("")
	f.start(order, 1)
	var group sync.WaitGroup
	failed := make([]error, 6)
	for i := range failed {
		group.Go(func() {
			_, failed[i] = f.svc.FinishStation(ctx, StationWorkParams{OrderID: order.ID, WorkStationID: 1, ByID: f.sales})
		})
	}
	group.Wait()
	if ok := len(slices.DeleteFunc(slices.Clone(failed), func(err error) bool { return err != nil })); ok != 1 {
		t.Errorf("同時按只有一個算：%v", failed)
	}
}

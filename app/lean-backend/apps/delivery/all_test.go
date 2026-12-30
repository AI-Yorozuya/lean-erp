package delivery

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"strings"
	"sync"
	"testing"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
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

type fixture struct {
	t      *testing.T
	svc    *Service
	orders *salesorder.Service
	api    *testkit.Client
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
	f := &fixture{t: t, svc: &Service{DB: db, Ent: client}, orders: &salesorder.Service{DB: db, Ent: client}}
	f.api = testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{App(f.svc, staff.Require(people, tokens, staff.Boss, staff.Sales))}}))
	if status, _ := f.api.Do("GET", "/api/v1/delivery-notes", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看銷貨單：%d", status)
	}
	who, err := people.Create(ctx, staff.CreateParams{Username: "sales", Password: "pass-1234", DisplayName: "小美", Role: staff.Sales})
	if err != nil {
		t.Fatal(err)
	}
	f.sales = who.ID
	cookie, err := tokens.CookieFor(staff.Kind, f.sales)
	if err != nil {
		t.Fatal(err)
	}
	f.api.SetCookie(cookie)
	if err := (&customer.Service{DB: db, Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	return f
}

func (f *fixture) draft(customerID int) *salesorder.SalesOrderOut {
	f.t.Helper()
	made, err := f.orders.Create(ctx, salesorder.SaveParams{ByID: f.sales, SalesOrderBody: salesorder.SalesOrderBody{
		CustomerID: customerID, CustomerPO: "PO-778", OrderDate: "2026-12-28", ShipAddress: "示範路 1 號",
		Items: []salesorder.SalesOrderItemBody{
			{LineBody: document.LineBody{Name: "支架", Spec: "A-001", Pricing: document.Count, Unit: "個", QuantityHundredths: 10000, UnitPriceCents: 12000}, DueDate: "2026-01-20"},
			{LineBody: document.LineBody{Name: "清玻", Pricing: document.Area, WidthMM: 900, HeightMM: 2100, Unit: "片", QuantityHundredths: 200, UnitPriceCents: 18000}, DueDate: "2026-01-10"},
		},
	}})
	if err != nil {
		f.t.Fatal(err)
	}
	return made
}

func (f *fixture) order(customerID int) *salesorder.SalesOrderOut {
	f.t.Helper()
	confirmed, err := f.orders.Confirm(ctx, salesorder.ConfirmParams{ID: f.draft(customerID).ID, ByID: f.sales})
	if err != nil {
		f.t.Fatal(err)
	}
	return confirmed
}

func (f *fixture) orderNow(id int) *salesorder.SalesOrderOut {
	f.t.Helper()
	found, err := f.orders.Get(ctx, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return found
}

func (f *fixture) do(method, path string, in any, want int) (NoteOut, string) {
	f.t.Helper()
	status, raw := f.api.Do(method, "/api/v1/delivery-notes"+path, in, nil)
	if status != want {
		f.t.Fatalf("%s %s 要回 %d：%d %s", method, path, want, status, raw)
	}
	var out NoteOut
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

func note(quantities map[int]int) map[string]any {
	items := []NoteItemBody{}
	for id, quantity := range quantities {
		items = append(items, NoteItemBody{SalesOrderItemID: id, QuantityHundredths: quantity})
	}
	return map[string]any{"ship_date": "2027-01-15", "ship_address": " 工廠後門 ", "contact": "阿明", "phone": "02-0000-0000", "note": "走後門", "items": items}
}

func ship(orderID int, quantities map[int]int) map[string]any {
	out := note(quantities)
	out["sales_order_id"] = orderID
	return out
}

func shipAll(orderID int) map[string]any {
	return map[string]any{"sales_order_id": orderID, "ship_date": "2027-01-15"}
}

func reason(text string) map[string]string {
	return map[string]string{"reason": text}
}

func noteNumber(n int) string {
	return fmt.Sprintf("DN%s-%04d", document.Today().Format("200601"), n)
}

func TestShipInBatches(t *testing.T) {
	f := setup(t)
	order := f.order(1)
	bracket, glass := order.Items[0].SalesOrderItemID, order.Items[1].SalesOrderItemID
	first, _ := f.do("POST", "", ship(order.ID, map[int]int{glass: 100, bracket: 6000}), 200)
	if first.Number != noteNumber(1) || first.StatusLabel != "已出貨" || first.OrderNumber != order.Number || first.CustomerPO != "PO-778" || first.StaffName != "小美" || first.ShipAddress != "工廠後門" || first.Contact != "阿明" {
		t.Errorf("存檔就算出貨，內容照填的：%+v", first)
	}
	if len(first.Items) != 2 || first.Items[0].Name != "支架" || first.Items[0].Amount != 7200 || first.Items[1].Amount != 3780 || first.Subtotal != 10980 || first.Tax != 549 || first.Total != 11529 {
		t.Errorf("照訂單的順序和單價，金額照這次出的數量算：%+v", first)
	}
	now := f.orderNow(order.ID)
	if now.StageLabel != "部分出貨" || now.Items[0].ShippedHundredths != 6000 || now.Items[1].ShippedHundredths != 100 || now.Total != order.Total {
		t.Errorf("訂單要看得到已出多少，金額不變：%+v", now)
	}
	if _, code := f.do("POST", "", ship(order.ID, map[int]int{bracket: 4001}), 409); code != "OVER_SHIPPED" {
		t.Errorf("不能超過還沒出的：%s", code)
	}
	var blank NoteBody
	path := fmt.Sprintf("/api/v1/delivery-notes/blank?sales_order_id=%d", order.ID)
	if status, raw := f.api.Do("GET", path, nil, &blank); status != 200 || len(blank.Items) != 2 || blank.Items[0].QuantityHundredths != 4000 || blank.ShipAddress != "示範路 1 號" || blank.Contact == "" || blank.ShipDate != document.Today().Format(document.DateFormat) {
		t.Errorf("部分出貨先帶還沒出的：%d %s", status, raw)
	}
	second, _ := f.do("POST", "/ship-all", shipAll(order.ID), 200)
	if second.Items[0].QuantityHundredths != 4000 || second.Items[1].QuantityHundredths != 100 || second.ShipAddress != "示範路 1 號" || second.Contact == "" || second.ShipDate != "2027-01-15" {
		t.Errorf("全部出貨是剩下的全出，地址照訂單、聯絡人照客戶：%+v", second)
	}
	if done := f.orderNow(order.ID); done.StageLabel != "已出完" {
		t.Errorf("出完了：%+v", done)
	}
	if _, code := f.do("POST", "/ship-all", shipAll(order.ID), 409); code != "NOTHING_LEFT" {
		t.Errorf("出完不能再出：%s", code)
	}
	f.do("GET", fmt.Sprintf("/blank?sales_order_id=%d", order.ID), nil, 409)
	f.do("GET", "/blank?sales_order_id=999", nil, 404)
	if first.Total+second.Total != order.Total {
		t.Errorf("兩張加起來要等於訂單：%d + %d，訂單 %d", first.Total, second.Total, order.Total)
	}
}

func TestTwoPeopleShipAtOnce(t *testing.T) {
	f := setup(t)
	order := f.order(1)
	bracket := order.Items[0].SalesOrderItemID
	var wg sync.WaitGroup
	failures := make(chan error, 8)
	for range 8 {
		wg.Go(func() {
			_, err := f.svc.Create(ctx, CreateParams{SalesOrderID: order.ID, ByID: f.sales, NoteBody: NoteBody{ShipDate: "2027-01-15", Items: []NoteItemBody{{SalesOrderItemID: bracket, QuantityHundredths: 3000}}}})
			failures <- err
		})
	}
	wg.Wait()
	close(failures)
	made := 0
	for err := range failures {
		if err == nil {
			made++
		}
	}
	if shipped := f.orderNow(order.ID).Items[0].ShippedHundredths; made != 3 || shipped != 9000 {
		t.Errorf("訂 100、每次出 30，只能成功 3 次：成功 %d 次，已出 %d", made, shipped)
	}
}

func TestEditAndCancelNote(t *testing.T) {
	f := setup(t)
	order := f.order(1)
	bracket, glass := order.Items[0].SalesOrderItemID, order.Items[1].SalesOrderItemID
	f.do("POST", "", ship(order.ID, map[int]int{bracket: 6000}), 200)
	f.do("POST", "", ship(order.ID, map[int]int{bracket: 1000}), 200)
	if _, code := f.do("PUT", "/1", note(map[int]int{bracket: 9001}), 409); code != "OVER_SHIPPED" {
		t.Errorf("改的時候也不能超過：%s", code)
	}
	changed, _ := f.do("PUT", "/1", note(map[int]int{bracket: 9000, glass: 200}), 200)
	if changed.Items[0].QuantityHundredths != 9000 || len(changed.Items) != 2 || changed.Number != noteNumber(1) || f.orderNow(order.ID).StageLabel != "已出完" {
		t.Errorf("自己原本出的不算在內，可以加到剛好出完：%+v", changed)
	}
	if _, err := f.orders.Cancel(ctx, salesorder.CancelParams{ID: order.ID, ByID: f.sales, Reason: "不做"}); err == nil {
		t.Error("出過貨的訂單不能取消")
	}
	adjust := func(bracketQuantity, glassQuantity int) error {
		_, err := f.orders.Adjust(ctx, salesorder.AdjustParams{ID: order.ID, ByID: f.sales, Items: []salesorder.AdjustItemBody{{QuantityHundredths: bracketQuantity}, {QuantityHundredths: glassQuantity}}})
		return err
	}
	if err := adjust(9999, 200); err == nil || !strings.Contains(err.Error(), "第 1 項已經出了 100") {
		t.Errorf("訂單數量不能少於已出：%v", err)
	}
	if _, code := f.do("POST", "/1/cancel", reason(" "), 400); code != "REASON_REQUIRED" {
		t.Errorf("作廢要填原因：%s", code)
	}
	dropped, _ := f.do("POST", "/1/cancel", reason("開錯"), 200)
	if now := f.orderNow(order.ID); dropped.StatusLabel != "作廢" || now.Items[0].ShippedHundredths != 1000 || now.Items[1].ShippedHundredths != 0 || now.StageLabel != "部分出貨" {
		t.Errorf("作廢的數量要加回還沒出的：%+v", now)
	}
	if _, code := f.do("PUT", "/1", note(map[int]int{bracket: 100}), 409); code != "NOTE_LOCKED" {
		t.Errorf("作廢的不能改：%s", code)
	}
	if _, code := f.do("POST", "/1/cancel", reason("再一次"), 409); code != "CANCEL_NOT_ALLOWED" {
		t.Errorf("不能作廢兩次：%s", code)
	}
	if err := adjust(1000, 0); err != nil || f.orderNow(order.ID).StageLabel != "已出完" {
		t.Errorf("客戶不要剩下的，改成已出的數量就算出完：%v", err)
	}
	f.do("POST", "/2/cancel", reason("開錯"), 200)
	if _, err := f.orders.Cancel(ctx, salesorder.CancelParams{ID: order.ID, ByID: f.sales, Reason: "不做"}); err != nil {
		t.Errorf("銷貨單都作廢了，訂單就能取消：%v", err)
	}
	if _, code := f.do("POST", "/ship-all", shipAll(order.ID), 409); code != "ORDER_NOT_CONFIRMED" {
		t.Errorf("取消的訂單不能出貨：%s", code)
	}
}

func TestNoteFieldsAreChecked(t *testing.T) {
	f := setup(t)
	order, other, draft := f.order(1), f.order(2), f.draft(1)
	bracket := order.Items[0].SalesOrderItemID
	badDate := ship(order.ID, map[int]int{bracket: 100})
	badDate["ship_date"] = "x"
	twice := ship(order.ID, nil)
	twice["items"] = []NoteItemBody{{bracket, 100}, {bracket, 100}}
	for _, step := range []struct {
		in   map[string]any
		want int
		code string
	}{
		{badDate, 400, "SHIP_DATE_INVALID"},
		{twice, 400, "ITEM_REPEATED"},
		{ship(order.ID, nil), 400, "ITEMS_REQUIRED"},
		{ship(order.ID, map[int]int{bracket: 0}), 400, "INVALID_INPUT"},
		{ship(order.ID, map[int]int{other.Items[0].SalesOrderItemID: 100}), 400, "ITEMS_MISMATCH"},
		{ship(draft.ID, map[int]int{draft.Items[0].SalesOrderItemID: 100}), 409, "ORDER_NOT_CONFIRMED"},
	} {
		if _, code := f.do("POST", "", step.in, step.want); code != step.code {
			t.Errorf("要回 %s：%s", step.code, code)
		}
	}
	f.do("POST", "", ship(999, map[int]int{bracket: 100}), 404)
	f.do("GET", "/9", nil, 404)
	f.do("PUT", "/9", note(map[int]int{bracket: 100}), 404)
	if made, _ := f.do("POST", "/ship-all", shipAll(order.ID), 200); made.Number != noteNumber(1) {
		t.Errorf("沒開成的不佔號碼：%s", made.Number)
	}
}

func TestPrintNote(t *testing.T) {
	f := setup(t)
	f.do("POST", "/ship-all", shipAll(f.order(1).ID), 200)
	if _, code := f.do("GET", "/1/paper", nil, 409); code != "COMPANY_REQUIRED" {
		t.Errorf("沒填公司名稱不能印：%s", code)
	}
	if _, err := (&company.Service{Ent: f.svc.Ent}).Save(ctx, company.SaveParams{Name: "甲公司", CaiMM2: 90000}); err != nil {
		t.Fatal(err)
	}
	before, _ := f.do("GET", "/1", nil, 200)
	if err := f.svc.Ent.Customer.UpdateOneID(1).SetName("改名公司").Exec(ctx); err != nil {
		t.Fatal(err)
	}
	var paper PaperOut
	if status, raw := f.api.Do("GET", "/api/v1/delivery-notes/1/paper", nil, &paper); status != 200 || paper.Company.Name != "甲公司" || paper.Note.CustomerName != before.CustomerName || paper.Note.CustomerName == "改名公司" {
		t.Errorf("公司印現在的，客戶名稱印出貨當時的：%d %s", status, raw)
	}
	f.do("POST", "/1/cancel", reason("開錯"), 200)
	if _, code := f.do("GET", "/1/paper", nil, 409); code != "PRINT_NOT_ALLOWED" {
		t.Errorf("作廢的不能印：%s", code)
	}
}

func TestNoteHistory(t *testing.T) {
	f := setup(t)
	order := f.order(1)
	bracket := order.Items[0].SalesOrderItemID
	f.do("POST", "", ship(order.ID, map[int]int{bracket: 6000}), 200)
	f.do("PUT", "/1", note(map[int]int{bracket: 6000}), 200)
	f.do("PUT", "/1", note(map[int]int{bracket: 5000}), 200)
	f.do("POST", "/1/cancel", reason("開錯"), 200)
	var logs []document.LogOut
	f.api.Do("GET", "/api/v1/delivery-notes/1/history", nil, &logs)
	labels := make([]string, len(logs))
	for i, log := range logs {
		labels[i] = log.ActionLabel
	}
	if got := strings.Join(labels, " "); got != "作廢 修改 新增" {
		t.Fatalf("每一步都要留紀錄，沒改到的不記：%s", got)
	}
	if got := fmt.Sprint(logs[1].Changes); got != "[{EDIT 支架 數量 60 50}]" {
		t.Errorf("改數量要記：%s", got)
	}
	var out NoteCompareOut
	path := fmt.Sprintf("/api/v1/delivery-notes/1/compare?a=%d&b=%d", logs[1].ID, logs[2].ID)
	if status, raw := f.api.Do("GET", path, nil, &out); status != 200 || out.Before.Note.Items[0].QuantityHundredths != 6000 || out.After.Note.Items[0].QuantityHundredths != 5000 || len(out.Items) != 1 {
		t.Errorf("兩版要比對得出來：%d %s", status, raw)
	}
	f.do("GET", "/2/compare?a=1&b=2", nil, 404)
}

func TestListNotes(t *testing.T) {
	f := setup(t)
	order, other := f.order(1), f.order(2)
	bracket := order.Items[0].SalesOrderItemID
	f.do("POST", "", ship(order.ID, map[int]int{bracket: 6000}), 200)
	f.do("POST", "", ship(order.ID, map[int]int{bracket: 1000}), 200)
	f.do("POST", "/ship-all", shipAll(other.ID), 200)
	f.do("POST", "/2/cancel", reason("開錯"), 200)
	for query, want := range map[string]int{
		"": 2, "?status=ALL": 3, "?status=CANCELLED": 1, "?search=" + noteNumber(2): 1, "?search=dn": 2, "?search=" + order.Number: 1, "?search=po-778": 2,
		"?search=%E6%B8%85%E7%8E%BB": 1, "?customer_id=1": 1, "?customer_id=1&status=ALL": 2, fmt.Sprintf("?sales_order_id=%d&status=ALL", order.ID): 2,
	} {
		var out struct {
			Results []NoteRow
			Counts  map[string]int
		}
		if status, raw := f.api.Do("GET", "/api/v1/delivery-notes"+query, nil, &out); status != 200 || len(out.Results) != want {
			t.Errorf("%q 要有 %d 筆：%d %s", query, want, status, raw)
		}
		if query == "" && !maps.Equal(out.Counts, map[string]int{"SHIPPED": 2, "CANCELLED": 1}) {
			t.Errorf("每個狀態的張數：%v", out.Counts)
		}
	}
	stages := func(stage string) []salesorder.SalesOrderRow {
		t.Helper()
		found, err := f.orders.List(ctx, salesorder.ListParams{Params: page.Params{Page: 1, PageSize: 20}, Status: stage})
		if err != nil {
			t.Fatal(err)
		}
		return found.Results
	}
	if rows := stages("PARTIAL"); len(rows) != 1 || rows[0].ID != order.ID || !rows[0].Overdue || rows[0].DueDate != "2026-01-10" {
		t.Errorf("還沒出完又過交期的要標：%+v", rows)
	}
	if rows := stages("DONE"); len(rows) != 1 || rows[0].ID != other.ID || rows[0].Overdue || rows[0].StatusLabel != "已出完" {
		t.Errorf("出完的不再標過期：%+v", rows)
	}
	if rows := stages("WAITING"); len(rows) != 0 {
		t.Errorf("沒有未出貨的：%+v", rows)
	}
}

package receivable

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/delivery"
	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/errs"
	"lean-backend/core/testkit"
	"lean-backend/core/web"
	"lean-backend/db/migrations"
	"lean-backend/db/store"
)

var ctx = context.Background()

type fixture struct {
	t       *testing.T
	svc     *Service
	orders  *salesorder.Service
	notes   *delivery.Service
	api     *testkit.Client
	tokens  *auth.Tokens
	people  map[staff.Role]int
	company *company.Service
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
	f := &fixture{
		t: t, svc: &Service{DB: db, Ent: client}, orders: &salesorder.Service{DB: db, Ent: client}, notes: &delivery.Service{DB: db, Ent: client},
		tokens: tokens, people: map[staff.Role]int{}, company: &company.Service{Ent: client},
	}
	f.api = testkit.NewClient(t, web.New(web.Options{Title: "test", Apps: []app.App{App(f.svc, Logins{
		Viewers: staff.Require(people, tokens, staff.Boss, staff.Accountant, staff.Sales),
		Books:   staff.Require(people, tokens, staff.Boss, staff.Accountant),
		Boss:    staff.Require(people, tokens, staff.Boss),
	})}}))
	if status, _ := f.api.Do("GET", "/api/v1/receivables", nil, nil); status != 401 {
		t.Fatalf("沒登入不能看應收帳款：%d", status)
	}
	for _, role := range []staff.Role{staff.Boss, staff.Accountant, staff.Sales, staff.Worker} {
		who, err := people.Create(ctx, staff.CreateParams{Username: "u" + string(role), Password: "pass-1234", DisplayName: "人" + string(role), Role: role})
		if err != nil {
			t.Fatal(err)
		}
		f.people[role] = who.ID
	}
	if err := (&customer.Service{DB: db, Ent: client}).Seed(ctx); err != nil {
		t.Fatal(err)
	}
	f.as(staff.Accountant)
	return f
}

func (f *fixture) as(role staff.Role) {
	f.t.Helper()
	cookie, err := f.tokens.CookieFor(staff.Kind, f.people[role])
	if err != nil {
		f.t.Fatal(err)
	}
	f.api.SetCookie(cookie)
}

func (f *fixture) call(method, path string, in, out any, want int) string {
	f.t.Helper()
	status, raw := f.api.Do(method, "/api/v1"+path, in, nil)
	if status != want {
		f.t.Fatalf("%s %s 要回 %d：%d %s", method, path, want, status, raw)
	}
	var failure struct{ Code string }
	target := out
	if status >= 400 {
		target = &failure
	}
	if target != nil {
		if err := json.Unmarshal([]byte(raw), target); err != nil {
			f.t.Fatal(err)
		}
	}
	return failure.Code
}

func (f *fixture) shipped(customerID int, shipDate string, pieces ...int) []*delivery.NoteOut {
	f.t.Helper()
	total := 0
	for _, piece := range pieces {
		total += piece
	}
	draft, err := f.orders.Create(ctx, salesorder.SaveParams{ByID: f.people[staff.Sales], SalesOrderBody: salesorder.SalesOrderBody{
		CustomerID: customerID, CustomerPO: "PO-1", OrderDate: "2026-01-02", WorkStationIDs: []int{},
		Items: []salesorder.SalesOrderItemBody{{LineBody: document.LineBody{Name: "支架", Pricing: document.Count, Unit: "個", QuantityHundredths: total * 100, UnitPriceCents: 10000}, DueDate: "2026-01-20"}},
	}})
	if err != nil {
		f.t.Fatal(err)
	}
	order, err := f.orders.Confirm(ctx, salesorder.ConfirmParams{ID: draft.ID, ByID: f.people[staff.Sales]})
	if err != nil {
		f.t.Fatal(err)
	}
	out := make([]*delivery.NoteOut, len(pieces))
	for i, piece := range pieces {
		out[i], err = f.notes.Create(ctx, delivery.CreateParams{SalesOrderID: order.ID, ByID: f.people[staff.Sales], NoteBody: delivery.NoteBody{
			ShipDate: shipDate, Items: []delivery.NoteItemBody{{SalesOrderItemID: order.Items[0].SalesOrderItemID, QuantityHundredths: piece * 100}},
		}})
		if err != nil {
			f.t.Fatal(err)
		}
	}
	return out
}

func receipt(customerID, amount int, allocations ...AllocationBody) ReceiptBody {
	return ReceiptBody{CustomerID: customerID, ReceiveDate: "2026-02-10", Method: "TRANSFER", Amount: amount, Allocations: allocations}
}

func (f *fixture) open(customerID int) string {
	f.t.Helper()
	var out ReceivableOut
	f.call("GET", fmt.Sprintf("/receivables/%d", customerID), nil, &out, 200)
	text := ""
	for _, n := range out.Items {
		text += fmt.Sprintf("%s:%d/%d/%d/%d/%d ", n.Number[len(n.Number)-1:], n.Total, n.Received, n.Pending, n.Short, n.Unpaid)
	}
	return text + fmt.Sprintf("| %d/%d", out.Unpaid, out.Notes)
}

func day(text string) time.Time {
	out, _ := time.Parse(document.DateFormat, text)
	return out
}

func TestDueDate(t *testing.T) {
	for _, c := range []struct {
		ship, from string
		settle     int
		days       int
		want       string
	}{
		{"2026-01-10", "SETTLEMENT", 25, 30, "2026-02-24"},
		{"2026-01-25", "SETTLEMENT", 25, 30, "2026-02-24"},
		{"2026-01-26", "SETTLEMENT", 25, 30, "2026-03-27"},
		{"2026-02-10", "SETTLEMENT", 31, 0, "2026-02-28"},
		{"2026-12-31", "SETTLEMENT", 31, 60, "2027-03-01"},
		{"2026-12-28", "SETTLEMENT", 5, 10, "2027-01-15"},
		{"2026-01-10", "SHIP", 25, 7, "2026-01-17"},
	} {
		got := dueOf(noteRow{ShipDate: day(c.ship), PaymentFrom: c.from, SettlementDay: c.settle, PaymentDays: c.days}).Format(document.DateFormat)
		if got != c.want {
			t.Errorf("%s 出貨、%s、結帳日 %d、%d 天內付款，期限要是 %s：%s", c.ship, c.from, c.settle, c.days, c.want, got)
		}
	}
	overdue := toOpenNoteOut(noteRow{Total: 100, Received: 40}, day("2026-01-10"), day("2026-01-15"))
	settled := toOpenNoteOut(noteRow{Total: 100, Received: 70, Short: 30}, day("2026-01-10"), day("2026-01-15"))
	if overdue.OverdueDays != 5 || overdue.Unpaid != 60 || settled.OverdueDays != 0 || settled.Unpaid != 0 {
		t.Errorf("沒收完的過期 5 天，結清的不算過期：%+v %+v", overdue, settled)
	}
}

func TestReceive(t *testing.T) {
	f := setup(t)
	notes := f.shipped(1, "2026-01-10", 40, 60)
	other := f.shipped(2, "2026-01-10", 10)
	first, second := notes[0].ID, notes[1].ID
	if notes[0].Total != 4200 || notes[1].Total != 6300 {
		t.Fatalf("40 個、60 個，一個 100 元加 5%% 稅：%d %d", notes[0].Total, notes[1].Total)
	}
	if got := f.open(1); got != "1:4200/0/0/0/4200 2:6300/0/0/0/6300 | 10500/2" {
		t.Fatalf("出貨就算應收：%s", got)
	}

	for _, c := range []struct {
		body ReceiptBody
		want int
		code string
	}{
		{receipt(1, 100, AllocationBody{DeliveryNoteID: first, Amount: 90}), 400, "ALLOCATION_MISMATCH"},
		{receipt(1, 4201, AllocationBody{DeliveryNoteID: first, Amount: 4201}), 409, "OVER_ALLOCATED"},
		{receipt(1, 4200, AllocationBody{DeliveryNoteID: first, Amount: 4200, ShortAmount: 1, ShortReason: "FEE"}), 409, "OVER_ALLOCATED"},
		{receipt(1, 100, AllocationBody{DeliveryNoteID: other[0].ID, Amount: 100}), 400, "NOTES_MISMATCH"},
		{receipt(1, 200, AllocationBody{DeliveryNoteID: first, Amount: 100}, AllocationBody{DeliveryNoteID: first, Amount: 100}), 400, "NOTE_REPEATED"},
		{receipt(1, 100, AllocationBody{DeliveryNoteID: first, Amount: 100, ShortAmount: 5}), 400, "SHORT_REASON_REQUIRED"},
		{receipt(1, 100, AllocationBody{DeliveryNoteID: first, Amount: 100}, AllocationBody{DeliveryNoteID: second}), 400, "ALLOCATION_EMPTY"},
		{receipt(1, 100, AllocationBody{DeliveryNoteID: first, Amount: 100, ShortAmount: 5, ShortReason: "BAD_DEBT"}), 403, "BAD_DEBT_NEEDS_BOSS"},
		{ReceiptBody{CustomerID: 1, ReceiveDate: "2/10", Method: "CASH", Amount: 100, Allocations: []AllocationBody{{DeliveryNoteID: first, Amount: 100}}}, 400, "RECEIVE_DATE_INVALID"},
		{ReceiptBody{CustomerID: 1, ReceiveDate: "2026-02-10", Method: "CHECK", Amount: 100, Allocations: []AllocationBody{{DeliveryNoteID: first, Amount: 100}}}, 400, "CHECK_NUMBER_REQUIRED"},
		{ReceiptBody{CustomerID: 1, ReceiveDate: "2026-02-10", Method: "CHECK", CheckNumber: "AB1", Amount: 100, Allocations: []AllocationBody{{DeliveryNoteID: first, Amount: 100}}}, 400, "CHECK_DUE_DATE_INVALID"},
	} {
		if code := f.call("POST", "/receipts", c.body, nil, c.want); code != c.code {
			t.Errorf("%+v 要回 %s：%s", c.body, c.code, code)
		}
	}
	f.as(staff.Sales)
	f.call("POST", "/receipts", receipt(1, 100, AllocationBody{DeliveryNoteID: first, Amount: 100}), nil, 403)
	f.call("GET", "/receivables", nil, nil, 200)
	f.as(staff.Worker)
	f.call("GET", "/receivables", nil, nil, 403)
	f.as(staff.Accountant)

	var paid ReceiptOut
	f.call("POST", "/receipts", receipt(1, 5170, AllocationBody{DeliveryNoteID: first, Amount: 4170, ShortAmount: 30, ShortReason: "FEE"}, AllocationBody{DeliveryNoteID: second, Amount: 1000}), &paid, 200)
	if paid.Number == "" || paid.StatusLabel != "已收" || paid.ShortAmount != 30 || paid.StaffName != "人ACCOUNTANT" || paid.Allocations[0].ShortReasonLabel != "匯費" {
		t.Errorf("收款：%+v", paid)
	}
	if got := f.open(1); got != "2:6300/1000/0/0/5300 | 5300/1" {
		t.Errorf("第一張扣匯費結清，第二張收了 1000：%s", got)
	}

	check := ReceiptBody{CustomerID: 1, ReceiveDate: "2026-02-12", Method: "CHECK", CheckNumber: " AB123 ", CheckDueDate: "2026-03-31", Amount: 3000, Allocations: []AllocationBody{{DeliveryNoteID: second, Amount: 3000}}}
	var cheque ReceiptOut
	f.call("POST", "/receipts", check, &cheque, 200)
	if cheque.StatusLabel != "未兌現" || cheque.CheckNumber != "AB123" || cheque.CheckDueDate != "2026-03-31" {
		t.Errorf("支票：%+v", cheque)
	}
	if got := f.open(1); got != "2:6300/1000/3000/0/5300 | 5300/1" {
		t.Errorf("支票還沒兌現不算已收：%s", got)
	}
	if code := f.call("POST", "/receipts", receipt(1, 2301, AllocationBody{DeliveryNoteID: second, Amount: 2301}), nil, 409); code != "OVER_ALLOCATED" {
		t.Errorf("沒兌現的支票也佔額度：%s", code)
	}
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cash", paid.ID), map[string]string{"cashed_date": "2026-03-31"}, nil, 409); code != "CASH_NOT_ALLOWED" {
		t.Errorf("匯款不能按兌現：%s", code)
	}
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cash", cheque.ID), map[string]string{"cashed_date": "x"}, nil, 400); code != "CASHED_DATE_INVALID" {
		t.Errorf("兌現日不對：%s", code)
	}
	f.call("POST", fmt.Sprintf("/receipts/%d/cash", cheque.ID), map[string]string{"cashed_date": "2026-03-31"}, &cheque, 200)
	if cheque.StatusLabel != "已收" || cheque.CashedDate != "2026-03-31" {
		t.Errorf("兌現了：%+v", cheque)
	}
	if got := f.open(1); got != "2:6300/4000/0/0/2300 | 2300/1" {
		t.Errorf("兌現才算已收：%s", got)
	}

	f.as(staff.Boss)
	f.call("POST", "/receipts", receipt(1, 0, AllocationBody{DeliveryNoteID: second, ShortAmount: 2300, ShortReason: "BAD_DEBT"}), &paid, 200)
	if got := f.open(1); got != "| 0/0" {
		t.Errorf("老闆用呆帳結清：%s", got)
	}
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cancel", paid.ID), map[string]string{"reason": " "}, nil, 400); code != "REASON_REQUIRED" {
		t.Errorf("作廢要原因：%s", code)
	}
	f.call("POST", fmt.Sprintf("/receipts/%d/cancel", paid.ID), map[string]string{"reason": "打錯"}, &paid, 200)
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cancel", paid.ID), map[string]string{"reason": "打錯"}, nil, 409); code != "CANCEL_NOT_ALLOWED" {
		t.Errorf("不能作廢兩次：%s", code)
	}
	f.call("POST", fmt.Sprintf("/receipts/%d/cancel", cheque.ID), map[string]string{"reason": "退票"}, &cheque, 200)
	if got := f.open(1); cheque.StatusLabel != "作廢" || got != "2:6300/1000/0/0/5300 | 5300/1" {
		t.Errorf("退票作廢，回到未收：%s %+v", got, cheque)
	}
	f.call("GET", "/receipts/999", nil, nil, 404)
	f.call("GET", fmt.Sprintf("/receipts/%d", cheque.ID), nil, &cheque, 200)

	if _, err := f.notes.Cancel(ctx, delivery.CancelParams{ID: first, ByID: f.people[staff.Sales], Reason: "退"}); err == nil {
		t.Error("收過款的銷貨單不能作廢")
	}
	var list ReceiptList
	f.call("GET", "/receipts", nil, &list, 200)
	if list.Count != 3 || list.Counts["RECEIVED"] != 1 || list.Counts["CANCELLED"] != 2 || list.Results[0].Number != cheque.Number {
		t.Errorf("收款列表：%+v", list)
	}
	f.call("GET", "/receipts?status=RECEIVED&customer_id=1&search="+notes[0].Number, nil, &list, 200)
	if list.Count != 1 || list.Results[0].NotesText != notes[0].Number+"、"+notes[1].Number || list.Results[0].ShortAmount != 30 {
		t.Errorf("用銷貨單號找收款：%+v", list.Results)
	}
	f.call("GET", "/receipts?status=PENDING&customer_id=2", nil, &list, 200)
	if list.Count != 0 {
		t.Errorf("沒有未兌現的：%+v", list.Results)
	}
}

func TestCustomersAndStatement(t *testing.T) {
	f := setup(t)
	today := document.Today()
	old := f.shipped(1, today.AddDate(0, -4, 0).Format(document.DateFormat), 10)
	f.shipped(1, today.Format(document.DateFormat), 20)
	f.shipped(2, today.Format(document.DateFormat), 30)
	f.shipped(3, today.AddDate(0, -5, 0).Format(document.DateFormat), 5)
	f.call("POST", "/receipts", receipt(1, 50, AllocationBody{DeliveryNoteID: old[0].ID, Amount: 50}), nil, 200)

	var list ReceivableList
	f.call("GET", "/receivables", nil, &list, 200)
	names := ""
	for _, row := range list.Results {
		names += fmt.Sprintf("%d:%d/%d/%d ", row.CustomerID, row.Notes, row.Unpaid, row.Overdue)
	}
	if names != "1:2/3100/1000 3:1/525/525 2:1/3150/0 " || list.Sums.Unpaid != 6775 || list.Sums.Overdue != 1525 || list.Sums.Received != 50 {
		t.Errorf("過期多的排前面：%s %+v", names, list.Sums)
	}
	if list.Results[0].OverdueDays < 30 || list.Results[2].OverdueDays != 0 {
		t.Errorf("過期天數：%+v", list.Results)
	}
	f.call("GET", "/receivables?only=OVERDUE&page_size=1&page=9", nil, &list, 200)
	if list.Count != 2 || list.TotalPages != 2 || list.Page != 2 || list.Results[0].CustomerID != 3 {
		t.Errorf("只看過期的、分頁：%+v", list.Result)
	}
	f.call("GET", "/receivables?search=範例", nil, &list, 200)
	if list.Count != 1 || list.Sums.Unpaid != 3100 {
		t.Errorf("搜尋客戶：%+v", list.Result)
	}
	f.call("GET", "/receivables/999", nil, nil, 404)

	month := today.AddDate(0, -4, 0)
	path := fmt.Sprintf("/receivables/1/statement?month=%s", settlementAfter(month, 25).Format(monthFormat))
	if code := f.call("GET", path, nil, nil, 409); code != "COMPANY_REQUIRED" {
		t.Errorf("沒填公司資料不能印：%s", code)
	}
	if err := f.company.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	var statement StatementOut
	f.call("GET", path, nil, &statement, 200)
	if len(statement.Items) != 1 || statement.Items[0].Number != old[0].Number || statement.Sums.Total != 1050 || statement.Sums.Unpaid != 1000 || statement.Company.Name == "" {
		t.Errorf("對帳單只列這一期出貨的：%+v", statement)
	}
	end := day(statement.To)
	if end.Day() != 25 || day(statement.From).Day() != 26 || statement.DueDate != end.AddDate(0, 0, 30).Format(document.DateFormat) {
		t.Errorf("結帳日 25 號：%s 到 %s，期限 %s", statement.From, statement.To, statement.DueDate)
	}
	if code := f.call("GET", "/receivables/1/statement?month=2026", nil, nil, 400); code != "MONTH_INVALID" {
		t.Errorf("月份不對：%s", code)
	}

	var batch StatementList
	f.call("GET", "/statements?month="+statement.Month, nil, &batch, 200)
	mine := 0
	for _, one := range batch.Results {
		if len(one.Items) == 0 {
			t.Errorf("這一期沒出貨的客戶不用列：%+v", one)
		}
		if one.CustomerID == 1 {
			mine++
			if one.Sums != statement.Sums || one.From != statement.From || one.To != statement.To || one.Items[0].Number != old[0].Number {
				t.Errorf("整批印的要跟單印的一樣：%+v", one)
			}
		}
	}
	if mine != 1 {
		t.Errorf("客戶 1 這一期有出貨，要列一份：%d", mine)
	}
	f.call("GET", "/statements?month="+today.AddDate(1, 0, 0).Format(monthFormat), nil, &batch, 200)
	if len(batch.Results) != 0 {
		t.Errorf("明年還沒出貨：%+v", batch.Results)
	}
	if code := f.call("GET", "/statements?month=2026", nil, nil, 400); code != "MONTH_INVALID" {
		t.Errorf("月份不對：%s", code)
	}
}

func settlementAfter(ship time.Time, settleDay int) time.Time {
	out := settlementOf(ship.Year(), ship.Month(), settleDay)
	if out.Before(ship) {
		out = settlementOf(ship.Year(), ship.Month()+1, settleDay)
	}
	return out
}

func TestTwoReceiptsAtOnce(t *testing.T) {
	f := setup(t)
	note := f.shipped(1, "2026-01-10", 10)[0]
	var group sync.WaitGroup
	failed := make([]error, 6)
	for i := range failed {
		group.Go(func() {
			_, failed[i] = f.svc.Create(ctx, CreateParams{ByID: f.people[staff.Accountant], ReceiptBody: receipt(1, 600, AllocationBody{DeliveryNoteID: note.ID, Amount: 600})})
		})
	}
	group.Wait()
	if ok := len(slices.DeleteFunc(slices.Clone(failed), func(err error) bool { return err != nil })); ok != 1 {
		t.Errorf("1050 的單同時收 600，只有一筆算：%v", failed)
	}
}

func codeOf(err error) string {
	var failure *errs.Error
	if errors.As(err, &failure) {
		return failure.Code
	}
	return ""
}

func monthBody(month time.Time, reason string) map[string]string {
	body := map[string]string{"month": month.Format(monthFormat)}
	if reason != "" {
		body["reason"] = reason
	}
	return body
}

func (f *fixture) books() map[string]ClosingMonth {
	f.t.Helper()
	var out ClosingsOut
	f.call("GET", "/closings", nil, &out, 200)
	found := map[string]ClosingMonth{}
	for _, row := range out.Months {
		found[row.Month] = row
	}
	return found
}

func TestCloseMonths(t *testing.T) {
	f := setup(t)
	current := document.MonthOf(document.Today())
	monthA, monthB := current.AddDate(0, -4, 0), current.AddDate(0, -3, 0)
	dayA, dayB := monthA.AddDate(0, 0, 9).Format(document.DateFormat), monthB.AddDate(0, 0, 9).Format(document.DateFormat)
	keyA, keyB := monthA.Format(monthFormat), monthB.Format(monthFormat)

	if got := f.books(); len(got) != 1 || got[current.Format(monthFormat)].CanClose {
		t.Fatalf("還沒有單據，只列這個月、不能關：%+v", got)
	}
	inA := f.shipped(1, dayA, 10, 5)
	inB := f.shipped(1, dayB, 20)
	paid := receipt(1, 1050, AllocationBody{DeliveryNoteID: inA[0].ID, Amount: 1050})
	paid.ReceiveDate = dayB
	var transfer ReceiptOut
	f.call("POST", "/receipts", paid, &transfer, 200)

	got := f.books()
	if a, b := got[keyA], got[keyB]; len(got) != 5 || a.Notes != 2 || a.Shipped != 1575 || a.Received != 0 || a.Unpaid != 525 || !a.CanClose || a.Closed ||
		b.Shipped != 2100 || b.Received != 1050 || b.Unpaid != 2100 || b.CanClose {
		t.Fatalf("每個月的出貨、已收、未收，只有最舊的能關：%+v", got)
	}

	f.as(staff.Sales)
	f.call("POST", "/closings", monthBody(monthA, ""), nil, 403)
	f.as(staff.Accountant)
	for _, c := range []struct {
		month string
		want  int
		code  string
	}{
		{keyB, 409, "CLOSE_OUT_OF_ORDER"},
		{current.Format(monthFormat), 400, "MONTH_NOT_OVER"},
		{"2026", 400, "MONTH_INVALID"},
	} {
		if code := f.call("POST", "/closings", map[string]string{"month": c.month}, nil, c.want); code != c.code {
			t.Errorf("關 %s 要回 %s：%s", c.month, c.code, code)
		}
	}
	f.call("POST", "/closings", monthBody(monthA, ""), nil, 200)
	got = f.books()
	if a := got[keyA]; !a.Closed || a.ClosedBy != "人ACCOUNTANT" || a.ClosedAt == nil || !a.CanReopen || a.CanClose || !got[keyB].CanClose {
		t.Fatalf("關了第一個月，下一個月才能關：%+v", got)
	}
	if code := f.call("POST", "/closings", monthBody(monthA, ""), nil, 409); code != "ALREADY_CLOSED" {
		t.Errorf("關過的不能再關：%s", code)
	}

	late := receipt(1, 100, AllocationBody{DeliveryNoteID: inB[0].ID, Amount: 100})
	late.ReceiveDate = dayA
	if code := f.call("POST", "/receipts", late, nil, 409); code != "MONTH_CLOSED" {
		t.Errorf("收款日在關帳的月份不能登記：%s", code)
	}
	sales := f.people[staff.Sales]
	if _, err := f.notes.Cancel(ctx, delivery.CancelParams{ID: inA[1].ID, ByID: sales, Reason: "打錯"}); codeOf(err) != "MONTH_CLOSED" {
		t.Errorf("關帳月份的銷貨單不能作廢：%v", err)
	}
	moved := delivery.NoteBody{ShipDate: dayA, Items: []delivery.NoteItemBody{{SalesOrderItemID: inB[0].Items[0].SalesOrderItemID, QuantityHundredths: 2000}}}
	if _, err := f.notes.Update(ctx, delivery.UpdateParams{ID: inB[0].ID, ByID: sales, NoteBody: moved}); codeOf(err) != "MONTH_CLOSED" {
		t.Errorf("出貨日不能改到關帳的月份：%v", err)
	}
	moved.ShipDate = dayB
	if _, err := f.notes.Update(ctx, delivery.UpdateParams{ID: inA[1].ID, ByID: sales, NoteBody: moved}); codeOf(err) != "MONTH_CLOSED" {
		t.Errorf("關帳月份的銷貨單不能改：%v", err)
	}

	cheque := receipt(1, 100, AllocationBody{DeliveryNoteID: inB[0].ID, Amount: 100})
	cheque.ReceiveDate, cheque.Method, cheque.CheckNumber, cheque.CheckDueDate = dayB, "CHECK", "AB1", dayB
	var check ReceiptOut
	f.call("POST", "/receipts", cheque, &check, 200)
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cash", check.ID), map[string]string{"cashed_date": dayA}, nil, 409); code != "MONTH_CLOSED" {
		t.Errorf("兌現日不能落在關帳的月份：%s", code)
	}
	f.call("POST", "/closings", monthBody(monthB, ""), nil, 200)
	if code := f.call("POST", fmt.Sprintf("/receipts/%d/cancel", transfer.ID), map[string]string{"reason": "打錯"}, nil, 409); code != "MONTH_CLOSED" {
		t.Errorf("關帳月份的收款不能作廢：%s", code)
	}
	f.call("POST", fmt.Sprintf("/receipts/%d/cancel", check.ID), map[string]string{"reason": "退票"}, nil, 200)

	f.call("POST", "/closings/reopen", monthBody(monthB, "補一張"), nil, 403)
	f.as(staff.Boss)
	if code := f.call("POST", "/closings/reopen", monthBody(monthA, "補一張"), nil, 409); code != "REOPEN_OUT_OF_ORDER" {
		t.Errorf("只能重開最後關的：%s", code)
	}
	if code := f.call("POST", "/closings/reopen", monthBody(monthB, " "), nil, 400); code != "REASON_REQUIRED" {
		t.Errorf("重開要填原因：%s", code)
	}
	var out ClosingsOut
	f.call("POST", "/closings/reopen", monthBody(monthB, "補一張"), &out, 200)
	got = f.books()
	if got[keyB].Closed || !got[keyB].CanClose || !got[keyA].Closed || !got[keyA].CanReopen {
		t.Errorf("重開最後一個月，前一個月還是關的：%+v", got)
	}
	if len(out.Events) != 3 || out.Events[0].ActionLabel != "重開" || out.Events[0].Reason != "補一張" || out.Events[0].StaffName != "人BOSS" || out.Events[2].ActionLabel != "關帳" {
		t.Errorf("關帳和重開都留紀錄：%+v", out.Events)
	}
	f.call("POST", fmt.Sprintf("/receipts/%d/cancel", transfer.ID), map[string]string{"reason": "打錯"}, nil, 200)
	f.call("POST", "/closings/reopen", monthBody(monthA, "全部重來"), nil, 200)
	if got = f.books(); got[keyA].Closed || !got[keyA].CanClose {
		t.Errorf("都重開了，回到最舊的那個月能關：%+v", got)
	}
	if _, err := f.notes.Cancel(ctx, delivery.CancelParams{ID: inA[1].ID, ByID: sales, Reason: "打錯"}); err != nil {
		t.Errorf("重開以後可以作廢：%v", err)
	}
}

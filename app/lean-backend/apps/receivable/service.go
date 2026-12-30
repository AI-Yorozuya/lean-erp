package receivable

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/apps/staff"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entcustomer "lean-backend/db/gen/customer"
	"lean-backend/db/gen/deliverynote"
	"lean-backend/db/gen/predicate"
	entreceipt "lean-backend/db/gen/receipt"
	"lean-backend/db/gen/receiptallocation"
	"lean-backend/db/store"
)

const (
	numberPrefix = "RC"
	endOfMonth   = 31
	pendingOnly  = "PENDING"
	overdueOnly  = "OVERDUE"
)

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

func settlementOf(year int, month time.Month, day int) time.Time {
	last := time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC)
	return time.Date(year, month, min(day, last.Day()), 0, 0, 0, 0, time.UTC)
}

func dueOf(r noteRow) time.Time {
	from := r.ShipDate
	if r.PaymentFrom != fromShip {
		from = settlementOf(r.ShipDate.Year(), r.ShipDate.Month(), r.SettlementDay)
		if from.Before(r.ShipDate) {
			from = settlementOf(r.ShipDate.Year(), r.ShipDate.Month()+1, r.SettlementDay)
		}
	}
	return from.AddDate(0, 0, r.PaymentDays)
}

func notesOut(rows []noteRow) []OpenNoteOut {
	today := document.Today()
	out := make([]OpenNoteOut, len(rows))
	for i, row := range rows {
		out[i] = toOpenNoteOut(row, dueOf(row), today)
	}
	return out
}

func (s *Sums) add(n OpenNoteOut) {
	s.Total += n.Total
	s.Received += n.Received
	s.Pending += n.Pending
	s.Short += n.Short
	s.Unpaid += n.Unpaid
	if n.OverdueDays > 0 {
		s.Overdue += n.Unpaid
	}
}

func byCustomer(rows []noteRow) []ReceivableRow {
	out := []ReceivableRow{}
	at := map[int]int{}
	for i, note := range notesOut(rows) {
		row := rows[i]
		index, seen := at[row.CustomerID]
		if !seen {
			index = len(out)
			at[row.CustomerID] = index
			out = append(out, ReceivableRow{CustomerID: row.CustomerID, CustomerName: row.CustomerName})
		}
		out[index].Notes++
		out[index].OverdueDays = max(out[index].OverdueDays, note.OverdueDays)
		out[index].add(note)
	}
	slices.SortStableFunc(out, func(a, b ReceivableRow) int {
		if a.Overdue != b.Overdue {
			return b.Overdue - a.Overdue
		}
		return b.Unpaid - a.Unpaid
	})
	return out
}

type CustomersParams struct {
	page.Params
	Only string
}

func (s *Service) Customers(ctx context.Context, p CustomersParams) (*ReceivableList, error) {
	rows, err := selectNotes(ctx, s.DB.Q(), noteFilter{OpenOnly: true})
	if err != nil {
		return nil, err
	}
	search := strings.ToLower(strings.TrimSpace(p.Search))
	found := []ReceivableRow{}
	list := &ReceivableList{}
	for _, row := range byCustomer(rows) {
		if search != "" && !strings.Contains(strings.ToLower(row.CustomerName), search) {
			continue
		}
		if p.Only == overdueOnly && row.Overdue == 0 {
			continue
		}
		found = append(found, row)
		list.Sums.Total += row.Total
		list.Sums.Received += row.Received
		list.Sums.Pending += row.Pending
		list.Sums.Short += row.Short
		list.Sums.Unpaid += row.Unpaid
		list.Sums.Overdue += row.Overdue
	}
	size := p.PageSize
	if size <= 0 {
		size = page.SizeDefault
	}
	size = min(size, page.SizeMax)
	pages := max((len(found)+size-1)/size, 1)
	pageNo := min(max(p.Page, 1), pages)
	list.Result = &page.Result[ReceivableRow]{
		Count: len(found), Page: pageNo, PageSize: size, TotalPages: pages,
		Results: found[min((pageNo-1)*size, len(found)):min(pageNo*size, len(found))],
	}
	return list, nil
}

func (s *Service) customer(ctx context.Context, id int) (*gen.Customer, error) {
	found, err := s.Ent.Customer.Get(ctx, id)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這個客戶")
	}
	return found, err
}

func (s *Service) Customer(ctx context.Context, customerID int) (*ReceivableOut, error) {
	buyer, err := s.customer(ctx, customerID)
	if err != nil {
		return nil, err
	}
	rows, err := selectNotes(ctx, s.DB.Q(), noteFilter{CustomerID: customerID, OpenOnly: true})
	if err != nil {
		return nil, err
	}
	out := &ReceivableOut{
		ReceivableRow: ReceivableRow{CustomerID: buyer.ID, CustomerName: buyer.Name},
		TaxID:         buyer.TaxID, PaymentTerms: buyer.PaymentTerms, Items: notesOut(rows),
	}
	if grouped := byCustomer(rows); len(grouped) == 1 {
		out.ReceivableRow = grouped[0]
	}
	return out, nil
}

type StatementParams struct {
	CustomerID int
	Month      string
}

func parseMonth(raw string) (time.Time, error) {
	month, err := time.Parse(monthFormat, raw)
	if err != nil {
		return time.Time{}, errs.BadRequest("月份不對", "MONTH_INVALID")
	}
	return month, nil
}

func periodOf(month time.Time, settlementDay int) (from, to time.Time) {
	to = settlementOf(month.Year(), month.Month(), settlementDay)
	from = settlementOf(month.Year(), month.Month()-1, settlementDay).AddDate(0, 0, 1)
	return from, to
}

type statementParts struct {
	Buyer   *gen.Customer
	Month   time.Time
	Rows    []noteRow
	Company company.ProfileOut
}

func statementOf(p statementParts) StatementOut {
	from, to := periodOf(p.Month, p.Buyer.SettlementDay)
	out := StatementOut{
		CustomerID: p.Buyer.ID, CustomerName: p.Buyer.Name, TaxID: p.Buyer.TaxID, Address: p.Buyer.Address, PaymentTerms: p.Buyer.PaymentTerms,
		Month: p.Month.Format(monthFormat), From: from.Format(document.DateFormat), To: to.Format(document.DateFormat), Items: notesOut(p.Rows), Company: p.Company,
	}
	if p.Buyer.PaymentFrom == entcustomer.PaymentFromSETTLEMENT {
		out.DueDate = to.AddDate(0, 0, p.Buyer.PaymentDays).Format(document.DateFormat)
	}
	for _, note := range out.Items {
		out.Sums.add(note)
	}
	return out
}

func (s *Service) Statement(ctx context.Context, p StatementParams) (*StatementOut, error) {
	month, err := parseMonth(p.Month)
	if err != nil {
		return nil, err
	}
	buyer, err := s.customer(ctx, p.CustomerID)
	if err != nil {
		return nil, err
	}
	profile, err := company.ForPrint(ctx, s.Ent)
	if err != nil {
		return nil, err
	}
	from, to := periodOf(month, buyer.SettlementDay)
	rows, err := selectNotes(ctx, s.DB.Q(), noteFilter{CustomerID: p.CustomerID, From: &from, To: &to})
	if err != nil {
		return nil, err
	}
	out := statementOf(statementParts{Buyer: buyer, Month: month, Rows: rows, Company: profile})
	return &out, nil
}

func (s *Service) Statements(ctx context.Context, rawMonth string) (*StatementList, error) {
	month, err := parseMonth(rawMonth)
	if err != nil {
		return nil, err
	}
	profile, err := company.ForPrint(ctx, s.Ent)
	if err != nil {
		return nil, err
	}
	from, to := month.AddDate(0, -1, 0), month.AddDate(0, 1, -1)
	rows, err := selectNotes(ctx, s.DB.Q(), noteFilter{From: &from, To: &to})
	if err != nil {
		return nil, err
	}
	mine := map[int][]noteRow{}
	ids := []int{}
	for _, row := range rows {
		start, end := periodOf(month, row.SettlementDay)
		if row.ShipDate.Before(start) || row.ShipDate.After(end) {
			continue
		}
		if _, seen := mine[row.CustomerID]; !seen {
			ids = append(ids, row.CustomerID)
		}
		mine[row.CustomerID] = append(mine[row.CustomerID], row)
	}
	buyers, err := s.Ent.Customer.Query().Where(entcustomer.IDIn(ids...)).Order(gen.Asc(entcustomer.FieldName), gen.Asc(entcustomer.FieldID)).All(ctx)
	if err != nil {
		return nil, err
	}
	out := &StatementList{Results: make([]StatementOut, len(buyers))}
	for i, buyer := range buyers {
		out.Results[i] = statementOf(statementParts{Buyer: buyer, Month: month, Rows: mine[buyer.ID], Company: profile})
	}
	return out, nil
}

func withDetails(query *gen.ReceiptQuery) *gen.ReceiptQuery {
	return query.WithCustomer().WithStaff().WithAllocations(func(a *gen.ReceiptAllocationQuery) {
		a.WithDeliveryNote().Order(gen.Asc(receiptallocation.FieldID))
	})
}

func notFound(err error) error {
	if gen.IsNotFound(err) {
		return errs.NotFound("找不到這筆收款")
	}
	return err
}

func load(ctx context.Context, client *gen.Client, id int) (*ReceiptOut, error) {
	found, err := withDetails(client.Receipt.Query().Where(entreceipt.ID(id))).Only(ctx)
	if err != nil {
		return nil, notFound(err)
	}
	out := toReceiptOut(found)
	return &out, nil
}

func (s *Service) Get(ctx context.Context, id int) (*ReceiptOut, error) {
	return load(ctx, s.Ent, id)
}

func parseDate(raw, what, code string) (time.Time, error) {
	day, err := time.Parse(document.DateFormat, raw)
	if err != nil {
		return time.Time{}, errs.BadRequest(what+"不對", code)
	}
	return day, nil
}

type CreateParams struct {
	ByID int
	ReceiptBody
}

type checked struct {
	receiveDate time.Time
	checkDue    *time.Time
	checkNumber string
}

func (p CreateParams) check() (*checked, error) {
	day, err := parseDate(p.ReceiveDate, "收款日", "RECEIVE_DATE_INVALID")
	if err != nil {
		return nil, err
	}
	out := &checked{receiveDate: day}
	if Method(p.Method) == Check {
		out.checkNumber = strings.TrimSpace(p.CheckNumber)
		if out.checkNumber == "" {
			return nil, errs.BadRequest("支票要填票號", "CHECK_NUMBER_REQUIRED")
		}
		due, err := parseDate(p.CheckDueDate, "支票到期日", "CHECK_DUE_DATE_INVALID")
		if err != nil {
			return nil, err
		}
		out.checkDue = &due
	}
	sum, seen := 0, map[int]bool{}
	for _, a := range p.Allocations {
		if seen[a.DeliveryNoteID] {
			return nil, errs.BadRequest("同一張銷貨單不能列兩次", "NOTE_REPEATED")
		}
		seen[a.DeliveryNoteID] = true
		if a.Amount+a.ShortAmount == 0 {
			return nil, errs.BadRequest("每一張都要填沖帳或少付的金額", "ALLOCATION_EMPTY")
		}
		if (a.ShortAmount == 0) != (a.ShortReason == "") {
			return nil, errs.BadRequest("少付要選原因；沒有少付就不要選", "SHORT_REASON_REQUIRED")
		}
		sum += a.Amount
	}
	if sum != p.Amount {
		return nil, errs.BadRequest(fmt.Sprintf("收款 %d 要等於沖帳合計 %d", p.Amount, sum), "ALLOCATION_MISMATCH")
	}
	return out, nil
}

func (s *Service) Create(ctx context.Context, p CreateParams) (*ReceiptOut, error) {
	ok, err := p.check()
	if err != nil {
		return nil, err
	}
	var out *ReceiptOut
	err = s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		if err := document.CheckOpen(ctx, tx, ok.receiveDate); err != nil {
			return err
		}
		if err := allowShort(ctx, client, p); err != nil {
			return err
		}
		if err := fits(ctx, tx, p); err != nil {
			return err
		}
		number, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.Receipt, Prefix: numberPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		created, err := client.Receipt.Create().
			SetNumber(number).SetCustomerID(p.CustomerID).SetStaffID(p.ByID).SetReceiveDate(ok.receiveDate).SetMethod(Method(p.Method)).SetAmount(p.Amount).
			SetCheckNumber(ok.checkNumber).SetNillableCheckDueDate(ok.checkDue).SetNote(strings.TrimSpace(p.Note)).
			Save(ctx)
		if err != nil {
			return err
		}
		builders := make([]*gen.ReceiptAllocationCreate, len(p.Allocations))
		for i, a := range p.Allocations {
			builders[i] = client.ReceiptAllocation.Create().SetReceiptID(created.ID).SetDeliveryNoteID(a.DeliveryNoteID).SetAmount(a.Amount).SetShortAmount(a.ShortAmount)
			if a.ShortReason != "" {
				builders[i].SetShortReason(ShortReason(a.ShortReason))
			}
		}
		if err := client.ReceiptAllocation.CreateBulk(builders...).Exec(ctx); err != nil {
			return err
		}
		if out, err = load(ctx, client, created.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.Receipt, DocID: created.ID, Action: document.Created, StaffID: p.ByID, After: auditFields(*out), Total: &out.Amount, Snapshot: out,
		})
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func allowShort(ctx context.Context, client *gen.Client, p CreateParams) error {
	if !slices.ContainsFunc(p.Allocations, func(a AllocationBody) bool { return ShortReason(a.ShortReason) == BadDebt }) {
		return nil
	}
	who, err := client.Staff.Get(ctx, p.ByID)
	if err != nil {
		return err
	}
	if who.Role != staff.Boss && who.Role != staff.Admin {
		return errs.Forbidden("用呆帳結清要老闆來登記", "BAD_DEBT_NEEDS_BOSS")
	}
	return nil
}

func fits(ctx context.Context, tx *sql.Tx, p CreateParams) error {
	ids := make([]int, len(p.Allocations))
	for i, a := range p.Allocations {
		ids[i] = a.DeliveryNoteID
	}
	locked, err := lockNotes(ctx, tx, p.CustomerID, ids)
	if err != nil {
		return err
	}
	if len(locked) != len(ids) {
		return errs.BadRequest("有銷貨單不是這個客戶的，或已經作廢；重新整理再試一次", "NOTES_MISMATCH")
	}
	rows, err := selectNotes(ctx, tx, noteFilter{CustomerID: p.CustomerID, NoteIDs: ids})
	if err != nil {
		return err
	}
	open := map[int]noteRow{}
	for _, row := range rows {
		open[row.ID] = row
	}
	for _, a := range p.Allocations {
		row := open[a.DeliveryNoteID]
		if left := row.Total - row.Received - row.Pending - row.Short; a.Amount+a.ShortAmount > left {
			return errs.Conflict(fmt.Sprintf("銷貨單 %s 只剩 %d 還沒收", row.Number, left), "OVER_ALLOCATED")
		}
	}
	return nil
}

type changeParams struct {
	ID     int
	ByID   int
	Action document.Action
}

func (s *Service) change(ctx context.Context, p changeParams, apply func(tx *sql.Tx, before *gen.Receipt) error) (*ReceiptOut, error) {
	var after *ReceiptOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		locked, err := client.Receipt.Query().Where(entreceipt.ID(p.ID)).ForUpdate().Only(ctx)
		if err != nil {
			return notFound(err)
		}
		before, err := load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if err := apply(tx, locked); err != nil {
			return err
		}
		if after, err = load(ctx, client, p.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.Receipt, DocID: p.ID, Action: p.Action, StaffID: p.ByID,
			Before: auditFields(*before), After: auditFields(*after), Total: &after.Amount, Snapshot: after,
		})
	})
	if err != nil {
		return nil, err
	}
	return after, nil
}

func countedDate(e *gen.Receipt) *time.Time {
	if e.Method != Check {
		return &e.ReceiveDate
	}
	return e.CashedDate
}

type CashParams struct {
	ID         int
	ByID       int
	CashedDate string
}

func (s *Service) Cash(ctx context.Context, p CashParams) (*ReceiptOut, error) {
	day, err := parseDate(p.CashedDate, "兌現日", "CASHED_DATE_INVALID")
	if err != nil {
		return nil, err
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Updated}, func(tx *sql.Tx, before *gen.Receipt) error {
		if before.Status != Received || before.Method != Check || before.CashedDate != nil {
			return errs.Conflict("還沒兌現的支票才能按兌現", "CASH_NOT_ALLOWED")
		}
		if err := document.CheckOpen(ctx, tx, day); err != nil {
			return err
		}
		return store.InTx(tx).Receipt.UpdateOneID(p.ID).SetCashedDate(day).Exec(ctx)
	})
}

type CancelParams struct {
	ID     int
	ByID   int
	Reason string
}

func (s *Service) Cancel(ctx context.Context, p CancelParams) (*ReceiptOut, error) {
	reason := strings.TrimSpace(p.Reason)
	if reason == "" {
		return nil, errs.BadRequest("作廢要填原因", "REASON_REQUIRED")
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Cancelled}, func(tx *sql.Tx, before *gen.Receipt) error {
		if before.Status != Received {
			return errs.Conflict("這筆收款已經作廢了", "CANCEL_NOT_ALLOWED")
		}
		if counted := countedDate(before); counted != nil {
			if err := document.CheckOpen(ctx, tx, *counted); err != nil {
				return err
			}
		}
		return store.InTx(tx).Receipt.UpdateOneID(p.ID).SetStatus(Cancelled).SetCancelReason(reason).Exec(ctx)
	})
}

type ListParams struct {
	page.Params
	Status     string
	CustomerID int
}

func statusIs(status string) predicate.Receipt {
	switch status {
	case pendingOnly:
		return entreceipt.And(entreceipt.StatusEQ(Received), entreceipt.MethodEQ(Check), entreceipt.CashedDateIsNil())
	case string(Received):
		return entreceipt.And(entreceipt.StatusEQ(Received), entreceipt.Or(entreceipt.MethodNEQ(Check), entreceipt.CashedDateNotNil()))
	}
	return entreceipt.StatusEQ(Cancelled)
}

func (s *Service) List(ctx context.Context, p ListParams) (*ReceiptList, error) {
	found := []predicate.Receipt{}
	if search := strings.TrimSpace(p.Search); search != "" {
		found = append(found, entreceipt.Or(
			entreceipt.NumberContainsFold(search), entreceipt.CheckNumberContainsFold(search),
			entreceipt.HasCustomerWith(entcustomer.NameContainsFold(search)),
			entreceipt.HasAllocationsWith(receiptallocation.HasDeliveryNoteWith(deliverynote.NumberContainsFold(search))),
		))
	}
	if p.CustomerID != 0 {
		found = append(found, entreceipt.CustomerIDEQ(p.CustomerID))
	}
	counts := map[string]int{}
	for _, status := range []string{string(Received), pendingOnly, string(Cancelled)} {
		var err error
		if counts[status], err = s.Ent.Receipt.Query().Where(found...).Where(statusIs(status)).Count(ctx); err != nil {
			return nil, err
		}
	}
	query := withDetails(s.Ent.Receipt.Query()).Order(gen.Desc(entreceipt.FieldReceiveDate), gen.Desc(entreceipt.FieldID)).Where(found...)
	if p.Status != "ALL" {
		query = query.Where(statusIs(p.Status))
	}
	result, err := page.Paginate(ctx, query, p.Params, func(e *gen.Receipt) ReceiptRow { return toReceiptRow(toReceiptOut(e)) })
	if err != nil {
		return nil, err
	}
	return &ReceiptList{Result: result, Counts: counts}, nil
}

func firstDocMonth(notes []noteRow, paid []monthAmount) *time.Time {
	var first *time.Time
	for _, note := range notes {
		if month := document.MonthOf(note.ShipDate); first == nil || month.Before(*first) {
			first = &month
		}
	}
	for _, row := range paid {
		if month := document.MonthOf(row.Month); first == nil || month.Before(*first) {
			first = &month
		}
	}
	return first
}

type books struct {
	closed *time.Time
	first  *time.Time
	next   *time.Time
	out    *ClosingsOut
}

func readBooks(ctx context.Context, q dbx.Querier) (*books, error) {
	closed, err := document.ClosedThrough(ctx, q)
	if err != nil {
		return nil, err
	}
	notes, err := selectNotes(ctx, q, noteFilter{})
	if err != nil {
		return nil, err
	}
	paid, err := receivedByMonth(ctx, q)
	if err != nil {
		return nil, err
	}
	events, err := selectClosings(ctx, q)
	if err != nil {
		return nil, err
	}
	b := &books{closed: closed, first: firstDocMonth(notes, paid), out: &ClosingsOut{Months: []ClosingMonth{}, Events: make([]ClosingEvent, len(events))}}
	b.next = b.first
	if closed != nil {
		after := closed.AddDate(0, 1, 0)
		b.next = &after
	}
	current := document.MonthOf(document.Today())
	start := current
	for _, month := range []*time.Time{b.first, closed} {
		if month != nil && month.Before(start) {
			start = *month
		}
	}
	at := map[string]*ClosingMonth{}
	for month := current; !month.Before(start); month = month.AddDate(0, -1, 0) {
		b.out.Months = append(b.out.Months, ClosingMonth{
			Month:     month.Format(monthFormat),
			Closed:    closed != nil && !month.After(*closed),
			CanClose:  b.next != nil && month.Equal(*b.next) && month.Before(current),
			CanReopen: closed != nil && month.Equal(*closed),
		})
	}
	for i := range b.out.Months {
		at[b.out.Months[i].Month] = &b.out.Months[i]
	}
	for _, note := range notesOut(notes) {
		if row := at[note.ShipDate[:len(monthFormat)]]; row != nil {
			row.Notes++
			row.Shipped += note.Total
			row.Unpaid += note.Unpaid
		}
	}
	for _, row := range paid {
		if found := at[row.Month.Format(monthFormat)]; found != nil {
			found.Received += row.Amount
		}
	}
	for i := len(events) - 1; i >= 0; i-- {
		event := events[i]
		b.out.Events[i] = toClosingEvent(event)
		if row := at[event.Month.Format(monthFormat)]; row != nil && row.Closed && event.Action == closeAction {
			row.ClosedBy, row.ClosedAt = event.StaffName, &event.Time
		}
	}
	return b, nil
}

func (s *Service) Closings(ctx context.Context) (*ClosingsOut, error) {
	b, err := readBooks(ctx, s.DB.Q())
	if err != nil {
		return nil, err
	}
	return b.out, nil
}

func monthText(month time.Time) string {
	return fmt.Sprintf("%d 年 %d 月", month.Year(), int(month.Month()))
}

type CloseParams struct {
	ByID  int
	Month string
}

func (s *Service) Close(ctx context.Context, p CloseParams) (*ClosingsOut, error) {
	month, err := parseMonth(p.Month)
	if err != nil {
		return nil, err
	}
	var out *ClosingsOut
	err = s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		if err := document.LockBooks(ctx, tx); err != nil {
			return err
		}
		b, err := readBooks(ctx, tx)
		if err != nil {
			return err
		}
		switch {
		case b.closed != nil && !month.After(*b.closed):
			return errs.Conflict(monthText(month)+"已經關帳了", "ALREADY_CLOSED")
		case !month.Before(document.MonthOf(document.Today())):
			return errs.BadRequest(monthText(month)+"還沒過完，過完才能關", "MONTH_NOT_OVER")
		case b.next == nil:
			return errs.BadRequest("還沒有銷貨單和收款，沒有月份可以關", "NOTHING_TO_CLOSE")
		case !month.Equal(*b.next):
			return errs.Conflict("要照順序關，先關 "+monthText(*b.next), "CLOSE_OUT_OF_ORDER")
		}
		if err := store.InTx(tx).BookClosing.Create().SetMonth(month).SetAction(closeAction).SetClosedThrough(month).SetStaffID(p.ByID).Exec(ctx); err != nil {
			return err
		}
		if b, err = readBooks(ctx, tx); err != nil {
			return err
		}
		out = b.out
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

type ReopenParams struct {
	ByID   int
	Month  string
	Reason string
}

func (s *Service) Reopen(ctx context.Context, p ReopenParams) (*ClosingsOut, error) {
	month, err := parseMonth(p.Month)
	if err != nil {
		return nil, err
	}
	reason := strings.TrimSpace(p.Reason)
	if reason == "" {
		return nil, errs.BadRequest("重開要填原因", "REASON_REQUIRED")
	}
	var out *ClosingsOut
	err = s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		if err := document.LockBooks(ctx, tx); err != nil {
			return err
		}
		b, err := readBooks(ctx, tx)
		if err != nil {
			return err
		}
		if b.closed == nil || !month.Equal(*b.closed) {
			return errs.Conflict("只能重開最後關的那個月", "REOPEN_OUT_OF_ORDER")
		}
		create := store.InTx(tx).BookClosing.Create().SetMonth(month).SetAction(reopenAction).SetStaffID(p.ByID).SetReason(reason)
		if b.first != nil && b.first.Before(month) {
			create.SetClosedThrough(month.AddDate(0, -1, 0))
		}
		if err := create.Exec(ctx); err != nil {
			return err
		}
		if b, err = readBooks(ctx, tx); err != nil {
			return err
		}
		out = b.out
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

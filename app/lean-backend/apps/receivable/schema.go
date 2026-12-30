package receivable

import (
	"strings"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entreceipt "lean-backend/db/gen/receipt"
	"lean-backend/db/gen/receiptallocation"
)

type (
	Status      = entreceipt.Status
	Method      = entreceipt.Method
	ShortReason = receiptallocation.ShortReason
)

const (
	Received  = entreceipt.StatusRECEIVED
	Cancelled = entreceipt.StatusCANCELLED

	Transfer = entreceipt.MethodTRANSFER
	Cash     = entreceipt.MethodCASH
	Check    = entreceipt.MethodCHECK

	Fee      = receiptallocation.ShortReasonFEE
	Rounding = receiptallocation.ShortReasonROUNDING
	BadDebt  = receiptallocation.ShortReasonBAD_DEBT

	fromShip    = "SHIP"
	monthFormat = "2006-01"
)

func statusLabel(e *gen.Receipt) string {
	switch {
	case e.Status == Cancelled:
		return "作廢"
	case e.Method == Check && e.CashedDate == nil:
		return "未兌現"
	}
	return "已收"
}

func methodLabel(method Method) string {
	switch method {
	case Transfer:
		return "匯款"
	case Cash:
		return "現金"
	case Check:
		return "支票"
	}
	return string(method)
}

func shortLabel(reason *ShortReason) string {
	if reason == nil {
		return ""
	}
	switch *reason {
	case Fee:
		return "匯費"
	case Rounding:
		return "尾差"
	case BadDebt:
		return "呆帳"
	}
	return string(*reason)
}

type noteRow struct {
	ID            int       `db:"id"`
	Number        string    `db:"number"`
	ShipDate      time.Time `db:"ship_date"`
	Total         int       `db:"total"`
	CustomerID    int       `db:"customer_id"`
	CustomerName  string    `db:"customer_name"`
	OrderNumber   string    `db:"order_number"`
	CustomerPO    string    `db:"customer_po"`
	SettlementDay int       `db:"settlement_day"`
	PaymentFrom   string    `db:"payment_from"`
	PaymentDays   int       `db:"payment_days"`
	Received      int       `db:"received"`
	Pending       int       `db:"pending"`
	Short         int       `db:"short"`
}

type OpenNoteOut struct {
	ID          int    `json:"id"`
	Number      string `json:"number"`
	OrderNumber string `json:"order_number"`
	CustomerPO  string `json:"customer_po"`
	ShipDate    string `json:"ship_date"`
	DueDate     string `json:"due_date" doc:"付款期限"`
	OverdueDays int    `json:"overdue_days" doc:"過期幾天；沒過期或已結清是 0"`
	Total       int    `json:"total" doc:"應收，單位是元"`
	Received    int    `json:"received" doc:"已收；還沒兌現的支票不算"`
	Pending     int    `json:"pending" doc:"收了支票還沒兌現的金額"`
	Short       int    `json:"short" doc:"少付結清的金額"`
	Unpaid      int    `json:"unpaid" doc:"未收 = 應收 − 已收 − 少付結清"`
	Open        int    `json:"open" doc:"還能沖的金額 = 未收 − 還沒兌現的支票"`
}

func toOpenNoteOut(r noteRow, due time.Time, today time.Time) OpenNoteOut {
	out := OpenNoteOut{
		ID: r.ID, Number: r.Number, OrderNumber: r.OrderNumber, CustomerPO: r.CustomerPO,
		ShipDate: r.ShipDate.Format(document.DateFormat), DueDate: due.Format(document.DateFormat),
		Total: r.Total, Received: r.Received, Pending: r.Pending, Short: r.Short,
		Unpaid: r.Total - r.Received - r.Short, Open: r.Total - r.Received - r.Short - r.Pending,
	}
	if out.Unpaid > 0 && today.After(due) {
		out.OverdueDays = int(today.Sub(due).Hours() / 24)
	}
	return out
}

type Sums struct {
	Total    int `json:"total" doc:"應收"`
	Received int `json:"received" doc:"已收"`
	Pending  int `json:"pending" doc:"還沒兌現的支票"`
	Short    int `json:"short" doc:"少付結清"`
	Unpaid   int `json:"unpaid" doc:"未收"`
	Overdue  int `json:"overdue" doc:"未收裡已經過期的"`
}

type ReceivableRow struct {
	CustomerID   int    `json:"customer_id"`
	CustomerName string `json:"customer_name"`
	Notes        int    `json:"notes" doc:"還沒結清的銷貨單有幾張"`
	OverdueDays  int    `json:"overdue_days" doc:"過期最久的那一張過期幾天"`
	Sums
}

type ReceivableList struct {
	*page.Result[ReceivableRow]
	Sums Sums `json:"sums" doc:"符合搜尋的全部客戶加總"`
}

type ReceivableOut struct {
	ReceivableRow
	TaxID        string        `json:"tax_id"`
	PaymentTerms string        `json:"payment_terms"`
	Items        []OpenNoteOut `json:"items" doc:"還沒結清的銷貨單，舊的在前"`
}

type StatementOut struct {
	CustomerID   int                `json:"customer_id"`
	CustomerName string             `json:"customer_name"`
	TaxID        string             `json:"tax_id"`
	Address      string             `json:"address"`
	Month        string             `json:"month" doc:"YYYY-MM"`
	From         string             `json:"from" doc:"這一期第一天"`
	To           string             `json:"to" doc:"這一期最後一天，就是結帳日"`
	DueDate      string             `json:"due_date" doc:"這一期的付款期限；從出貨日起算的客戶是空的"`
	PaymentTerms string             `json:"payment_terms"`
	Items        []OpenNoteOut      `json:"items" doc:"這一期出貨的銷貨單，結清的也列"`
	Sums         Sums               `json:"sums"`
	Company      company.ProfileOut `json:"company" doc:"現在的公司資料"`
}

type AllocationOut struct {
	DeliveryNoteID     int    `json:"delivery_note_id"`
	DeliveryNoteNumber string `json:"delivery_note_number"`
	ShipDate           string `json:"ship_date"`
	Amount             int    `json:"amount"`
	ShortAmount        int    `json:"short_amount"`
	ShortReason        string `json:"short_reason" doc:"FEE、ROUNDING、BAD_DEBT；沒有少付是空的"`
	ShortReasonLabel   string `json:"short_reason_label"`
}

type ReceiptOut struct {
	ID           int             `json:"id"`
	Number       string          `json:"number"`
	CustomerID   int             `json:"customer_id"`
	CustomerName string          `json:"customer_name"`
	StaffName    string          `json:"staff_name" doc:"登記的人"`
	ReceiveDate  string          `json:"receive_date"`
	Method       Method          `json:"method"`
	MethodLabel  string          `json:"method_label"`
	Amount       int             `json:"amount" doc:"收到的金額，單位是元"`
	ShortAmount  int             `json:"short_amount" doc:"少付結清的合計"`
	CheckNumber  string          `json:"check_number"`
	CheckDueDate string          `json:"check_due_date"`
	CashedDate   string          `json:"cashed_date"`
	Note         string          `json:"note"`
	Status       Status          `json:"status"`
	StatusLabel  string          `json:"status_label" doc:"已收、未兌現、作廢"`
	CancelReason string          `json:"cancel_reason"`
	Allocations  []AllocationOut `json:"allocations"`
}

func toReceiptOut(e *gen.Receipt) ReceiptOut {
	out := ReceiptOut{
		ID: e.ID, Number: e.Number, CustomerID: e.CustomerID, CustomerName: e.Edges.Customer.Name, StaffName: e.Edges.Staff.DisplayName,
		ReceiveDate: e.ReceiveDate.Format(document.DateFormat), Method: e.Method, MethodLabel: methodLabel(e.Method), Amount: e.Amount,
		CheckNumber: e.CheckNumber, CheckDueDate: document.DateText(e.CheckDueDate), CashedDate: document.DateText(e.CashedDate),
		Note: e.Note, Status: e.Status, StatusLabel: statusLabel(e), CancelReason: e.CancelReason,
		Allocations: make([]AllocationOut, len(e.Edges.Allocations)),
	}
	for i, a := range e.Edges.Allocations {
		note := a.Edges.DeliveryNote
		row := AllocationOut{
			DeliveryNoteID: note.ID, DeliveryNoteNumber: note.Number, ShipDate: note.ShipDate.Format(document.DateFormat),
			Amount: a.Amount, ShortAmount: a.ShortAmount, ShortReasonLabel: shortLabel(a.ShortReason),
		}
		if a.ShortReason != nil {
			row.ShortReason = string(*a.ShortReason)
		}
		out.Allocations[i] = row
		out.ShortAmount += a.ShortAmount
	}
	return out
}

func auditFields(r ReceiptOut) []document.Field {
	return []document.Field{
		{Name: "單號", Value: r.Number}, {Name: "狀態", Value: r.StatusLabel}, {Name: "作廢原因", Value: r.CancelReason}, {Name: "客戶", Value: r.CustomerName},
		{Name: "收款日", Value: r.ReceiveDate}, {Name: "收款方式", Value: r.MethodLabel}, {Name: "票號", Value: r.CheckNumber},
		{Name: "支票到期日", Value: r.CheckDueDate}, {Name: "兌現日", Value: r.CashedDate}, {Name: "備註", Value: r.Note},
	}
}

type ReceiptRow struct {
	ID           int    `json:"id"`
	Number       string `json:"number"`
	CustomerName string `json:"customer_name"`
	StaffName    string `json:"staff_name"`
	ReceiveDate  string `json:"receive_date"`
	Method       Method `json:"method"`
	MethodLabel  string `json:"method_label"`
	Amount       int    `json:"amount"`
	ShortAmount  int    `json:"short_amount"`
	CheckNumber  string `json:"check_number"`
	CheckDueDate string `json:"check_due_date"`
	NotesText    string `json:"notes_text" doc:"沖了哪幾張銷貨單"`
	Status       Status `json:"status"`
	StatusLabel  string `json:"status_label"`
}

type AllocationBody struct {
	DeliveryNoteID int    `json:"delivery_note_id" minimum:"1"`
	Amount         int    `json:"amount" minimum:"0" maximum:"1000000000" doc:"這次沖多少，單位是元"`
	ShortAmount    int    `json:"short_amount,omitempty" minimum:"0" maximum:"1000000000" doc:"少付要結清的金額"`
	ShortReason    string `json:"short_reason,omitempty" enum:",FEE,ROUNDING,BAD_DEBT" doc:"少付的原因；呆帳要老闆"`
}

type ReceiptBody struct {
	CustomerID   int              `json:"customer_id" minimum:"1"`
	ReceiveDate  string           `json:"receive_date" doc:"YYYY-MM-DD"`
	Method       string           `json:"method" enum:"TRANSFER,CASH,CHECK"`
	Amount       int              `json:"amount" minimum:"0" maximum:"1000000000" doc:"收到的金額，要等於沖帳的合計"`
	CheckNumber  string           `json:"check_number,omitempty" maxLength:"30"`
	CheckDueDate string           `json:"check_due_date,omitempty" doc:"YYYY-MM-DD；支票才填"`
	Note         string           `json:"note,omitempty" maxLength:"500"`
	Allocations  []AllocationBody `json:"allocations" minItems:"1" maxItems:"200"`
}

type CustomersInput struct {
	page.Params
	Only string `query:"only" enum:"ALL,OVERDUE" default:"ALL" doc:"OVERDUE 只列有過期的"`
}

type CustomersOutput struct {
	Body *ReceivableList
}

type CustomerInput struct {
	CustomerID int `path:"customer_id"`
}

type CustomerOutput struct {
	Body ReceivableOut
}

type StatementInput struct {
	CustomerID int    `path:"customer_id"`
	Month      string `query:"month" required:"true" doc:"YYYY-MM：結帳日落在這個月的那一期"`
}

type StatementOutput struct {
	Body StatementOut
}

type ReceiptsInput struct {
	page.Params
	Status     string `query:"status" enum:"RECEIVED,PENDING,CANCELLED,ALL" default:"ALL" doc:"PENDING 是還沒兌現的支票"`
	CustomerID int    `query:"customer_id" doc:"只列這個客戶的"`
}

type ReceiptList struct {
	*page.Result[ReceiptRow]
	Counts map[string]int `json:"counts" doc:"符合搜尋的，每個狀態各有幾筆"`
}

type ReceiptsOutput struct {
	Body *ReceiptList
}

type IDInput struct {
	ID int `path:"id"`
}

type ReceiptOutput struct {
	Body ReceiptOut
}

type CreateInput struct {
	Body ReceiptBody
}

type CashInput struct {
	ID   int `path:"id"`
	Body struct {
		CashedDate string `json:"cashed_date" doc:"YYYY-MM-DD"`
	}
}

type CancelInput struct {
	ID   int `path:"id"`
	Body struct {
		Reason string `json:"reason" maxLength:"200"`
	}
}

func toReceiptRow(r ReceiptOut) ReceiptRow {
	numbers := make([]string, len(r.Allocations))
	for i, a := range r.Allocations {
		numbers[i] = a.DeliveryNoteNumber
	}
	return ReceiptRow{
		ID: r.ID, Number: r.Number, CustomerName: r.CustomerName, StaffName: r.StaffName, ReceiveDate: r.ReceiveDate,
		Method: r.Method, MethodLabel: r.MethodLabel, Amount: r.Amount, ShortAmount: r.ShortAmount,
		CheckNumber: r.CheckNumber, CheckDueDate: r.CheckDueDate, NotesText: strings.Join(numbers, "、"), Status: r.Status, StatusLabel: r.StatusLabel,
	}
}

const (
	closeAction  = "CLOSE"
	reopenAction = "REOPEN"
)

type monthAmount struct {
	Month  time.Time `db:"month"`
	Amount int       `db:"amount"`
}

type closingRow struct {
	Month     time.Time `db:"month"`
	Action    string    `db:"action"`
	Reason    string    `db:"reason"`
	Time      time.Time `db:"create_time"`
	StaffName string    `db:"staff_name"`
}

type ClosingMonth struct {
	Month     string     `json:"month" doc:"YYYY-MM"`
	Notes     int        `json:"notes" doc:"這個月出貨的銷貨單有幾張"`
	Shipped   int        `json:"shipped" doc:"這個月出貨的金額"`
	Received  int        `json:"received" doc:"這個月收到的錢；支票算在兌現那個月"`
	Unpaid    int        `json:"unpaid" doc:"這個月出貨的銷貨單，到現在還沒收的"`
	Closed    bool       `json:"closed"`
	ClosedBy  string     `json:"closed_by" doc:"關帳的人"`
	ClosedAt  *time.Time `json:"closed_at" doc:"關帳的時間"`
	CanClose  bool       `json:"can_close" doc:"下一個該關的月，而且已經過完"`
	CanReopen bool       `json:"can_reopen" doc:"最後關的那個月"`
}

type ClosingEvent struct {
	Month       string    `json:"month" doc:"YYYY-MM"`
	Action      string    `json:"action" doc:"CLOSE、REOPEN"`
	ActionLabel string    `json:"action_label"`
	StaffName   string    `json:"staff_name"`
	Reason      string    `json:"reason"`
	Time        time.Time `json:"time"`
}

type ClosingsOut struct {
	Months []ClosingMonth `json:"months" doc:"新的在前"`
	Events []ClosingEvent `json:"events" doc:"關帳和重開的紀錄，新的在前"`
}

func toClosingEvent(r closingRow) ClosingEvent {
	label := "關帳"
	if r.Action == reopenAction {
		label = "重開"
	}
	return ClosingEvent{Month: r.Month.Format(monthFormat), Action: r.Action, ActionLabel: label, StaffName: r.StaffName, Reason: r.Reason, Time: r.Time}
}

type ClosingsInput struct{}

type ClosingsOutput struct {
	Body ClosingsOut
}

type CloseInput struct {
	Body struct {
		Month string `json:"month" doc:"YYYY-MM"`
	}
}

type ReopenInput struct {
	Body struct {
		Month  string `json:"month" doc:"YYYY-MM"`
		Reason string `json:"reason" maxLength:"200"`
	}
}

type StatementsInput struct {
	Month string `query:"month" required:"true" doc:"YYYY-MM：結帳日落在這個月的那一期"`
}

type StatementList struct {
	Results []StatementOut `json:"results" doc:"這一期有出貨的客戶，一個客戶一份"`
}

type StatementsOutput struct {
	Body StatementList
}

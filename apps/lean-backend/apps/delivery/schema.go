package delivery

import (
	"encoding/json"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entnote "lean-backend/db/gen/deliverynote"
)

type Status = entnote.Status

const (
	Shipped   = entnote.StatusSHIPPED
	Cancelled = entnote.StatusCANCELLED
)

func statusLabel(status Status) string {
	switch status {
	case Shipped:
		return "已出貨"
	case Cancelled:
		return "作廢"
	}
	return string(status)
}

type NoteItemOut struct {
	document.LineOut
	SalesOrderItemID int `json:"sales_order_item_id"`
}

type NoteOut struct {
	ID            int           `json:"id"`
	Number        string        `json:"number"`
	SalesOrderID  int           `json:"sales_order_id"`
	OrderNumber   string        `json:"order_number"`
	CustomerName  string        `json:"customer_name" doc:"出貨時的客戶名稱"`
	CustomerTaxID string        `json:"customer_tax_id" doc:"出貨時的客戶統編"`
	CustomerPO    string        `json:"customer_po"`
	StaffName     string        `json:"staff_name" doc:"訂單的業務"`
	ShipDate      string        `json:"ship_date"`
	ShipAddress   string        `json:"ship_address"`
	Contact       string        `json:"contact"`
	Phone         string        `json:"phone"`
	Note          string        `json:"note"`
	TaxIncluded   bool          `json:"tax_included"`
	Status        Status        `json:"status"`
	StatusLabel   string        `json:"status_label"`
	CancelReason  string        `json:"cancel_reason"`
	Items         []NoteItemOut `json:"items"`
	Subtotal      int           `json:"subtotal" doc:"各項金額加總，單位是元"`
	Tax           int           `json:"tax" doc:"營業稅，單位是元；單價含稅時是 0"`
	Total         int           `json:"total" doc:"單位是元"`
}

func toNoteOut(e *gen.DeliveryNote, t document.Totals) NoteOut {
	order := e.Edges.SalesOrder
	out := NoteOut{
		ID: e.ID, Number: e.Number, SalesOrderID: order.ID, OrderNumber: salesorder.NumberOf(order),
		CustomerName: e.CustomerName, CustomerTaxID: e.CustomerTaxID, CustomerPO: order.CustomerPo, StaffName: order.Edges.Staff.DisplayName,
		ShipDate: e.ShipDate.Format(document.DateFormat), ShipAddress: e.ShipAddress, Contact: e.Contact, Phone: e.Phone, Note: e.Note,
		TaxIncluded: order.TaxIncluded, Status: e.Status, StatusLabel: statusLabel(e.Status), CancelReason: e.CancelReason,
		Items: make([]NoteItemOut, len(t.Lines)), Subtotal: t.Subtotal, Tax: t.Tax, Total: t.Subtotal + t.Tax,
	}
	for i, line := range t.Lines {
		out.Items[i] = NoteItemOut{LineOut: line, SalesOrderItemID: e.Edges.Items[i].SalesOrderItemID}
	}
	return out
}

func linesOf(n NoteOut) []document.LineOut {
	out := make([]document.LineOut, len(n.Items))
	for i, item := range n.Items {
		out[i] = item.LineOut
	}
	return out
}

func auditFields(n NoteOut) []document.Field {
	return []document.Field{
		{Name: "單號", Value: n.Number}, {Name: "狀態", Value: n.StatusLabel}, {Name: "作廢原因", Value: n.CancelReason}, {Name: "訂單", Value: n.OrderNumber},
		{Name: "客戶", Value: n.CustomerName}, {Name: "出貨日", Value: n.ShipDate}, {Name: "送貨地址", Value: n.ShipAddress},
		{Name: "聯絡人", Value: n.Contact}, {Name: "電話", Value: n.Phone}, {Name: "備註", Value: n.Note},
	}
}

type NoteRow struct {
	ID           int    `json:"id"`
	Number       string `json:"number"`
	OrderNumber  string `json:"order_number"`
	CustomerName string `json:"customer_name"`
	StaffName    string `json:"staff_name"`
	ShipDate     string `json:"ship_date"`
	Status       Status `json:"status"`
	StatusLabel  string `json:"status_label"`
	ItemsText    string `json:"items_text"`
	Total        int    `json:"total"`
}

func toNoteRow(n NoteOut) NoteRow {
	return NoteRow{
		ID: n.ID, Number: n.Number, OrderNumber: n.OrderNumber, CustomerName: n.CustomerName, StaffName: n.StaffName, ShipDate: n.ShipDate,
		Status: n.Status, StatusLabel: n.StatusLabel, ItemsText: document.LinesText(linesOf(n)), Total: n.Total,
	}
}

type NoteItemBody struct {
	SalesOrderItemID   int `json:"sales_order_item_id"`
	QuantityHundredths int `json:"quantity_hundredths" minimum:"1" maximum:"100000000" doc:"這次出的數量乘 100：2.5 填 250"`
}

type NoteBody struct {
	ShipDate    string         `json:"ship_date" doc:"YYYY-MM-DD"`
	ShipAddress string         `json:"ship_address" maxLength:"200"`
	Contact     string         `json:"contact" maxLength:"50"`
	Phone       string         `json:"phone" maxLength:"50"`
	Note        string         `json:"note" maxLength:"500"`
	Items       []NoteItemBody `json:"items" maxItems:"100" doc:"這次有出的才列"`
}

type IDInput struct {
	ID int `path:"id"`
}

type ListInput struct {
	page.Params
	Status       string `query:"status" enum:"SHIPPED,CANCELLED,ALL" default:"SHIPPED"`
	CustomerID   int    `query:"customer_id" doc:"只列這個客戶的"`
	SalesOrderID int    `query:"sales_order_id" doc:"只列這張訂單的"`
}

type NoteList struct {
	*page.Result[NoteRow]
	Counts map[string]int `json:"counts" doc:"符合搜尋的，每個狀態各有幾張"`
}

type ListOutput struct {
	Body *NoteList
}

type CreateInput struct {
	Body struct {
		SalesOrderID int `json:"sales_order_id"`
		NoteBody
	}
}

type ShipAllInput struct {
	Body struct {
		SalesOrderID int    `json:"sales_order_id"`
		ShipDate     string `json:"ship_date" doc:"YYYY-MM-DD"`
	}
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body NoteBody
}

type CancelInput struct {
	ID   int `path:"id"`
	Body struct {
		Reason string `json:"reason" maxLength:"200"`
	}
}

type BlankInput struct {
	SalesOrderID int `query:"sales_order_id" required:"true" minimum:"1"`
}

type BlankOutput struct {
	Body NoteBody `doc:"還沒出的全部列上，地址照訂單、聯絡人和電話照客戶"`
}

type NoteOutput struct {
	Body NoteOut
}

type PaperOut struct {
	Note    NoteOut            `json:"note"`
	Company company.ProfileOut `json:"company" doc:"現在的公司資料"`
}

type PaperOutput struct {
	Body PaperOut
}

type HistoryOutput struct {
	Body []document.LogOut
}

type NoteVersionOut struct {
	Time      time.Time `json:"time"`
	StaffName string    `json:"staff_name"`
	Note      NoteOut   `json:"note"`
}

func toVersionOut(v *document.Version) (*NoteVersionOut, error) {
	out := NoteVersionOut{Time: v.Time, StaffName: v.StaffName}
	if err := json.Unmarshal(v.Snapshot, &out.Note); err != nil {
		return nil, err
	}
	return &out, nil
}

type NoteCompareOut struct {
	Before NoteVersionOut  `json:"before" doc:"比較早的那一版"`
	After  NoteVersionOut  `json:"after" doc:"比較晚的那一版"`
	Items  []document.Pair `json:"items" doc:"兩版的品項怎麼對齊，照畫面上由上到下的順序"`
}

type CompareInput struct {
	IDInput
	A int `query:"a" required:"true" minimum:"1" doc:"異動紀錄的 id；兩個誰先誰後都可以"`
	B int `query:"b" required:"true" minimum:"1" doc:"異動紀錄的 id"`
}

type CompareOutput struct {
	Body NoteCompareOut
}

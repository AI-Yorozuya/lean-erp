package salesorder

import (
	"encoding/json"
	"strings"
	"time"

	"lean-backend/apps/document"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entorder "lean-backend/db/gen/salesorder"
)

type Status = entorder.Status

const (
	Draft     = entorder.StatusDRAFT
	Confirmed = entorder.StatusCONFIRMED
	Cancelled = entorder.StatusCANCELLED
)

func statusLabel(status Status) string {
	switch status {
	case Draft:
		return "草稿"
	case Confirmed:
		return "已確認"
	case Cancelled:
		return "已取消"
	}
	return string(status)
}

type Stage string

const (
	Waiting Stage = "WAITING"
	Partial Stage = "PARTIAL"
	Done    Stage = "DONE"
)

func stageOf(e *gen.SalesOrder) Stage {
	if e.Status != Confirmed {
		return Stage(e.Status)
	}
	shipped, owing := false, false
	for _, item := range e.Edges.Items {
		shipped = shipped || item.ShippedHundredths > 0
		owing = owing || item.ShippedHundredths < item.QuantityHundredths
	}
	switch {
	case !shipped:
		return Waiting
	case owing:
		return Partial
	}
	return Done
}

func stageLabel(stage Stage) string {
	switch stage {
	case Waiting:
		return "未出貨"
	case Partial:
		return "部分出貨"
	case Done:
		return "已出完"
	}
	return statusLabel(Status(stage))
}

type Production string

const (
	NotStarted Production = "NONE"
	Making     Production = "MAKING"
	Ready      Production = "READY"
)

func ProductionOf(e *gen.SalesOrder) Production {
	if !e.ProductionStarted {
		return NotStarted
	}
	for _, step := range e.Edges.ProductionSteps {
		if step.FinishTime == nil {
			return Making
		}
	}
	return Ready
}

func ProductionLabel(production Production) string {
	switch production {
	case Making:
		return "生產中"
	case Ready:
		return "可出貨"
	}
	return "未開始"
}

type OrderStationOut struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Finished bool   `json:"finished" doc:"做完了：先退回才能拿掉"`
}

type SalesOrderItemOut struct {
	document.LineOut
	SalesOrderItemID  int    `json:"sales_order_item_id"`
	ShippedHundredths int    `json:"shipped_hundredths" doc:"已出的數量乘 100"`
	DueDate           string `json:"due_date" doc:"交期，可能是空的"`
}

func toOrderStations(e *gen.SalesOrder) []OrderStationOut {
	out := make([]OrderStationOut, len(e.Edges.ProductionSteps))
	for i, step := range e.Edges.ProductionSteps {
		out[i] = OrderStationOut{ID: step.WorkStationID, Name: step.Edges.WorkStation.Name, Finished: step.FinishTime != nil}
	}
	return out
}

type SalesOrderOut struct {
	ID           int                 `json:"id"`
	Number       string              `json:"number" doc:"草稿是暫時號 TSO，確認後是 SO"`
	QuoteID      int                 `json:"quote_id" doc:"來自哪張報價單；0 是直接開的"`
	QuoteNumber  string              `json:"quote_number"`
	CustomerID   int                 `json:"customer_id"`
	CustomerName string              `json:"customer_name"`
	StaffName    string              `json:"staff_name"`
	CustomerPO   string              `json:"customer_po"`
	OrderDate    string              `json:"order_date"`
	ShipAddress  string              `json:"ship_address"`
	PaymentTerms string              `json:"payment_terms"`
	TaxIncluded  bool                `json:"tax_included"`
	CaiMM2       int                 `json:"cai_mm2" doc:"每才尺寸，單位是平方公厘"`
	Status       Status              `json:"status"`
	StatusLabel  string              `json:"status_label"`
	Stage        Stage               `json:"stage" enum:"DRAFT,WAITING,PARTIAL,DONE,CANCELLED" doc:"已確認的照出了多少分：未出貨（WAITING）、部分出貨（PARTIAL）、已出完（DONE）"`
	StageLabel   string              `json:"stage_label"`
	Production   Production          `json:"production" enum:"NONE,MAKING,READY" doc:"沒開始生產（NONE）、還有站沒做完（MAKING）、全部做完可以出貨（READY）"`
	Stations     []OrderStationOut   `json:"stations" doc:"這張訂單要經過哪幾站；空的是不用生產"`
	CancelReason string              `json:"cancel_reason"`
	Items        []SalesOrderItemOut `json:"items"`
	Subtotal     int                 `json:"subtotal" doc:"各項金額加總，單位是元"`
	Tax          int                 `json:"tax" doc:"營業稅，單位是元；單價含稅時是 0"`
	Total        int                 `json:"total" doc:"單位是元"`
}

func NumberOf(e *gen.SalesOrder) string {
	if e.Number != nil {
		return *e.Number
	}
	return e.DraftNumber
}

func ToItemBody(e *gen.SalesOrderItem) document.LineBody {
	out := document.LineBody{
		Name: e.Name, Spec: e.Spec, Pricing: document.Pricing(e.Pricing), WidthMM: e.WidthMm, HeightMM: e.HeightMm, LengthMM: e.LengthMm,
		WeightGrams: e.WeightGrams, MinCaiHundredths: e.MinCaiHundredths, Unit: e.Unit, QuantityHundredths: e.QuantityHundredths, UnitPriceCents: e.UnitPriceCents,
	}
	if e.ItemID != nil {
		out.ItemID = *e.ItemID
	}
	return out
}

func toSalesOrderOut(e *gen.SalesOrder, t document.Totals) SalesOrderOut {
	out := SalesOrderOut{
		ID: e.ID, Number: NumberOf(e), CustomerID: e.CustomerID, CustomerName: e.Edges.Customer.Name, StaffName: e.Edges.Staff.DisplayName,
		CustomerPO: e.CustomerPo, OrderDate: e.OrderDate.Format(document.DateFormat), ShipAddress: e.ShipAddress, PaymentTerms: e.PaymentTerms,
		TaxIncluded: e.TaxIncluded, CaiMM2: e.CaiMm2, Status: e.Status, StatusLabel: statusLabel(e.Status), Stage: stageOf(e), StageLabel: stageLabel(stageOf(e)), Production: ProductionOf(e), Stations: toOrderStations(e), CancelReason: e.CancelReason,
		Items: make([]SalesOrderItemOut, len(t.Lines)), Subtotal: t.Subtotal, Tax: t.Tax, Total: t.Subtotal + t.Tax,
	}
	if e.Edges.Quote != nil {
		out.QuoteID, out.QuoteNumber = e.Edges.Quote.ID, e.Edges.Quote.Number
	}
	for i, line := range t.Lines {
		item := e.Edges.Items[i]
		out.Items[i] = SalesOrderItemOut{LineOut: line, SalesOrderItemID: item.ID, ShippedHundredths: item.ShippedHundredths, DueDate: document.DateText(item.DueDate)}
	}
	return out
}

func linesOf(o SalesOrderOut) []document.LineOut {
	out := make([]document.LineOut, len(o.Items))
	for i, item := range o.Items {
		out[i] = item.LineOut
	}
	return out
}

func auditFields(o SalesOrderOut) []document.Field {
	production := ""
	if o.Production != NotStarted {
		production = "已開始"
	}
	names := make([]string, len(o.Stations))
	for i, station := range o.Stations {
		names[i] = station.Name
	}
	return []document.Field{
		{Name: "單號", Value: o.Number}, {Name: "狀態", Value: o.StatusLabel}, {Name: "生產", Value: production}, {Name: "站別", Value: strings.Join(names, "、")}, {Name: "取消原因", Value: o.CancelReason}, {Name: "報價單", Value: o.QuoteNumber},
		{Name: "客戶", Value: o.CustomerName}, {Name: "採購單號", Value: o.CustomerPO}, {Name: "訂單日", Value: o.OrderDate},
		{Name: "送貨地址", Value: o.ShipAddress}, {Name: "付款條件", Value: o.PaymentTerms}, {Name: "單價含稅", Value: document.TaxLabel(o.TaxIncluded)},
	}
}

func auditItems(o SalesOrderOut) []document.Item {
	out := document.LineItems(linesOf(o))
	for i, item := range o.Items {
		out[i].Fields = append(out[i].Fields, document.Field{Name: "交期", Value: item.DueDate})
		if item.DueDate != "" {
			out[i].Summary += "，交期 " + item.DueDate
		}
	}
	return out
}

type SalesOrderRow struct {
	ID              int        `json:"id"`
	Number          string     `json:"number"`
	CustomerName    string     `json:"customer_name"`
	StaffName       string     `json:"staff_name"`
	OrderDate       string     `json:"order_date"`
	DueDate         string     `json:"due_date" doc:"還沒出完的品項裡最早的交期；都出完了就是全部裡最早的；都沒填是空的"`
	Overdue         bool       `json:"overdue" doc:"已確認、還沒出完，而且最早的交期過了"`
	Stage           Stage      `json:"stage" enum:"DRAFT,WAITING,PARTIAL,DONE,CANCELLED"`
	StatusLabel     string     `json:"status_label" doc:"已確認的顯示未出貨、部分出貨或已出完"`
	ItemsText       string     `json:"items_text"`
	Production      Production `json:"production" enum:"NONE,MAKING,READY"`
	ProductionLabel string     `json:"production_label" doc:"未開始、生產中、可出貨"`
	Total           int        `json:"total"`
}

type SalesOrderItemBody struct {
	document.LineBody
	DueDate string `json:"due_date" doc:"YYYY-MM-DD，可以空著"`
}

type SalesOrderBody struct {
	CustomerID     int                  `json:"customer_id"`
	CustomerPO     string               `json:"customer_po" maxLength:"50"`
	OrderDate      string               `json:"order_date" doc:"YYYY-MM-DD"`
	ShipAddress    string               `json:"ship_address" maxLength:"200"`
	PaymentTerms   string               `json:"payment_terms" maxLength:"100"`
	TaxIncluded    bool                 `json:"tax_included"`
	WorkStationIDs []int                `json:"work_station_ids" required:"false" maxItems:"100" doc:"這張訂單要經過哪幾站；空的陣列是不用生產，沒給就帶這個客戶上一張訂單的站"`
	Items          []SalesOrderItemBody `json:"items" maxItems:"100"`
}

type AdjustItemBody struct {
	QuantityHundredths int    `json:"quantity_hundredths" minimum:"0" maximum:"100000000" doc:"數量乘 100：2.5 填 250；這一項不要了填 0"`
	DueDate            string `json:"due_date" doc:"YYYY-MM-DD，可以空著"`
}

type IDInput struct {
	ID int `path:"id"`
}

type ListInput struct {
	page.Params
	Status     string `query:"status" enum:"ACTIVE,ALL,DRAFT,WAITING,PARTIAL,DONE,CANCELLED" default:"ACTIVE" doc:"ACTIVE 是取消以外的全部，ALL 連取消的也列"`
	CustomerID int    `query:"customer_id" doc:"只列這個客戶的"`
	QuoteID    int    `query:"quote_id" doc:"只列從這張報價單轉的"`
}

type SalesOrderList struct {
	*page.Result[SalesOrderRow]
	Counts map[string]int `json:"counts" doc:"符合搜尋的，每個狀態各有幾張；ACTIVE 是取消以外的合計"`
}

type ListOutput struct {
	Body *SalesOrderList
}

type CreateInput struct {
	Body SalesOrderBody
}

type ConvertInput struct {
	Body struct {
		QuoteID int  `json:"quote_id"`
		Again   bool `json:"again" doc:"這張報價單已經有訂單，還是要再轉一張"`
	}
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body SalesOrderBody
}

type AdjustInput struct {
	ID   int `path:"id"`
	Body struct {
		Items          []AdjustItemBody `json:"items" maxItems:"100" doc:"照訂單上的順序，每一項都要給"`
		WorkStationIDs []int            `json:"work_station_ids" required:"false" maxItems:"100" doc:"這張訂單要經過哪幾站；沒給就不改"`
	}
}

type CancelInput struct {
	ID   int `path:"id"`
	Body struct {
		Reason string `json:"reason" maxLength:"200"`
	}
}

type SalesOrderOutput struct {
	Body SalesOrderOut
}

type HistoryOutput struct {
	Body []document.LogOut
}

type SalesOrderVersionOut struct {
	Time      time.Time     `json:"time"`
	StaffName string        `json:"staff_name"`
	Order     SalesOrderOut `json:"order"`
}

func toVersionOut(v *document.Version) (*SalesOrderVersionOut, error) {
	out := SalesOrderVersionOut{Time: v.Time, StaffName: v.StaffName}
	if err := json.Unmarshal(v.Snapshot, &out.Order); err != nil {
		return nil, err
	}
	return &out, nil
}

type SalesOrderCompareOut struct {
	Before SalesOrderVersionOut `json:"before" doc:"比較早的那一版"`
	After  SalesOrderVersionOut `json:"after" doc:"比較晚的那一版"`
	Items  []document.Pair      `json:"items" doc:"兩版的品項怎麼對齊，照畫面上由上到下的順序"`
}

type CompareInput struct {
	IDInput
	A int `query:"a" required:"true" minimum:"1" doc:"異動紀錄的 id；兩個誰先誰後都可以"`
	B int `query:"b" required:"true" minimum:"1" doc:"異動紀錄的 id"`
}

type CompareOutput struct {
	Body SalesOrderCompareOut
}

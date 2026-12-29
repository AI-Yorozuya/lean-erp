package quote

import (
	"encoding/json"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entquote "lean-backend/db/gen/quote"
)

type Status = entquote.Status

const (
	Quoting   = entquote.StatusQUOTING
	Won       = entquote.StatusWON
	Cancelled = entquote.StatusCANCELLED
)

func statusLabel(status Status) string {
	switch status {
	case Quoting:
		return "報價中"
	case Won:
		return "成交"
	case Cancelled:
		return "作廢"
	}
	return string(status)
}

type QuoteOut struct {
	ID           int                `json:"id"`
	Number       string             `json:"number"`
	CustomerID   int                `json:"customer_id"`
	CustomerName string             `json:"customer_name"`
	StaffName    string             `json:"staff_name"`
	QuoteDate    string             `json:"quote_date"`
	ValidUntil   string             `json:"valid_until"`
	Delivery     string             `json:"delivery"`
	PaymentTerms string             `json:"payment_terms"`
	Note         string             `json:"note"`
	TaxIncluded  bool               `json:"tax_included"`
	CaiMM2       int                `json:"cai_mm2" doc:"每才尺寸，單位是平方公厘"`
	Status       Status             `json:"status"`
	StatusLabel  string             `json:"status_label"`
	CancelReason string             `json:"cancel_reason"`
	Printed      bool               `json:"printed" doc:"印過的不能刪，只能作廢"`
	Items        []document.LineOut `json:"items"`
	Subtotal     int                `json:"subtotal" doc:"各項金額加總，單位是元"`
	Tax          int                `json:"tax" doc:"營業稅，單位是元；單價含稅時是 0"`
	Total        int                `json:"total" doc:"單位是元"`
}

func ToLineBody(e *gen.QuoteItem) document.LineBody {
	out := document.LineBody{
		Name: e.Name, Spec: e.Spec, Pricing: document.Pricing(e.Pricing), WidthMM: e.WidthMm, HeightMM: e.HeightMm, LengthMM: e.LengthMm,
		WeightGrams: e.WeightGrams, MinCaiHundredths: e.MinCaiHundredths, Unit: e.Unit, QuantityHundredths: e.QuantityHundredths, UnitPriceCents: e.UnitPriceCents,
	}
	if e.ItemID != nil {
		out.ItemID = *e.ItemID
	}
	return out
}

func toQuoteOut(e *gen.Quote, t document.Totals) QuoteOut {
	return QuoteOut{
		ID: e.ID, Number: e.Number, CustomerID: e.CustomerID, CustomerName: e.Edges.Customer.Name, StaffName: e.Edges.Staff.DisplayName,
		QuoteDate: e.QuoteDate.Format(document.DateFormat), ValidUntil: document.DateText(e.ValidUntil), Delivery: e.Delivery, PaymentTerms: e.PaymentTerms, Note: e.Note,
		TaxIncluded: e.TaxIncluded, CaiMM2: e.CaiMm2, Status: e.Status, StatusLabel: statusLabel(e.Status), CancelReason: e.CancelReason, Printed: e.PrintTime != nil,
		Items: t.Lines, Subtotal: t.Subtotal, Tax: t.Tax, Total: t.Subtotal + t.Tax,
	}
}

type PrintCustomer struct {
	Name    string `json:"name"`
	TaxID   string `json:"tax_id"`
	Contact string `json:"contact"`
	Phone   string `json:"phone"`
}

type PrintOut struct {
	Quote    QuoteOut           `json:"quote"`
	Company  company.ProfileOut `json:"company" doc:"報價中是現在的公司資料；成交後是成交時的"`
	Customer PrintCustomer      `json:"customer" doc:"報價中是現在的客戶資料；成交後是成交時的"`
}

func auditFields(q QuoteOut) []document.Field {
	return []document.Field{
		{Name: "狀態", Value: q.StatusLabel}, {Name: "作廢原因", Value: q.CancelReason},
		{Name: "客戶", Value: q.CustomerName}, {Name: "報價日", Value: q.QuoteDate}, {Name: "有效期", Value: q.ValidUntil},
		{Name: "交期", Value: q.Delivery}, {Name: "付款條件", Value: q.PaymentTerms}, {Name: "備註", Value: q.Note}, {Name: "單價含稅", Value: document.TaxLabel(q.TaxIncluded)},
	}
}

type QuoteRow struct {
	ID           int    `json:"id"`
	Number       string `json:"number"`
	CustomerName string `json:"customer_name"`
	StaffName    string `json:"staff_name"`
	QuoteDate    string `json:"quote_date"`
	Status       Status `json:"status"`
	StatusLabel  string `json:"status_label"`
	ItemsText    string `json:"items_text"`
	Printed      bool   `json:"printed" doc:"印過的不能刪，只能作廢"`
	Total        int    `json:"total"`
}

func toQuoteRow(q QuoteOut) QuoteRow {
	return QuoteRow{
		ID: q.ID, Number: q.Number, CustomerName: q.CustomerName, StaffName: q.StaffName, QuoteDate: q.QuoteDate,
		Status: q.Status, StatusLabel: q.StatusLabel, ItemsText: document.LinesText(q.Items), Printed: q.Printed, Total: q.Total,
	}
}

type QuoteBody struct {
	CustomerID   int                 `json:"customer_id"`
	QuoteDate    string              `json:"quote_date" doc:"YYYY-MM-DD"`
	ValidUntil   string              `json:"valid_until" doc:"YYYY-MM-DD，可以空著"`
	Delivery     string              `json:"delivery" maxLength:"100"`
	PaymentTerms string              `json:"payment_terms" maxLength:"100"`
	Note         string              `json:"note" maxLength:"500" doc:"印在報價單上"`
	TaxIncluded  bool                `json:"tax_included"`
	Items        []document.LineBody `json:"items" maxItems:"100"`
}

type LastPriceOut struct {
	ItemID             int              `json:"item_id"`
	Pricing            document.Pricing `json:"pricing"`
	UnitPriceCents     int              `json:"unit_price_cents" doc:"單位是分"`
	TaxIncluded        bool             `json:"tax_included"`
	QuantityHundredths int              `json:"quantity_hundredths" doc:"數量乘 100"`
	Unit               string           `json:"unit"`
	QuoteDate          string           `json:"quote_date"`
}

type lastPriceRow struct {
	ItemID             int              `db:"item_id"`
	Pricing            document.Pricing `db:"pricing"`
	UnitPriceCents     int              `db:"unit_price_cents"`
	TaxIncluded        bool             `db:"tax_included"`
	QuantityHundredths int              `db:"quantity_hundredths"`
	Unit               string           `db:"unit"`
	QuoteDate          time.Time        `db:"quote_date"`
}

func toLastPriceOut(row lastPriceRow) LastPriceOut {
	return LastPriceOut{
		ItemID: row.ItemID, Pricing: row.Pricing, UnitPriceCents: row.UnitPriceCents, TaxIncluded: row.TaxIncluded,
		QuantityHundredths: row.QuantityHundredths, Unit: row.Unit, QuoteDate: row.QuoteDate.Format(document.DateFormat),
	}
}

type LastPriceInput struct {
	CustomerID int   `query:"customer_id" required:"true"`
	ItemIDs    []int `query:"item_ids" required:"true" maxItems:"100" doc:"用逗號隔開"`
	QuoteID    int   `query:"quote_id" doc:"正在改的這張，不算進去"`
}

type LastPriceOutput struct {
	Body []LastPriceOut
}

type SettingsOut struct {
	CaiMM2 int `json:"cai_mm2" doc:"新開的報價單每才尺寸，單位是平方公厘"`
}

type SettingsOutput struct {
	Body SettingsOut
}

type IDInput struct {
	ID int `path:"id"`
}

type ListInput struct {
	page.Params
	Status     string `query:"status" enum:"ACTIVE,ALL,QUOTING,WON,CANCELLED" default:"ACTIVE" doc:"ACTIVE 是作廢以外的全部，ALL 連作廢的也列"`
	CustomerID int    `query:"customer_id" doc:"只列這個客戶的"`
}

type QuoteList struct {
	*page.Result[QuoteRow]
	Counts map[string]int `json:"counts" doc:"符合搜尋的，每個狀態各有幾張；ACTIVE 是作廢以外的合計"`
}

type ListOutput struct {
	Body *QuoteList
}

type CreateInput struct {
	Body QuoteBody
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body QuoteBody
}

type CancelInput struct {
	ID   int `path:"id"`
	Body struct {
		Reason string `json:"reason" maxLength:"200"`
	}
}

type QuoteOutput struct {
	Body QuoteOut
}

type PrintOutput struct {
	Body PrintOut
}

type HistoryOutput struct {
	Body []document.LogOut
}

type VersionOut struct {
	Time      time.Time `json:"time"`
	StaffName string    `json:"staff_name"`
	Quote     QuoteOut  `json:"quote"`
}

func toVersionOut(v *document.Version) (*VersionOut, error) {
	out := VersionOut{Time: v.Time, StaffName: v.StaffName}
	if err := json.Unmarshal(v.Snapshot, &out.Quote); err != nil {
		return nil, err
	}
	return &out, nil
}

type CompareOut struct {
	Before VersionOut      `json:"before" doc:"比較早的那一版"`
	After  VersionOut      `json:"after" doc:"比較晚的那一版"`
	Items  []document.Pair `json:"items" doc:"兩版的品項怎麼對齊，照畫面上由上到下的順序"`
}

type CompareInput struct {
	IDInput
	A int `query:"a" required:"true" minimum:"1" doc:"異動紀錄的 id；兩個誰先誰後都可以"`
	B int `query:"b" required:"true" minimum:"1" doc:"異動紀錄的 id"`
}

type CompareOutput struct {
	Body CompareOut
}

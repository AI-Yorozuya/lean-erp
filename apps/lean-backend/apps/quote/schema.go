package quote

import (
	"fmt"
	"strconv"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entquote "lean-backend/db/gen/quote"
)

const dateFormat = "2006-01-02"

type Status = entquote.Status

const (
	Draft     = entquote.StatusDRAFT
	Sent      = entquote.StatusSENT
	Won       = entquote.StatusWON
	Lost      = entquote.StatusLOST
	Cancelled = entquote.StatusCANCELLED
)

func statusLabel(status Status) string {
	switch status {
	case Draft:
		return "草稿"
	case Sent:
		return "已送出"
	case Won:
		return "成交"
	case Lost:
		return "沒成交"
	case Cancelled:
		return "作廢"
	}
	return string(status)
}

type QuoteItemOut struct {
	Name           string `json:"name"`
	DrawingNo      string `json:"drawing_no"`
	DrawingRev     string `json:"drawing_rev"`
	Material       string `json:"material"`
	Unit           string `json:"unit"`
	Quantity       int    `json:"quantity"`
	UnitPriceCents int    `json:"unit_price_cents" doc:"單位是分"`
	ItemID         int    `json:"item_id" doc:"對到哪個品項；0 是直接打的"`
	Amount         int    `json:"amount" doc:"單價乘數量，四捨五入到元"`
}

type QuoteOut struct {
	ID           int            `json:"id"`
	Number       string         `json:"number"`
	CustomerID   int            `json:"customer_id"`
	CustomerName string         `json:"customer_name"`
	StaffName    string         `json:"staff_name"`
	QuoteDate    string         `json:"quote_date"`
	ValidUntil   string         `json:"valid_until"`
	Delivery     string         `json:"delivery"`
	PaymentTerms string         `json:"payment_terms"`
	TaxIncluded  bool           `json:"tax_included"`
	Status       Status         `json:"status"`
	StatusLabel  string         `json:"status_label"`
	CancelReason string         `json:"cancel_reason"`
	Printed      bool           `json:"printed" doc:"印過的草稿不能刪，只能作廢"`
	Items        []QuoteItemOut `json:"items"`
	Subtotal     int            `json:"subtotal" doc:"各項金額加總，單位是元"`
	Tax          int            `json:"tax" doc:"營業稅，單位是元；單價含稅時是 0"`
	Total        int            `json:"total" doc:"單位是元"`
}

func toQuoteOut(e *gen.Quote, t totals) QuoteOut {
	out := QuoteOut{
		ID: e.ID, Number: e.Number, CustomerID: e.CustomerID, CustomerName: e.Edges.Customer.Name, StaffName: e.Edges.Staff.DisplayName,
		QuoteDate: e.QuoteDate.Format(dateFormat), ValidUntil: dateText(e.ValidUntil), Delivery: e.Delivery, PaymentTerms: e.PaymentTerms,
		TaxIncluded: e.TaxIncluded, Status: e.Status, StatusLabel: statusLabel(e.Status), CancelReason: e.CancelReason, Printed: e.PrintTime != nil,
		Items: make([]QuoteItemOut, len(e.Edges.Items)), Subtotal: t.subtotal, Tax: t.tax, Total: t.subtotal + t.tax,
	}
	for i, item := range e.Edges.Items {
		out.Items[i] = QuoteItemOut{
			Name: item.Name, DrawingNo: item.DrawingNo, DrawingRev: item.DrawingRev, Material: item.Material,
			Unit: item.Unit, Quantity: item.Quantity, UnitPriceCents: item.UnitPriceCents, Amount: t.amounts[i],
		}
		if item.ItemID != nil {
			out.Items[i].ItemID = *item.ItemID
		}
	}
	return out
}

type PrintCustomer struct {
	Name    string `json:"name"`
	TaxID   string `json:"tax_id"`
	Contact string `json:"contact"`
	Phone   string `json:"phone"`
}

type PrintOut struct {
	Quote    QuoteOut           `json:"quote"`
	Company  company.ProfileOut `json:"company" doc:"草稿是現在的公司資料，沒有章；送出過的是送出時的"`
	Customer PrintCustomer      `json:"customer" doc:"草稿是現在的客戶資料；送出過的是送出時的"`
}

func dateText(value *time.Time) string {
	if value == nil {
		return ""
	}
	return value.Format(dateFormat)
}

func auditFields(q QuoteOut) []document.Field {
	tax := "未稅"
	if q.TaxIncluded {
		tax = "含稅"
	}
	fields := []document.Field{
		{Name: "狀態", Value: q.StatusLabel}, {Name: "作廢原因", Value: q.CancelReason},
		{Name: "客戶", Value: q.CustomerName}, {Name: "報價日", Value: q.QuoteDate}, {Name: "有效期", Value: q.ValidUntil},
		{Name: "交期", Value: q.Delivery}, {Name: "付款條件", Value: q.PaymentTerms}, {Name: "單價含稅", Value: tax},
	}
	for i, item := range q.Items {
		prefix := fmt.Sprintf("第 %d 項 ", i+1)
		fields = append(fields,
			document.Field{Name: prefix + "品名", Value: item.Name},
			document.Field{Name: prefix + "圖號", Value: item.DrawingNo},
			document.Field{Name: prefix + "圖的版次", Value: item.DrawingRev},
			document.Field{Name: prefix + "材質尺寸", Value: item.Material},
			document.Field{Name: prefix + "單位", Value: item.Unit},
			document.Field{Name: prefix + "數量", Value: strconv.Itoa(item.Quantity)},
			document.Field{Name: prefix + "單價", Value: fmt.Sprintf("%d.%02d", item.UnitPriceCents/100, item.UnitPriceCents%100)},
		)
	}
	return fields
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
	Total        int    `json:"total"`
}

func toQuoteRow(q QuoteOut) QuoteRow {
	text := q.Items[0].Name
	if len(q.Items) > 1 {
		text = fmt.Sprintf("%s 等 %d 項", text, len(q.Items))
	}
	return QuoteRow{
		ID: q.ID, Number: q.Number, CustomerName: q.CustomerName, StaffName: q.StaffName, QuoteDate: q.QuoteDate,
		Status: q.Status, StatusLabel: q.StatusLabel, ItemsText: text, Total: q.Total,
	}
}

type QuoteItemBody struct {
	Name           string `json:"name" maxLength:"100"`
	DrawingNo      string `json:"drawing_no" maxLength:"50"`
	DrawingRev     string `json:"drawing_rev" maxLength:"20"`
	Material       string `json:"material" maxLength:"100"`
	Unit           string `json:"unit" maxLength:"10" doc:"例：個、組、片"`
	Quantity       int    `json:"quantity" minimum:"1" maximum:"1000000"`
	UnitPriceCents int    `json:"unit_price_cents" minimum:"0" maximum:"1000000000" doc:"單位是分"`
	ItemID         int    `json:"item_id" minimum:"0" doc:"對到哪個品項；0 是直接打的"`
}

type QuoteBody struct {
	CustomerID   int             `json:"customer_id"`
	QuoteDate    string          `json:"quote_date" doc:"YYYY-MM-DD"`
	ValidUntil   string          `json:"valid_until" doc:"YYYY-MM-DD，可以空著"`
	Delivery     string          `json:"delivery" maxLength:"100"`
	PaymentTerms string          `json:"payment_terms" maxLength:"100"`
	TaxIncluded  bool            `json:"tax_included"`
	Items        []QuoteItemBody `json:"items" maxItems:"100"`
}

type LastPriceOut struct {
	ItemID         int    `json:"item_id"`
	UnitPriceCents int    `json:"unit_price_cents" doc:"單位是分"`
	TaxIncluded    bool   `json:"tax_included"`
	Quantity       int    `json:"quantity"`
	Unit           string `json:"unit"`
	QuoteDate      string `json:"quote_date"`
}

type lastPriceRow struct {
	ItemID         int       `db:"item_id"`
	UnitPriceCents int       `db:"unit_price_cents"`
	TaxIncluded    bool      `db:"tax_included"`
	Quantity       int       `db:"quantity"`
	Unit           string    `db:"unit"`
	QuoteDate      time.Time `db:"quote_date"`
}

func toLastPriceOut(row lastPriceRow) LastPriceOut {
	return LastPriceOut{
		ItemID: row.ItemID, UnitPriceCents: row.UnitPriceCents, TaxIncluded: row.TaxIncluded,
		Quantity: row.Quantity, Unit: row.Unit, QuoteDate: row.QuoteDate.Format(dateFormat),
	}
}

type LastPriceInput struct {
	CustomerID int   `query:"customer_id" required:"true"`
	ItemIDs    []int `query:"item_ids" required:"true" maxItems:"100" doc:"用逗號隔開"`
}

type LastPriceOutput struct {
	Body []LastPriceOut
}

type IDInput struct {
	ID int `path:"id"`
}

type ListInput struct {
	page.Params
	Status string `query:"status" enum:"ACTIVE,DRAFT,SENT,WON,LOST,CANCELLED" default:"ACTIVE" doc:"ACTIVE 是作廢以外的全部"`
}

type ListOutput struct {
	Body *page.Result[QuoteRow]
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

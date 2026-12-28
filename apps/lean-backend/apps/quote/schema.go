package quote

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/document"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entquote "lean-backend/db/gen/quote"
	"lean-backend/db/gen/quoteitem"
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
		return "未成交"
	case Cancelled:
		return "作廢"
	}
	return string(status)
}

type Pricing = quoteitem.Pricing

const (
	Count  = quoteitem.PricingCOUNT
	Area   = quoteitem.PricingAREA
	Length = quoteitem.PricingLENGTH
	Weight = quoteitem.PricingWEIGHT
)

func pricingLabel(pricing Pricing) string {
	switch pricing {
	case Count:
		return "數量"
	case Area:
		return "才"
	case Length:
		return "長度"
	case Weight:
		return "重量"
	}
	return string(pricing)
}

type QuoteItemOut struct {
	Name               string  `json:"name"`
	Spec               string  `json:"spec"`
	Pricing            Pricing `json:"pricing"`
	WidthMM            int     `json:"width_mm"`
	HeightMM           int     `json:"height_mm"`
	LengthMM           int     `json:"length_mm"`
	WeightGrams        int     `json:"weight_grams"`
	MinCaiHundredths   int     `json:"min_cai_hundredths" doc:"最低才數乘 100；0 是沒有最低"`
	CaiHundredths      int     `json:"cai_hundredths" doc:"一件算幾才，乘 100；不是照才算的是 0"`
	PieceCents         int     `json:"piece_cents" doc:"一件多少錢，單位是分"`
	Unit               string  `json:"unit"`
	QuantityHundredths int     `json:"quantity_hundredths" doc:"數量乘 100"`
	UnitPriceCents     int     `json:"unit_price_cents" doc:"單位是分；照計價方式是每件、每才、每公尺或每公斤"`
	ItemID             int     `json:"item_id" doc:"對到哪個品項；0 是直接打的"`
	Amount             int     `json:"amount" doc:"一件多少錢乘數量，四捨五入到元"`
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
	Note         string         `json:"note"`
	TaxIncluded  bool           `json:"tax_included"`
	CaiMM2       int            `json:"cai_mm2" doc:"每才尺寸，單位是平方公厘"`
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
		QuoteDate: e.QuoteDate.Format(dateFormat), ValidUntil: dateText(e.ValidUntil), Delivery: e.Delivery, PaymentTerms: e.PaymentTerms, Note: e.Note,
		TaxIncluded: e.TaxIncluded, CaiMM2: e.CaiMm2, Status: e.Status, StatusLabel: statusLabel(e.Status), CancelReason: e.CancelReason, Printed: e.PrintTime != nil,
		Items: make([]QuoteItemOut, len(e.Edges.Items)), Subtotal: t.subtotal, Tax: t.tax, Total: t.subtotal + t.tax,
	}
	for i, item := range e.Edges.Items {
		out.Items[i] = QuoteItemOut{
			Name: item.Name, Spec: item.Spec, Pricing: item.Pricing, WidthMM: item.WidthMm, HeightMM: item.HeightMm, LengthMM: item.LengthMm,
			WeightGrams: item.WeightGrams, MinCaiHundredths: item.MinCaiHundredths, CaiHundredths: t.lines[i].cai, PieceCents: t.lines[i].piece, Unit: item.Unit,
			QuantityHundredths: item.QuantityHundredths, UnitPriceCents: item.UnitPriceCents, Amount: t.lines[i].amount,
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

func decimal(value, unit int) string {
	return strconv.FormatFloat(float64(value)/float64(unit), 'f', -1, 64)
}

func sizeText(item QuoteItemOut) string {
	switch item.Pricing {
	case Area:
		return fmt.Sprintf("%d × %d 公厘", item.WidthMM, item.HeightMM)
	case Length:
		return fmt.Sprintf("%d 公厘", item.LengthMM)
	case Weight:
		return decimal(item.WeightGrams, 1000) + " 公斤"
	}
	return ""
}

func minCaiText(hundredths int) string {
	if hundredths == 0 {
		return ""
	}
	return decimal(hundredths, 100)
}

func rateLabel(pricing Pricing) string {
	if pricing == Count {
		return "單價"
	}
	return "計價"
}

func auditFields(q QuoteOut) []document.Field {
	tax := "未稅"
	if q.TaxIncluded {
		tax = "含稅"
	}
	return []document.Field{
		{Name: "狀態", Value: q.StatusLabel}, {Name: "作廢原因", Value: q.CancelReason},
		{Name: "客戶", Value: q.CustomerName}, {Name: "報價日", Value: q.QuoteDate}, {Name: "有效期", Value: q.ValidUntil},
		{Name: "交期", Value: q.Delivery}, {Name: "付款條件", Value: q.PaymentTerms}, {Name: "備註", Value: q.Note}, {Name: "單價含稅", Value: tax},
	}
}

func auditItems(q QuoteOut) []document.Item {
	out := make([]document.Item, len(q.Items))
	for i, item := range q.Items {
		size, quantity, rate := sizeText(item), decimal(item.QuantityHundredths, 100), decimal(item.UnitPriceCents, 100)
		detail := size
		if detail == "" {
			detail = item.Spec
		}
		out[i] = document.Item{
			Name: item.Name, Detail: detail,
			Summary: strings.TrimPrefix(fmt.Sprintf("%s，%s，%s %s", strings.TrimSpace(item.Spec+" "+size), strings.TrimSpace(quantity+" "+item.Unit), rateLabel(item.Pricing), rate), "，"),
			Keys: []string{
				fmt.Sprintf("%q", []string{item.Name, item.Spec, size}),
				fmt.Sprintf("%q", []string{item.Name, item.Spec}),
				item.Name,
			},
			Fields: []document.Field{
				{Name: "品名", Value: item.Name},
				{Name: "規格", Value: item.Spec},
				{Name: "計價方式", Value: pricingLabel(item.Pricing)},
				{Name: "尺寸", Value: size},
				{Name: "最低才數", Value: minCaiText(item.MinCaiHundredths)},
				{Name: "單位", Value: item.Unit},
				{Name: "數量", Value: quantity},
				{Name: rateLabel(item.Pricing), Value: rate},
			},
		}
	}
	return out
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
	Printed      bool   `json:"printed" doc:"印過的草稿不能刪，只能作廢"`
	Total        int    `json:"total"`
}

func toQuoteRow(q QuoteOut) QuoteRow {
	text := q.Items[0].Name
	if len(q.Items) > 1 {
		text = fmt.Sprintf("%s 等 %d 項", text, len(q.Items))
	}
	return QuoteRow{
		ID: q.ID, Number: q.Number, CustomerName: q.CustomerName, StaffName: q.StaffName, QuoteDate: q.QuoteDate,
		Status: q.Status, StatusLabel: q.StatusLabel, ItemsText: text, Printed: q.Printed, Total: q.Total,
	}
}

type QuoteItemBody struct {
	Name               string  `json:"name" maxLength:"100"`
	Spec               string  `json:"spec" maxLength:"200"`
	Pricing            Pricing `json:"pricing" enum:"COUNT,AREA,LENGTH,WEIGHT" doc:"數量（COUNT）、才（AREA）、長度（LENGTH，每公尺）、重量（WEIGHT，每公斤）"`
	WidthMM            int     `json:"width_mm" minimum:"0" maximum:"20000" doc:"照才算的要填"`
	HeightMM           int     `json:"height_mm" minimum:"0" maximum:"20000" doc:"照才算的要填"`
	LengthMM           int     `json:"length_mm" minimum:"0" maximum:"100000" doc:"照長度算的要填"`
	WeightGrams        int     `json:"weight_grams" minimum:"0" maximum:"100000000" doc:"單件重量，照重量算的要填"`
	MinCaiHundredths   int     `json:"min_cai_hundredths" minimum:"0" maximum:"1000000" doc:"最低才數乘 100；0 是沒有最低"`
	Unit               string  `json:"unit" maxLength:"10" doc:"例：個、組、片"`
	QuantityHundredths int     `json:"quantity_hundredths" minimum:"1" maximum:"100000000" doc:"數量乘 100：2.5 填 250"`
	UnitPriceCents     int     `json:"unit_price_cents" minimum:"0" maximum:"1000000000" doc:"單位是分；照計價方式是每件、每才、每公尺或每公斤"`
	ItemID             int     `json:"item_id" minimum:"0" doc:"對到哪個品項；0 是直接打的"`
}

type QuoteBody struct {
	CustomerID   int             `json:"customer_id"`
	QuoteDate    string          `json:"quote_date" doc:"YYYY-MM-DD"`
	ValidUntil   string          `json:"valid_until" doc:"YYYY-MM-DD，可以空著"`
	Delivery     string          `json:"delivery" maxLength:"100"`
	PaymentTerms string          `json:"payment_terms" maxLength:"100"`
	Note         string          `json:"note" maxLength:"500" doc:"印在報價單上"`
	TaxIncluded  bool            `json:"tax_included"`
	Items        []QuoteItemBody `json:"items" maxItems:"100"`
}

type LastPriceOut struct {
	ItemID             int     `json:"item_id"`
	Pricing            Pricing `json:"pricing"`
	UnitPriceCents     int     `json:"unit_price_cents" doc:"單位是分"`
	TaxIncluded        bool    `json:"tax_included"`
	QuantityHundredths int     `json:"quantity_hundredths" doc:"數量乘 100"`
	Unit               string  `json:"unit"`
	QuoteDate          string  `json:"quote_date"`
}

type lastPriceRow struct {
	ItemID             int       `db:"item_id"`
	Pricing            Pricing   `db:"pricing"`
	UnitPriceCents     int       `db:"unit_price_cents"`
	TaxIncluded        bool      `db:"tax_included"`
	QuantityHundredths int       `db:"quantity_hundredths"`
	Unit               string    `db:"unit"`
	QuoteDate          time.Time `db:"quote_date"`
}

func toLastPriceOut(row lastPriceRow) LastPriceOut {
	return LastPriceOut{
		ItemID: row.ItemID, Pricing: row.Pricing, UnitPriceCents: row.UnitPriceCents, TaxIncluded: row.TaxIncluded,
		QuantityHundredths: row.QuantityHundredths, Unit: row.Unit, QuoteDate: row.QuoteDate.Format(dateFormat),
	}
}

type LastPriceInput struct {
	CustomerID int   `query:"customer_id" required:"true"`
	ItemIDs    []int `query:"item_ids" required:"true" maxItems:"100" doc:"用逗號隔開"`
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
	Status     string `query:"status" enum:"ACTIVE,ALL,DRAFT,SENT,WON,LOST,CANCELLED" default:"ACTIVE" doc:"ACTIVE 是作廢以外的全部，ALL 連作廢的也列"`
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

package document

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

const DateFormat = "2006-01-02"

func DateText(value *time.Time) string {
	if value == nil {
		return ""
	}
	return value.Format(DateFormat)
}

func Decimal(value, unit int) string {
	return strconv.FormatFloat(float64(value)/float64(unit), 'f', -1, 64)
}

func TaxLabel(included bool) string {
	if included {
		return "含稅"
	}
	return "未稅"
}

type DocType string

const (
	Quote           DocType = "QUOTE"
	SalesOrder      DocType = "SALES_ORDER"
	SalesOrderDraft DocType = "SALES_ORDER_DRAFT"
	DeliveryNote    DocType = "DELIVERY_NOTE"
	Receipt         DocType = "RECEIPT"
)

type Action string

const (
	Created   Action = "CREATE"
	Updated   Action = "UPDATE"
	Deleted   Action = "DELETE"
	Moved     Action = "STATUS"
	Cancelled Action = "CANCEL"
	Printed   Action = "PRINT"
)

func actionLabel(docType DocType, action Action) string {
	switch action {
	case Created:
		return "新增"
	case Updated:
		return "修改"
	case Deleted:
		return "刪除"
	case Moved:
		return "變更狀態"
	case Cancelled:
		if docType == SalesOrder {
			return "取消"
		}
		return "作廢"
	}
	return string(action)
}

type Field struct {
	Name  string
	Value string
}

type Item struct {
	Name    string
	Detail  string
	Summary string
	Keys    []string
	Fields  []Field
}

type Kind string

const (
	Edited  Kind = "EDIT"
	Added   Kind = "ADD"
	Removed Kind = "REMOVE"
)

type Change struct {
	Kind   Kind   `json:"kind" doc:"EDIT 改了一欄；ADD 新增一個品項；REMOVE 刪除一個品項"`
	Item   string `json:"item" doc:"哪個品項；空的是單據本身的欄位"`
	Field  string `json:"field"`
	Before string `json:"before"`
	After  string `json:"after"`
}

type LogOut struct {
	ID          int       `json:"id"`
	Time        time.Time `json:"time"`
	Action      Action    `json:"action"`
	ActionLabel string    `json:"action_label"`
	StaffName   string    `json:"staff_name"`
	Changes     []Change  `json:"changes"`
	Total       *int      `json:"total" doc:"做完之後的總計，單位是元；沒記到的是 null"`
	TotalBefore *int      `json:"total_before" doc:"上一筆紀錄的總計；沒有的是 null"`
	Comparable  bool      `json:"comparable" doc:"有存完整內容，可以拿來比對"`
}

type logRow struct {
	ID         int       `db:"id"`
	Time       time.Time `db:"create_time"`
	Action     Action    `db:"action"`
	StaffName  string    `db:"staff_name"`
	Changes    []byte    `db:"changes"`
	Total      *int      `db:"total"`
	Before     *int      `db:"total_before"`
	Comparable bool      `db:"comparable"`
}

type Version struct {
	ID        int       `db:"id"`
	Time      time.Time `db:"create_time"`
	StaffName string    `db:"staff_name"`
	Snapshot  []byte    `db:"snapshot"`
}

type Pair struct {
	Before int `json:"before" doc:"舊版的第幾個品項，從 0 開始；-1 是新增的"`
	After  int `json:"after" doc:"新版的第幾個品項，從 0 開始；-1 是刪除的"`
}

type Pricing string

const (
	Count  Pricing = "COUNT"
	Area   Pricing = "AREA"
	Length Pricing = "LENGTH"
	Weight Pricing = "WEIGHT"
)

func PricingLabel(pricing Pricing) string {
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

type LineBody struct {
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

type LineOut struct {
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

func sizeText(item LineOut) string {
	switch item.Pricing {
	case Area:
		return fmt.Sprintf("%d × %d 公厘", item.WidthMM, item.HeightMM)
	case Length:
		return fmt.Sprintf("%d 公厘", item.LengthMM)
	case Weight:
		return Decimal(item.WeightGrams, 1000) + " 公斤"
	}
	return ""
}

func minCaiText(hundredths int) string {
	if hundredths == 0 {
		return ""
	}
	return Decimal(hundredths, 100)
}

func rateLabel(pricing Pricing) string {
	if pricing == Count {
		return "單價"
	}
	return "計價"
}

func LineItems(lines []LineOut) []Item {
	out := make([]Item, len(lines))
	for i, item := range lines {
		size, quantity, rate := sizeText(item), Decimal(item.QuantityHundredths, 100), Decimal(item.UnitPriceCents, 100)
		detail := size
		if detail == "" {
			detail = item.Spec
		}
		out[i] = Item{
			Name: item.Name, Detail: detail,
			Summary: strings.TrimPrefix(fmt.Sprintf("%s，%s，%s %s", strings.TrimSpace(item.Spec+" "+size), strings.TrimSpace(quantity+" "+item.Unit), rateLabel(item.Pricing), rate), "，"),
			Keys: []string{
				fmt.Sprintf("%q", []string{item.Name, item.Spec, size}),
				fmt.Sprintf("%q", []string{item.Name, item.Spec}),
				item.Name,
			},
			Fields: []Field{
				{Name: "品名", Value: item.Name},
				{Name: "規格", Value: item.Spec},
				{Name: "計價方式", Value: PricingLabel(item.Pricing)},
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

func LinesText(lines []LineOut) string {
	if len(lines) == 1 {
		return lines[0].Name
	}
	return fmt.Sprintf("%s 等 %d 項", lines[0].Name, len(lines))
}

type closedRow struct {
	ClosedThrough *time.Time `db:"closed_through"`
}

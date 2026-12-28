package item

import (
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entitem "lean-backend/db/gen/item"
)

type Pricing = entitem.Pricing

const (
	Count  = entitem.PricingCOUNT
	Area   = entitem.PricingAREA
	Length = entitem.PricingLENGTH
	Weight = entitem.PricingWEIGHT
)

type ItemOut struct {
	ID               int     `json:"id"`
	Code             string  `json:"code"`
	Name             string  `json:"name"`
	Spec             string  `json:"spec"`
	Category         string  `json:"category"`
	Pricing          Pricing `json:"pricing"`
	MinCaiHundredths int     `json:"min_cai_hundredths" doc:"最低才數乘 100；0 是沒有最低"`
	Unit             string  `json:"unit"`
	UnitPriceCents   int     `json:"unit_price_cents" doc:"未稅，單位是分；0 是沒填"`
	Active           bool    `json:"active" doc:"false 是停用：報價單上選不到"`
}

func toItemOut(e *gen.Item) ItemOut {
	return ItemOut{
		ID: e.ID, Code: e.Code, Name: e.Name, Spec: e.Spec, Category: e.Category,
		Pricing: e.Pricing, MinCaiHundredths: e.MinCaiHundredths, Unit: e.Unit,
		UnitPriceCents: e.UnitPriceCents, Active: e.Active,
	}
}

type ItemBody struct {
	Code             string  `json:"code" maxLength:"50" doc:"可以空著；有填的不能重複"`
	Name             string  `json:"name" maxLength:"100"`
	Spec             string  `json:"spec" maxLength:"200"`
	Category         string  `json:"category" maxLength:"50" doc:"自己取名，可以空著"`
	Pricing          Pricing `json:"pricing" enum:"COUNT,AREA,LENGTH,WEIGHT" doc:"數量（COUNT）、才（AREA）、長度（LENGTH，每公尺）、重量（WEIGHT，每公斤）"`
	MinCaiHundredths int     `json:"min_cai_hundredths" minimum:"0" maximum:"1000000" doc:"最低才數乘 100，計價方式是才的才有；0 是沒有最低"`
	Unit             string  `json:"unit" maxLength:"10" doc:"例：個、組、片"`
	UnitPriceCents   int     `json:"unit_price_cents" minimum:"0" maximum:"1000000000" doc:"未稅，單位是分；0 是沒填"`
}

type ListInput struct {
	page.Params
	Status   string `query:"status" enum:"active,inactive,all" default:"active" doc:"使用中（active）、停用（inactive）、全部（all）"`
	Category string `query:"category" doc:"只看這個分類"`
}

type CategoriesOutput struct {
	Body []string
}

type ListOutput struct {
	Body *page.Result[ItemOut]
}

type CreateInput struct {
	Body ItemBody
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body ItemBody
}

type IDInput struct {
	ID int `path:"id"`
}

type ItemOutput struct {
	Body ItemOut
}

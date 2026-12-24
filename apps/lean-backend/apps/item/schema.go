package item

import (
	"lean-backend/core/page"
	"lean-backend/db/gen"
)

type ItemOut struct {
	ID         int    `json:"id"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	DrawingNo  string `json:"drawing_no"`
	DrawingRev string `json:"drawing_rev"`
	Material   string `json:"material"`
	Unit       string `json:"unit"`
	Active     bool   `json:"active" doc:"false 是停用：報價單上選不到"`
}

func toItemOut(e *gen.Item) ItemOut {
	return ItemOut{
		ID: e.ID, Code: e.Code, Name: e.Name, DrawingNo: e.DrawingNo, DrawingRev: e.DrawingRev,
		Material: e.Material, Unit: e.Unit, Active: e.Active,
	}
}

type ItemBody struct {
	Code       string `json:"code" maxLength:"50" doc:"可以空著；有填的不能重複"`
	Name       string `json:"name" maxLength:"100"`
	DrawingNo  string `json:"drawing_no" maxLength:"50"`
	DrawingRev string `json:"drawing_rev" maxLength:"20"`
	Material   string `json:"material" maxLength:"100"`
	Unit       string `json:"unit" maxLength:"10" doc:"例：個、組、片"`
}

type ListInput struct {
	page.Params
	Status string `query:"status" enum:"active,inactive,all" default:"active" doc:"使用中（active）、停用（inactive）、全部（all）"`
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

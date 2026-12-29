package production

import (
	"time"

	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
	"lean-backend/core/page"
	"lean-backend/db/gen"
)

type StationOut struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Active bool   `json:"active" doc:"false 是停用：訂單上選不到"`
}

func toStationOut(e *gen.WorkStation) StationOut {
	return StationOut{ID: e.ID, Name: e.Name, Active: e.Active}
}

type ProductionItemOut struct {
	SalesOrderItemID   int              `json:"sales_order_item_id"`
	Name               string           `json:"name"`
	Spec               string           `json:"spec"`
	Pricing            document.Pricing `json:"pricing"`
	WidthMM            int              `json:"width_mm"`
	HeightMM           int              `json:"height_mm"`
	LengthMM           int              `json:"length_mm"`
	WeightGrams        int              `json:"weight_grams"`
	Unit               string           `json:"unit"`
	QuantityHundredths int              `json:"quantity_hundredths" doc:"數量乘 100"`
	DueDate            string           `json:"due_date"`
}

func toItemOut(e *gen.SalesOrderItem) ProductionItemOut {
	return ProductionItemOut{
		SalesOrderItemID: e.ID, Name: e.Name, Spec: e.Spec, Pricing: document.Pricing(e.Pricing), WidthMM: e.WidthMm, HeightMM: e.HeightMm, LengthMM: e.LengthMm,
		WeightGrams: e.WeightGrams, Unit: e.Unit, QuantityHundredths: e.QuantityHundredths, DueDate: document.DateText(e.DueDate),
	}
}

type StationProgress struct {
	WorkStationID int        `json:"work_station_id"`
	StationName   string     `json:"station_name"`
	Finished      bool       `json:"finished" doc:"做完了"`
	StaffName     string     `json:"staff_name" doc:"誰按完成的；還沒做完是空的"`
	FinishTime    *time.Time `json:"finish_time" doc:"什麼時候做完的；還沒做完是 null"`
}

func toStationProgress(e *gen.ProductionStep) StationProgress {
	out := StationProgress{WorkStationID: e.WorkStationID, StationName: e.Edges.WorkStation.Name, Finished: e.FinishTime != nil, FinishTime: e.FinishTime}
	if e.Edges.Staff != nil {
		out.StaffName = e.Edges.Staff.DisplayName
	}
	return out
}

type ProductionRow struct {
	ID              int                   `json:"id" doc:"訂單的 id"`
	Number          string                `json:"number"`
	CustomerName    string                `json:"customer_name"`
	StaffName       string                `json:"staff_name"`
	ItemsText       string                `json:"items_text"`
	DueDate         string                `json:"due_date" doc:"還沒出完的品項裡最早的交期"`
	Overdue         bool                  `json:"overdue"`
	Production      salesorder.Production `json:"production" enum:"NONE,MAKING,READY"`
	ProductionLabel string                `json:"production_label"`
	Stations        []StationProgress     `json:"stations"`
}

func toProductionRow(e *gen.SalesOrder, r salesorder.SalesOrderRow, stations []StationProgress) ProductionRow {
	return ProductionRow{
		ID: e.ID, Number: r.Number, CustomerName: r.CustomerName, StaffName: r.StaffName, ItemsText: r.ItemsText, DueDate: r.DueDate, Overdue: r.Overdue,
		Production: r.Production, ProductionLabel: r.ProductionLabel, Stations: stations,
	}
}

type ProductionOut struct {
	ProductionRow
	Editable bool                `json:"editable" doc:"還沒出完：可以開始生產"`
	Items    []ProductionItemOut `json:"items"`
}

type StationWaiting struct {
	ID      int    `json:"id" db:"id"`
	Name    string `json:"name" db:"name"`
	Waiting int    `json:"waiting" db:"waiting" doc:"還有幾張訂單在這一站沒做完"`
}

type Progress struct {
	Making        int `json:"making" db:"making" doc:"生產中的訂單有幾張"`
	FinishedToday int `json:"finished_today" db:"finished_today" doc:"今天全部做完的訂單有幾張"`
	FinishRate    int `json:"finish_rate" db:"-" doc:"今天的完成率（百分比）：今天做完 ÷（今天做完 + 生產中）"`
}

type ProductionList struct {
	*page.Result[ProductionRow]
	Progress Progress         `json:"progress"`
	Stations []StationWaiting `json:"stations" doc:"使用中的站，加上停用了但還有訂單要經過的"`
	Counts   map[string]int   `json:"counts" doc:"每種狀態各幾張"`
}

type openOrder struct {
	ID         int                   `db:"id"`
	Production salesorder.Production `db:"production"`
}

type StationsInput struct {
	Status string `query:"status" enum:"active,all" default:"active" doc:"使用中（active）、連停用的一起（all）"`
}

type StationsOutput struct {
	Body []StationOut
}

type StationBody struct {
	Name string `json:"name" maxLength:"20"`
}

type StationCreateInput struct {
	Body StationBody
}

type StationUpdateInput struct {
	ID   int `path:"id"`
	Body StationBody
}

type StationIDInput struct {
	ID int `path:"id"`
}

type StationSortInput struct {
	Body struct {
		IDs []int `json:"ids" doc:"使用中的站，照新的順序"`
	}
}

type StationOutput struct {
	Body StationOut
}

type ProductionListInput struct {
	page.Params
	Status        string `query:"status" enum:"ALL,NONE,MAKING,READY" default:"ALL" doc:"未開始（NONE）、生產中（MAKING）、可出貨（READY）、全部（ALL）"`
	WorkStationID int    `query:"work_station_id" doc:"只看這一站還沒做完的"`
}

type ProductionListOutput struct {
	Body *ProductionList
}

type ProductionIDInput struct {
	ID int `path:"id" doc:"訂單的 id"`
}

type StationWorkInput struct {
	ID        int `path:"id" doc:"訂單的 id"`
	StationID int `path:"station_id"`
}

type LastStationsInput struct {
	CustomerID int `query:"customer_id" doc:"這個客戶上一張訂單勾的站"`
}

type ProductionOutput struct {
	Body ProductionOut
}

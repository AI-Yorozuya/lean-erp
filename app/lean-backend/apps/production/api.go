package production

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/web"
)

type Logins struct {
	Boss  web.Auth
	Sales web.Auth
	Floor web.Auth
}

type handlers struct {
	svc    *Service
	logins Logins
}

func App(svc *Service, logins Logins) app.App {
	h := &handlers{svc: svc, logins: logins}
	return app.App{Name: "production", Routes: h.routes, Seed: svc.Seed}
}

func (h *handlers) routes(api huma.API) {
	floor := web.Group(api, "", h.logins.Floor)
	huma.Get(floor, "/work-stations", h.stations)
	huma.Get(floor, "/production-orders", h.list)
	huma.Get(floor, "/production-orders/{id}", h.get)
	huma.Post(floor, "/production-orders/{id}/stations/{station_id}/finish", h.finishStation)
	huma.Post(floor, "/production-orders/{id}/stations/{station_id}/undo", h.undoStation)

	sales := web.Group(api, "", h.logins.Sales)
	huma.Get(sales, "/work-stations/last", h.lastStations)
	huma.Post(sales, "/production-orders/{id}/start", h.start)

	boss := web.Group(api, "", h.logins.Boss)
	huma.Post(boss, "/work-stations", h.createStation)
	huma.Put(boss, "/work-stations/order", h.sortStations)
	huma.Put(boss, "/work-stations/{id}", h.renameStation)
	huma.Post(boss, "/work-stations/{id}/deactivate", h.deactivateStation)
	huma.Post(boss, "/work-stations/{id}/activate", h.activateStation)
}

// 功能：設定站別
func (h *handlers) stations(ctx context.Context, in *StationsInput) (*StationsOutput, error) {
	return stationsOutput(h.svc.Stations(ctx, in.Status == "all"))
}

// 功能：設定站別
func (h *handlers) createStation(ctx context.Context, in *StationCreateInput) (*StationOutput, error) {
	return stationResponse(h.svc.CreateStation(ctx, StationParams{Name: in.Body.Name}))
}

// 功能：設定站別
func (h *handlers) renameStation(ctx context.Context, in *StationUpdateInput) (*StationOutput, error) {
	return stationResponse(h.svc.RenameStation(ctx, StationParams{ID: in.ID, Name: in.Body.Name}))
}

// 功能：設定站別
func (h *handlers) sortStations(ctx context.Context, in *StationSortInput) (*StationsOutput, error) {
	return stationsOutput(h.svc.SortStations(ctx, in.Body.IDs))
}

// 功能：設定站別
func (h *handlers) deactivateStation(ctx context.Context, in *StationIDInput) (*StationOutput, error) {
	return stationResponse(h.svc.SetStationActive(ctx, SetStationActiveParams{ID: in.ID, Active: false}))
}

// 功能：設定站別
func (h *handlers) activateStation(ctx context.Context, in *StationIDInput) (*StationOutput, error) {
	return stationResponse(h.svc.SetStationActive(ctx, SetStationActiveParams{ID: in.ID, Active: true}))
}

// 功能：查看生產進度
func (h *handlers) list(ctx context.Context, in *ProductionListInput) (*ProductionListOutput, error) {
	found, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, WorkStationID: in.WorkStationID})
	if err != nil {
		return nil, err
	}
	return &ProductionListOutput{Body: found}, nil
}

// 功能：查看生產進度
func (h *handlers) get(ctx context.Context, in *ProductionIDInput) (*ProductionOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：開始生產
func (h *handlers) start(ctx context.Context, in *ProductionIDInput) (*ProductionOutput, error) {
	return output(h.svc.Start(ctx, StartParams{OrderID: in.ID, ByID: auth.ID(ctx, staff.Kind)}))
}

// 功能：開始生產
func (h *handlers) lastStations(ctx context.Context, in *LastStationsInput) (*StationsOutput, error) {
	return stationsOutput(h.svc.LastStations(ctx, in.CustomerID))
}

// 功能：報工
func (h *handlers) finishStation(ctx context.Context, in *StationWorkInput) (*ProductionOutput, error) {
	return output(h.svc.FinishStation(ctx, StationWorkParams{OrderID: in.ID, WorkStationID: in.StationID, ByID: auth.ID(ctx, staff.Kind)}))
}

// 功能：報工
func (h *handlers) undoStation(ctx context.Context, in *StationWorkInput) (*ProductionOutput, error) {
	return output(h.svc.UndoStation(ctx, StationWorkParams{OrderID: in.ID, WorkStationID: in.StationID, ByID: auth.ID(ctx, staff.Kind)}))
}

func output(found *ProductionOut, err error) (*ProductionOutput, error) {
	if err != nil {
		return nil, err
	}
	return &ProductionOutput{Body: *found}, nil
}

func stationResponse(saved *StationOut, err error) (*StationOutput, error) {
	if err != nil {
		return nil, err
	}
	return &StationOutput{Body: *saved}, nil
}

func stationsOutput(found []StationOut, err error) (*StationsOutput, error) {
	if err != nil {
		return nil, err
	}
	return &StationsOutput{Body: found}, nil
}

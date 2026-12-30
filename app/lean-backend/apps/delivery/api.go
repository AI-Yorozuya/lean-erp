package delivery

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/web"
)

type handlers struct {
	svc   *Service
	login web.Auth
}

func App(svc *Service, login web.Auth) app.App {
	h := &handlers{svc: svc, login: login}
	return app.App{Name: "delivery", Routes: h.routes}
}

func (h *handlers) routes(api huma.API) {
	sales := web.Group(api, "", h.login)
	huma.Get(sales, "/delivery-notes", h.list)
	huma.Post(sales, "/delivery-notes", h.create)
	huma.Post(sales, "/delivery-notes/ship-all", h.shipAll)
	huma.Get(sales, "/delivery-notes/blank", h.blank)
	huma.Get(sales, "/delivery-notes/{id}", h.get)
	huma.Put(sales, "/delivery-notes/{id}", h.update)
	huma.Get(sales, "/delivery-notes/{id}/paper", h.paper)
	huma.Get(sales, "/delivery-notes/{id}/history", h.history)
	huma.Get(sales, "/delivery-notes/{id}/compare", h.compare)
	huma.Post(sales, "/delivery-notes/{id}/cancel", h.cancel)
}

// 功能：建立銷貨單
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	found, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, CustomerID: in.CustomerID, SalesOrderID: in.SalesOrderID})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: found}, nil
}

// 功能：建立銷貨單
func (h *handlers) create(ctx context.Context, in *CreateInput) (*NoteOutput, error) {
	return output(h.svc.Create(ctx, CreateParams{SalesOrderID: in.Body.SalesOrderID, ByID: auth.ID(ctx, staff.Kind), NoteBody: in.Body.NoteBody}))
}

// 功能：建立銷貨單
func (h *handlers) shipAll(ctx context.Context, in *ShipAllInput) (*NoteOutput, error) {
	return output(h.svc.ShipAll(ctx, ShipAllParams{SalesOrderID: in.Body.SalesOrderID, ByID: auth.ID(ctx, staff.Kind), ShipDate: in.Body.ShipDate}))
}

// 功能：建立銷貨單
func (h *handlers) blank(ctx context.Context, in *BlankInput) (*BlankOutput, error) {
	found, err := h.svc.Blank(ctx, in.SalesOrderID)
	if err != nil {
		return nil, err
	}
	return &BlankOutput{Body: *found}, nil
}

// 功能：建立銷貨單
func (h *handlers) get(ctx context.Context, in *IDInput) (*NoteOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：建立銷貨單
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*NoteOutput, error) {
	return output(h.svc.Update(ctx, UpdateParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), NoteBody: in.Body}))
}

// 功能：列印銷貨單
func (h *handlers) paper(ctx context.Context, in *IDInput) (*PaperOutput, error) {
	found, err := h.svc.Paper(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return &PaperOutput{Body: *found}, nil
}

// 功能：建立銷貨單
func (h *handlers) history(ctx context.Context, in *IDInput) (*HistoryOutput, error) {
	logs, err := h.svc.History(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return &HistoryOutput{Body: logs}, nil
}

// 功能：建立銷貨單
func (h *handlers) compare(ctx context.Context, in *CompareInput) (*CompareOutput, error) {
	found, err := h.svc.Compare(ctx, CompareParams{ID: in.ID, LogIDs: [2]int{in.A, in.B}})
	if err != nil {
		return nil, err
	}
	return &CompareOutput{Body: *found}, nil
}

// 功能：建立銷貨單
func (h *handlers) cancel(ctx context.Context, in *CancelInput) (*NoteOutput, error) {
	return output(h.svc.Cancel(ctx, CancelParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), Reason: in.Body.Reason}))
}

func output(found *NoteOut, err error) (*NoteOutput, error) {
	if err != nil {
		return nil, err
	}
	return &NoteOutput{Body: *found}, nil
}

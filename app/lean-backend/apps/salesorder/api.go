package salesorder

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
	return app.App{Name: "salesorder", Routes: h.routes}
}

func (h *handlers) routes(api huma.API) {
	sales := web.Group(api, "", h.login)
	huma.Get(sales, "/sales-orders", h.list)
	huma.Post(sales, "/sales-orders", h.create)
	huma.Post(sales, "/sales-orders/from-quote", h.convert)
	huma.Get(sales, "/sales-orders/{id}", h.get)
	huma.Put(sales, "/sales-orders/{id}", h.update)
	huma.Delete(sales, "/sales-orders/{id}", h.delete)
	huma.Get(sales, "/sales-orders/{id}/history", h.history)
	huma.Get(sales, "/sales-orders/{id}/compare", h.compare)
	huma.Post(sales, "/sales-orders/{id}/confirm", h.confirm)
	huma.Post(sales, "/sales-orders/{id}/adjust", h.adjust)
	huma.Post(sales, "/sales-orders/{id}/cancel", h.cancel)
}

// 功能：建立訂單
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, CustomerID: in.CustomerID, QuoteID: in.QuoteID})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：建立訂單
func (h *handlers) create(ctx context.Context, in *CreateInput) (*SalesOrderOutput, error) {
	return output(h.svc.Create(ctx, SaveParams{ByID: auth.ID(ctx, staff.Kind), SalesOrderBody: in.Body}))
}

// 功能：建立訂單
func (h *handlers) convert(ctx context.Context, in *ConvertInput) (*SalesOrderOutput, error) {
	return output(h.svc.Convert(ctx, ConvertParams{QuoteID: in.Body.QuoteID, ByID: auth.ID(ctx, staff.Kind), Again: in.Body.Again}))
}

// 功能：建立訂單
func (h *handlers) get(ctx context.Context, in *IDInput) (*SalesOrderOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：建立訂單
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*SalesOrderOutput, error) {
	return output(h.svc.Update(ctx, SaveParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), SalesOrderBody: in.Body}))
}

// 功能：建立訂單
func (h *handlers) delete(ctx context.Context, in *IDInput) (*struct{}, error) {
	return nil, h.svc.Delete(ctx, DeleteParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind)})
}

// 功能：建立訂單
func (h *handlers) history(ctx context.Context, in *IDInput) (*HistoryOutput, error) {
	found, err := h.svc.History(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return &HistoryOutput{Body: found}, nil
}

// 功能：建立訂單
func (h *handlers) compare(ctx context.Context, in *CompareInput) (*CompareOutput, error) {
	found, err := h.svc.Compare(ctx, CompareParams{ID: in.ID, LogIDs: [2]int{in.A, in.B}})
	if err != nil {
		return nil, err
	}
	return &CompareOutput{Body: *found}, nil
}

// 功能：建立訂單
func (h *handlers) confirm(ctx context.Context, in *IDInput) (*SalesOrderOutput, error) {
	return output(h.svc.Confirm(ctx, ConfirmParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind)}))
}

// 功能：建立訂單
func (h *handlers) adjust(ctx context.Context, in *AdjustInput) (*SalesOrderOutput, error) {
	return output(h.svc.Adjust(ctx, AdjustParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), Items: in.Body.Items, WorkStationIDs: in.Body.WorkStationIDs}))
}

// 功能：建立訂單
func (h *handlers) cancel(ctx context.Context, in *CancelInput) (*SalesOrderOutput, error) {
	return output(h.svc.Cancel(ctx, CancelParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), Reason: in.Body.Reason}))
}

func output(found *SalesOrderOut, err error) (*SalesOrderOutput, error) {
	if err != nil {
		return nil, err
	}
	return &SalesOrderOutput{Body: *found}, nil
}

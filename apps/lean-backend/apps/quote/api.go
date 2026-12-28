package quote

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
	return app.App{Name: "quote", Routes: h.routes}
}

func (h *handlers) routes(api huma.API) {
	sales := web.Group(api, "", h.login)
	huma.Get(sales, "/quotes", h.list)
	huma.Post(sales, "/quotes", h.create)
	huma.Get(sales, "/quotes/last-prices", h.lastPrices)
	huma.Get(sales, "/quotes/settings", h.settings)
	huma.Get(sales, "/quotes/{id}", h.get)
	huma.Put(sales, "/quotes/{id}", h.update)
	huma.Delete(sales, "/quotes/{id}", h.delete)
	huma.Get(sales, "/quotes/{id}/history", h.history)
	huma.Get(sales, "/quotes/{id}/compare", h.compare)
	huma.Post(sales, "/quotes/{id}/send", h.send)
	huma.Post(sales, "/quotes/{id}/win", h.win)
	huma.Post(sales, "/quotes/{id}/lose", h.lose)
	huma.Post(sales, "/quotes/{id}/cancel", h.cancel)
	huma.Post(sales, "/quotes/{id}/print", h.print)
}

// 功能：建立報價單
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, CustomerID: in.CustomerID})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：建立報價單
func (h *handlers) lastPrices(ctx context.Context, in *LastPriceInput) (*LastPriceOutput, error) {
	found, err := h.svc.LastPrices(ctx, LastPriceParams{CustomerID: in.CustomerID, ItemIDs: in.ItemIDs})
	if err != nil {
		return nil, err
	}
	return &LastPriceOutput{Body: found}, nil
}

// 功能：建立報價單
func (h *handlers) settings(ctx context.Context, _ *struct{}) (*SettingsOutput, error) {
	found, err := h.svc.Settings(ctx)
	if err != nil {
		return nil, err
	}
	return &SettingsOutput{Body: *found}, nil
}

// 功能：建立報價單
func (h *handlers) get(ctx context.Context, in *IDInput) (*QuoteOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：建立報價單
func (h *handlers) create(ctx context.Context, in *CreateInput) (*QuoteOutput, error) {
	return output(h.svc.Create(ctx, saveParams(ctx, 0, in.Body)))
}

// 功能：建立報價單
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*QuoteOutput, error) {
	return output(h.svc.Update(ctx, saveParams(ctx, in.ID, in.Body)))
}

// 功能：建立報價單
func (h *handlers) history(ctx context.Context, in *IDInput) (*HistoryOutput, error) {
	found, err := h.svc.History(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return &HistoryOutput{Body: found}, nil
}

// 功能：建立報價單
func (h *handlers) compare(ctx context.Context, in *CompareInput) (*CompareOutput, error) {
	found, err := h.svc.Compare(ctx, CompareParams{ID: in.ID, LogIDs: [2]int{in.A, in.B}})
	if err != nil {
		return nil, err
	}
	return &CompareOutput{Body: *found}, nil
}

// 功能：建立報價單
func (h *handlers) send(ctx context.Context, in *IDInput) (*QuoteOutput, error) {
	return output(h.svc.Move(ctx, MoveParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), To: Sent}))
}

// 功能：建立報價單
func (h *handlers) win(ctx context.Context, in *IDInput) (*QuoteOutput, error) {
	return output(h.svc.Move(ctx, MoveParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), To: Won}))
}

// 功能：建立報價單
func (h *handlers) lose(ctx context.Context, in *IDInput) (*QuoteOutput, error) {
	return output(h.svc.Move(ctx, MoveParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), To: Lost}))
}

// 功能：作廢報價單
func (h *handlers) cancel(ctx context.Context, in *CancelInput) (*QuoteOutput, error) {
	return output(h.svc.Cancel(ctx, CancelParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), Reason: in.Body.Reason}))
}

// 功能：作廢報價單
func (h *handlers) delete(ctx context.Context, in *IDInput) (*struct{}, error) {
	return nil, h.svc.Delete(ctx, DeleteParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind)})
}

// 功能：列印報價單
func (h *handlers) print(ctx context.Context, in *IDInput) (*PrintOutput, error) {
	printed, err := h.svc.Print(ctx, PrintParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind)})
	if err != nil {
		return nil, err
	}
	return &PrintOutput{Body: *printed}, nil
}

func output(found *QuoteOut, err error) (*QuoteOutput, error) {
	if err != nil {
		return nil, err
	}
	return &QuoteOutput{Body: *found}, nil
}

func saveParams(ctx context.Context, id int, b QuoteBody) SaveParams {
	out := SaveParams{
		ID: id, ByID: auth.ID(ctx, staff.Kind), CustomerID: b.CustomerID, QuoteDate: b.QuoteDate, ValidUntil: b.ValidUntil,
		Delivery: b.Delivery, PaymentTerms: b.PaymentTerms, Note: b.Note, TaxIncluded: b.TaxIncluded, Items: make([]QuoteItemParams, len(b.Items)),
	}
	for i, item := range b.Items {
		out.Items[i] = QuoteItemParams(item)
	}
	return out
}

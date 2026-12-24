package customer

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"lean-backend/core/app"
	"lean-backend/core/web"
)

type handlers struct {
	svc   *Service
	login web.Auth
}

func App(svc *Service, login web.Auth) app.App {
	h := &handlers{svc: svc, login: login}
	return app.App{Name: "customer", Routes: h.routes, Seed: svc.Seed}
}

func (h *handlers) routes(api huma.API) {
	sales := web.Group(api, "", h.login)
	huma.Get(sales, "/customers", h.list)
	huma.Post(sales, "/customers", h.create)
	huma.Put(sales, "/customers/{id}", h.update)
}

// 功能：管理客戶
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, in.Params)
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：管理客戶
func (h *handlers) create(ctx context.Context, in *CreateInput) (*CustomerOutput, error) {
	created, err := h.svc.Create(ctx, saveParams(0, in.Body))
	if err != nil {
		return nil, err
	}
	return &CustomerOutput{Body: *created}, nil
}

// 功能：管理客戶
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*CustomerOutput, error) {
	updated, err := h.svc.Update(ctx, saveParams(in.ID, in.Body))
	if err != nil {
		return nil, err
	}
	return &CustomerOutput{Body: *updated}, nil
}

func saveParams(id int, b CustomerBody) SaveParams {
	return SaveParams{ID: id, Name: b.Name, TaxID: b.TaxID, Contact: b.Contact, Phone: b.Phone, Source: b.Source}
}

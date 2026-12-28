package item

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
	return app.App{Name: "item", Routes: h.routes, Seed: svc.Seed}
}

func (h *handlers) routes(api huma.API) {
	sales := web.Group(api, "", h.login)
	huma.Get(sales, "/items", h.list)
	huma.Get(sales, "/items/categories", h.categories)
	huma.Post(sales, "/items", h.create)
	huma.Put(sales, "/items/{id}", h.update)
	huma.Post(sales, "/items/{id}/deactivate", h.deactivate)
	huma.Post(sales, "/items/{id}/activate", h.activate)
}

// 功能：管理品項
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, Category: in.Category})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：管理品項
func (h *handlers) categories(ctx context.Context, _ *struct{}) (*CategoriesOutput, error) {
	found, err := h.svc.Categories(ctx)
	if err != nil {
		return nil, err
	}
	return &CategoriesOutput{Body: found}, nil
}

// 功能：管理品項
func (h *handlers) create(ctx context.Context, in *CreateInput) (*ItemOutput, error) {
	return respond(h.svc.Create(ctx, saveParams(0, in.Body)))
}

// 功能：管理品項
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*ItemOutput, error) {
	return respond(h.svc.Update(ctx, saveParams(in.ID, in.Body)))
}

// 功能：管理品項
func (h *handlers) deactivate(ctx context.Context, in *IDInput) (*ItemOutput, error) {
	return respond(h.svc.SetActive(ctx, SetActiveParams{ID: in.ID, Active: false}))
}

// 功能：管理品項
func (h *handlers) activate(ctx context.Context, in *IDInput) (*ItemOutput, error) {
	return respond(h.svc.SetActive(ctx, SetActiveParams{ID: in.ID, Active: true}))
}

func respond(saved *ItemOut, err error) (*ItemOutput, error) {
	if err != nil {
		return nil, err
	}
	return &ItemOutput{Body: *saved}, nil
}

func saveParams(id int, b ItemBody) SaveParams {
	return SaveParams{
		ID: id, Code: b.Code, Name: b.Name, Spec: b.Spec, Category: b.Category,
		Pricing: b.Pricing, MinCaiHundredths: b.MinCaiHundredths, Unit: b.Unit, UnitPriceCents: b.UnitPriceCents,
	}
}

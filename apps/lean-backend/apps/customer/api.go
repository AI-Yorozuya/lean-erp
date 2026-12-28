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
	huma.Get(sales, "/customers/{id}", h.get)
	huma.Post(sales, "/customers", h.create)
	huma.Put(sales, "/customers/{id}", h.update)
	huma.Post(sales, "/customers/{id}/deactivate", h.deactivate)
	huma.Post(sales, "/customers/{id}/activate", h.activate)
}

// 功能：管理客戶
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：管理客戶
func (h *handlers) get(ctx context.Context, in *IDInput) (*CustomerOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：管理客戶
func (h *handlers) create(ctx context.Context, in *CreateInput) (*CustomerOutput, error) {
	return output(h.svc.Create(ctx, in.Body))
}

// 功能：管理客戶
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*CustomerOutput, error) {
	return output(h.svc.Update(ctx, UpdateParams{ID: in.ID, CustomerBody: in.Body}))
}

// 功能：管理客戶
func (h *handlers) deactivate(ctx context.Context, in *IDInput) (*CustomerOutput, error) {
	return output(h.svc.SetActive(ctx, SetActiveParams{ID: in.ID, Active: false}))
}

// 功能：管理客戶
func (h *handlers) activate(ctx context.Context, in *IDInput) (*CustomerOutput, error) {
	return output(h.svc.SetActive(ctx, SetActiveParams{ID: in.ID, Active: true}))
}

func output(found *CustomerOut, err error) (*CustomerOutput, error) {
	if err != nil {
		return nil, err
	}
	return &CustomerOutput{Body: *found}, nil
}

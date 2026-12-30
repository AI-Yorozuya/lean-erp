package company

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"lean-backend/core/app"
	"lean-backend/core/web"
)

type handlers struct {
	svc  *Service
	boss web.Auth
}

func App(svc *Service, boss web.Auth) app.App {
	h := &handlers{svc: svc, boss: boss}
	return app.App{Name: "company", Routes: h.routes, Seed: svc.Seed}
}

func (h *handlers) routes(api huma.API) {
	boss := web.Group(api, "", h.boss)
	huma.Get(boss, "/company-profile", h.get)
	huma.Put(boss, "/company-profile", h.save)
}

// 功能：設定公司資料
func (h *handlers) get(ctx context.Context, _ *struct{}) (*ProfileOutput, error) {
	found, err := h.svc.Get(ctx)
	if err != nil {
		return nil, err
	}
	return &ProfileOutput{Body: *found}, nil
}

// 功能：設定公司資料
func (h *handlers) save(ctx context.Context, in *SaveInput) (*ProfileOutput, error) {
	saved, err := h.svc.Save(ctx, SaveParams(in.Body))
	if err != nil {
		return nil, err
	}
	return &ProfileOutput{Body: *saved}, nil
}

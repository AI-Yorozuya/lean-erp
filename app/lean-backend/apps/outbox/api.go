package outbox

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
	return app.App{Name: "outbox", Routes: h.routes}
}

func (h *handlers) routes(api huma.API) {
	if !h.svc.RecordOnly {
		return
	}
	boss := web.Group(api, "", h.boss)
	huma.Get(boss, "/outbox", h.list)
}

func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	messages, err := h.svc.List(ctx, ListParams{To: in.To, System: in.System})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: messages}, nil
}

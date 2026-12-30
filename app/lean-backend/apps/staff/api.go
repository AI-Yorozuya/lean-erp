package staff

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	"github.com/spf13/cobra"

	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/web"
	"lean-backend/db/store"
)

const Kind = store.Staff

type handlers struct {
	svc    *Service
	tokens *auth.Tokens
}

func App(svc *Service, tokens *auth.Tokens) app.App {
	h := &handlers{svc: svc, tokens: tokens}
	return app.App{
		Name:     "staff",
		Routes:   h.routes,
		Seed:     svc.Seed,
		Commands: []*cobra.Command{createAdminCmd(svc)},
	}
}

func Require(svc *Service, tokens *auth.Tokens, roles ...Role) web.Auth {
	hasToken := tokens.Require(Kind)
	return func(ctx huma.Context) (context.Context, error) {
		identified, err := hasToken(ctx)
		if err != nil {
			return nil, err
		}
		if err := svc.Allow(identified, AllowParams{ID: auth.ID(identified, Kind), Roles: roles}); err != nil {
			return nil, err
		}
		return identified, nil
	}
}

func (h *handlers) routes(api huma.API) {
	// 公開：員工用它登入，登入前就要打得到。
	huma.Post(api, "/staff/auth/login", h.login, web.Public)
	// 公開：access token 過期了才會來換，這時候認的是 refresh token。
	huma.Post(api, "/staff/auth/refresh", h.refresh, web.Public)
	// 公開：access token 過期了也要登得出去，認的是 refresh token。
	huma.Post(api, "/staff/auth/logout", h.logout, web.Public)

	staff := web.Group(api, "", Require(h.svc, h.tokens))
	huma.Get(staff, "/staff/auth/me", h.me)

	boss := web.Group(api, "", Require(h.svc, h.tokens, Boss))
	huma.Get(boss, "/staff", h.list)
	huma.Post(boss, "/staff", h.create)
	huma.Get(boss, "/staff/{id}", h.get)
	huma.Put(boss, "/staff/{id}", h.update)
	huma.Post(boss, "/staff/{id}/deactivate", h.deactivate)
	huma.Post(boss, "/staff/{id}/activate", h.activate)
}

func (h *handlers) login(ctx context.Context, in *LoginInput) (*LoginOutput, error) {
	if err := h.tokens.CheckLogin(ctx, Kind, in.Body.Username); err != nil {
		return nil, err
	}
	found, err := h.svc.Authenticate(ctx, AuthenticateParams{Username: in.Body.Username, Password: in.Body.Password})
	if err != nil {
		return nil, err
	}
	h.tokens.ClearLogin(ctx, Kind, in.Body.Username)
	cookies, err := h.tokens.Login(ctx, Kind, found.ID)
	if err != nil {
		return nil, err
	}
	return &LoginOutput{SetCookie: cookies, Body: *found}, nil
}

func (h *handlers) refresh(ctx context.Context, in *RefreshInput) (*OKOutput, error) {
	cookies, err := h.tokens.Refresh(ctx, Kind, in.RefreshToken)
	if err != nil {
		return nil, err
	}
	out := &OKOutput{SetCookie: cookies}
	out.Body.OK = true
	return out, nil
}

func (h *handlers) logout(ctx context.Context, in *RefreshInput) (*OKOutput, error) {
	if err := h.tokens.Logout(ctx, Kind, in.RefreshToken); err != nil {
		return nil, err
	}
	out := &OKOutput{SetCookie: h.tokens.LogoutCookies(Kind)}
	out.Body.OK = true
	return out, nil
}

func (h *handlers) me(ctx context.Context, _ *struct{}) (*StaffOutput, error) {
	found, err := h.svc.Me(ctx, auth.ID(ctx, Kind))
	if err != nil {
		return nil, err
	}
	return &StaffOutput{Body: *found}, nil
}

// 功能：查詢員工
func (h *handlers) list(ctx context.Context, in *ListInput) (*ListOutput, error) {
	result, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status})
	if err != nil {
		return nil, err
	}
	return &ListOutput{Body: result}, nil
}

// 功能：查看員工
func (h *handlers) get(ctx context.Context, in *IDInput) (*StaffOutput, error) {
	found, err := h.svc.Get(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return &StaffOutput{Body: *found}, nil
}

// 功能：新增員工
func (h *handlers) create(ctx context.Context, in *CreateInput) (*StaffOutput, error) {
	created, err := h.svc.Create(ctx, CreateParams{
		Username: in.Body.Username, Password: in.Body.Password, DisplayName: in.Body.DisplayName, Role: Role(in.Body.Role),
	})
	if err != nil {
		return nil, err
	}
	return &StaffOutput{Body: *created}, nil
}

// 功能：修改員工
func (h *handlers) update(ctx context.Context, in *UpdateInput) (*StaffOutput, error) {
	updated, err := h.svc.Update(ctx, UpdateParams{ID: in.ID, DisplayName: in.Body.DisplayName, Role: Role(in.Body.Role)})
	if err != nil {
		return nil, err
	}
	return &StaffOutput{Body: *updated}, nil
}

// 功能：員工離職
func (h *handlers) deactivate(ctx context.Context, in *IDInput) (*StaffOutput, error) {
	return h.setActive(ctx, in.ID, false)
}

// 功能：員工復職
func (h *handlers) activate(ctx context.Context, in *IDInput) (*StaffOutput, error) {
	return h.setActive(ctx, in.ID, true)
}

func (h *handlers) setActive(ctx context.Context, id int, active bool) (*StaffOutput, error) {
	updated, err := h.svc.SetActive(ctx, SetActiveParams{ID: id, Active: active, ByID: auth.ID(ctx, Kind)})
	if err != nil {
		return nil, err
	}
	return &StaffOutput{Body: *updated}, nil
}

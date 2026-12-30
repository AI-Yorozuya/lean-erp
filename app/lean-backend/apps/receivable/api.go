package receivable

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"lean-backend/apps/staff"
	"lean-backend/core/app"
	"lean-backend/core/auth"
	"lean-backend/core/web"
)

type Logins struct {
	Viewers web.Auth
	Books   web.Auth
	Boss    web.Auth
}

type handlers struct {
	svc    *Service
	logins Logins
}

func App(svc *Service, logins Logins) app.App {
	h := &handlers{svc: svc, logins: logins}
	return app.App{Name: "receivable", Routes: h.routes}
}

func (h *handlers) routes(api huma.API) {
	viewers := web.Group(api, "", h.logins.Viewers)
	huma.Get(viewers, "/receivables", h.customers)
	huma.Get(viewers, "/receivables/{customer_id}", h.customer)
	huma.Get(viewers, "/receivables/{customer_id}/statement", h.statement)
	huma.Get(viewers, "/statements", h.statements)
	huma.Get(viewers, "/closings", h.closings)
	huma.Get(viewers, "/receipts", h.list)
	huma.Get(viewers, "/receipts/{id}", h.get)

	books := web.Group(api, "", h.logins.Books)
	huma.Post(books, "/receipts", h.create)
	huma.Post(books, "/receipts/{id}/cash", h.cash)
	huma.Post(books, "/receipts/{id}/cancel", h.cancel)
	huma.Post(books, "/closings", h.closeMonth)

	boss := web.Group(api, "", h.logins.Boss)
	huma.Post(boss, "/closings/reopen", h.reopen)
}

// 功能：查看應收帳款
func (h *handlers) customers(ctx context.Context, in *CustomersInput) (*CustomersOutput, error) {
	found, err := h.svc.Customers(ctx, CustomersParams{Params: in.Params, Only: in.Only})
	if err != nil {
		return nil, err
	}
	return &CustomersOutput{Body: found}, nil
}

// 功能：查看應收帳款
func (h *handlers) customer(ctx context.Context, in *CustomerInput) (*CustomerOutput, error) {
	found, err := h.svc.Customer(ctx, in.CustomerID)
	if err != nil {
		return nil, err
	}
	return &CustomerOutput{Body: *found}, nil
}

// 功能：列印對帳單
func (h *handlers) statement(ctx context.Context, in *StatementInput) (*StatementOutput, error) {
	found, err := h.svc.Statement(ctx, StatementParams{CustomerID: in.CustomerID, Month: in.Month})
	if err != nil {
		return nil, err
	}
	return &StatementOutput{Body: *found}, nil
}

// 功能：列印對帳單
func (h *handlers) statements(ctx context.Context, in *StatementsInput) (*StatementsOutput, error) {
	found, err := h.svc.Statements(ctx, in.Month)
	if err != nil {
		return nil, err
	}
	return &StatementsOutput{Body: *found}, nil
}

// 功能：帳務關帳
func (h *handlers) closings(ctx context.Context, _ *ClosingsInput) (*ClosingsOutput, error) {
	return closingsOutput(h.svc.Closings(ctx))
}

// 功能：帳務關帳
func (h *handlers) closeMonth(ctx context.Context, in *CloseInput) (*ClosingsOutput, error) {
	return closingsOutput(h.svc.Close(ctx, CloseParams{ByID: auth.ID(ctx, staff.Kind), Month: in.Body.Month}))
}

// 功能：帳務關帳
func (h *handlers) reopen(ctx context.Context, in *ReopenInput) (*ClosingsOutput, error) {
	return closingsOutput(h.svc.Reopen(ctx, ReopenParams{ByID: auth.ID(ctx, staff.Kind), Month: in.Body.Month, Reason: in.Body.Reason}))
}

func closingsOutput(found *ClosingsOut, err error) (*ClosingsOutput, error) {
	if err != nil {
		return nil, err
	}
	return &ClosingsOutput{Body: *found}, nil
}

// 功能：登記收款
func (h *handlers) list(ctx context.Context, in *ReceiptsInput) (*ReceiptsOutput, error) {
	found, err := h.svc.List(ctx, ListParams{Params: in.Params, Status: in.Status, CustomerID: in.CustomerID})
	if err != nil {
		return nil, err
	}
	return &ReceiptsOutput{Body: found}, nil
}

// 功能：登記收款
func (h *handlers) get(ctx context.Context, in *IDInput) (*ReceiptOutput, error) {
	return output(h.svc.Get(ctx, in.ID))
}

// 功能：登記收款
func (h *handlers) create(ctx context.Context, in *CreateInput) (*ReceiptOutput, error) {
	return output(h.svc.Create(ctx, CreateParams{ByID: auth.ID(ctx, staff.Kind), ReceiptBody: in.Body}))
}

// 功能：登記收款
func (h *handlers) cash(ctx context.Context, in *CashInput) (*ReceiptOutput, error) {
	return output(h.svc.Cash(ctx, CashParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), CashedDate: in.Body.CashedDate}))
}

// 功能：登記收款
func (h *handlers) cancel(ctx context.Context, in *CancelInput) (*ReceiptOutput, error) {
	return output(h.svc.Cancel(ctx, CancelParams{ID: in.ID, ByID: auth.ID(ctx, staff.Kind), Reason: in.Body.Reason}))
}

func output(found *ReceiptOut, err error) (*ReceiptOutput, error) {
	if err != nil {
		return nil, err
	}
	return &ReceiptOutput{Body: *found}, nil
}

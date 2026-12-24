package customer

import (
	"context"
	"regexp"
	"strings"

	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entcustomer "lean-backend/db/gen/customer"
)

type Service struct {
	Ent *gen.Client
}

type SaveParams struct {
	ID      int
	Name    string
	TaxID   string
	Contact string
	Phone   string
	Source  string
}

func (p SaveParams) check() error {
	if strings.TrimSpace(p.Name) == "" {
		return errs.BadRequest("客戶名稱要填", "NAME_REQUIRED")
	}
	if id := strings.TrimSpace(p.TaxID); id != "" && !regexp.MustCompile(`^\d{8}$`).MatchString(id) {
		return errs.BadRequest("統編是 8 個數字", "TAX_ID_INVALID")
	}
	return nil
}

func (s *Service) Create(ctx context.Context, p SaveParams) (*CustomerOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	created, err := s.Ent.Customer.Create().
		SetName(p.Name).SetTaxID(p.TaxID).SetContact(p.Contact).SetPhone(p.Phone).SetSource(p.Source).
		Save(ctx)
	if err != nil {
		return nil, err
	}
	out := toCustomerOut(created)
	return &out, nil
}

func (s *Service) Update(ctx context.Context, p SaveParams) (*CustomerOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	updated, err := s.Ent.Customer.UpdateOneID(p.ID).
		SetName(p.Name).SetTaxID(p.TaxID).SetContact(p.Contact).SetPhone(p.Phone).SetSource(p.Source).
		Save(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這個客戶")
	}
	if err != nil {
		return nil, err
	}
	out := toCustomerOut(updated)
	return &out, nil
}

func (s *Service) List(ctx context.Context, p page.Params) (*page.Result[CustomerOut], error) {
	query := s.Ent.Customer.Query().Order(gen.Asc(entcustomer.FieldName), gen.Asc(entcustomer.FieldID))
	if search := strings.TrimSpace(p.Search); search != "" {
		query = query.Where(entcustomer.Or(
			entcustomer.NameContainsFold(search), entcustomer.TaxIDContains(search),
			entcustomer.ContactContainsFold(search), entcustomer.PhoneContains(search),
		))
	}
	return page.Paginate(ctx, query, p, toCustomerOut)
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.Customer.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	for _, p := range []SaveParams{
		{Name: "範例機械有限公司", TaxID: "00000001", Contact: "林採購", Phone: "02-0000-0001", Source: "展覽"},
		{Name: "測試自動化股份有限公司", TaxID: "00000002", Contact: "陳工程師", Phone: "04-0000-0002", Source: "客戶介紹"},
		{Name: "假想設備行", Contact: "黃老闆", Phone: "07-0000-0003", Source: "網站"},
	} {
		if _, err := s.Create(ctx, p); err != nil {
			return err
		}
	}
	return nil
}

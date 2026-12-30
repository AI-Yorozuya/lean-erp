package item

import (
	"context"
	"strings"

	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entitem "lean-backend/db/gen/item"
)

type Service struct {
	Ent *gen.Client
}

type SaveParams struct {
	ID               int
	Code             string
	Name             string
	Spec             string
	Unit             string
	UnitPriceCents   int
	Category         string
	Pricing          Pricing
	MinCaiHundredths int
}

func (p SaveParams) check() error {
	if strings.TrimSpace(p.Name) == "" {
		return errs.BadRequest("品名要填", "NAME_REQUIRED")
	}
	return nil
}

func (p SaveParams) minCai() int {
	if p.Pricing != Area {
		return 0
	}
	return p.MinCaiHundredths
}

func (s *Service) Create(ctx context.Context, p SaveParams) (*ItemOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return output(s.Ent.Item.Create().
		SetCode(p.Code).SetName(p.Name).SetSpec(p.Spec).
		SetCategory(p.Category).SetPricing(p.Pricing).SetMinCaiHundredths(p.minCai()).SetUnit(p.Unit).SetUnitPriceCents(p.UnitPriceCents).
		Save(ctx))
}

func (s *Service) Update(ctx context.Context, p SaveParams) (*ItemOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return output(s.Ent.Item.UpdateOneID(p.ID).
		SetCode(p.Code).SetName(p.Name).SetSpec(p.Spec).
		SetCategory(p.Category).SetPricing(p.Pricing).SetMinCaiHundredths(p.minCai()).SetUnit(p.Unit).SetUnitPriceCents(p.UnitPriceCents).
		Save(ctx))
}

type SetActiveParams struct {
	ID     int
	Active bool
}

func (s *Service) SetActive(ctx context.Context, p SetActiveParams) (*ItemOut, error) {
	return output(s.Ent.Item.UpdateOneID(p.ID).SetActive(p.Active).Save(ctx))
}

func output(saved *gen.Item, err error) (*ItemOut, error) {
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這個品項")
	}
	if e := errs.FromDB(err); e != nil && strings.HasPrefix(e.Code, "DUPLICATE") {
		return nil, errs.Conflict("這個料號已經有別的品項在用", "CODE_TAKEN")
	}
	if err != nil {
		return nil, err
	}
	out := toItemOut(saved)
	return &out, nil
}

type ListParams struct {
	page.Params
	Status   string
	Category string
}

func (s *Service) List(ctx context.Context, p ListParams) (*page.Result[ItemOut], error) {
	query := s.Ent.Item.Query().Order(gen.Desc(entitem.FieldActive), gen.Asc(entitem.FieldName), gen.Asc(entitem.FieldID))
	switch p.Status {
	case "all":
	case "inactive":
		query = query.Where(entitem.Active(false))
	default:
		query = query.Where(entitem.Active(true))
	}
	if p.Category != "" {
		query = query.Where(entitem.Category(p.Category))
	}
	if search := strings.TrimSpace(p.Search); search != "" {
		query = query.Where(entitem.Or(
			entitem.NameContainsFold(search), entitem.CodeContainsFold(search),
			entitem.SpecContainsFold(search), entitem.CategoryContainsFold(search),
		))
	}
	return page.Paginate(ctx, query, p.Params, toItemOut)
}

func (s *Service) Categories(ctx context.Context) ([]string, error) {
	return s.Ent.Item.Query().Where(entitem.CategoryNEQ("")).Order(gen.Asc(entitem.FieldCategory)).
		Unique(true).Select(entitem.FieldCategory).Strings(ctx)
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.Item.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	for _, p := range []SaveParams{
		{Code: "DEMO-001", Name: "示範固定座", Spec: "AL6061 80x60x20", Category: "零件", Pricing: Count, Unit: "個", UnitPriceCents: 45000},
		{Code: "DEMO-002", Name: "示範軸心", Spec: "S45C Ø20x150", Category: "零件", Pricing: Count, Unit: "支", UnitPriceCents: 28000},
		{Name: "示範外殼", Spec: "SUS304 1.5t", Pricing: Count, Unit: "組"},
		{Code: "DEMO-004", Name: "示範清玻", Spec: "5mm", Category: "玻璃", Pricing: Area, MinCaiHundredths: 100, Unit: "片", UnitPriceCents: 18000},
		{Code: "DEMO-005", Name: "示範上軌", Spec: "鋁本色", Category: "鋁料", Pricing: Length, Unit: "支", UnitPriceCents: 15000},
		{Code: "DEMO-006", Name: "示範角鐵架", Spec: "50x50x5", Category: "鐵件", Pricing: Weight, Unit: "件", UnitPriceCents: 6500},
	} {
		if _, err := s.Create(ctx, p); err != nil {
			return err
		}
	}
	return nil
}

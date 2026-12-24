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
	ID         int
	Code       string
	Name       string
	DrawingNo  string
	DrawingRev string
	Material   string
	Unit       string
}

func (p SaveParams) check() error {
	if strings.TrimSpace(p.Name) == "" {
		return errs.BadRequest("品名要填", "NAME_REQUIRED")
	}
	return nil
}

func (s *Service) Create(ctx context.Context, p SaveParams) (*ItemOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return output(s.Ent.Item.Create().
		SetCode(p.Code).SetName(p.Name).SetDrawingNo(p.DrawingNo).SetDrawingRev(p.DrawingRev).SetMaterial(p.Material).SetUnit(p.Unit).
		Save(ctx))
}

func (s *Service) Update(ctx context.Context, p SaveParams) (*ItemOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return output(s.Ent.Item.UpdateOneID(p.ID).
		SetCode(p.Code).SetName(p.Name).SetDrawingNo(p.DrawingNo).SetDrawingRev(p.DrawingRev).SetMaterial(p.Material).SetUnit(p.Unit).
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
	Status string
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
	if search := strings.TrimSpace(p.Search); search != "" {
		query = query.Where(entitem.Or(
			entitem.NameContainsFold(search), entitem.CodeContainsFold(search),
			entitem.DrawingNoContainsFold(search), entitem.MaterialContainsFold(search),
		))
	}
	return page.Paginate(ctx, query, p.Params, toItemOut)
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.Item.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	for _, p := range []SaveParams{
		{Code: "DEMO-001", Name: "示範固定座", DrawingNo: "D-1001", DrawingRev: "A", Material: "AL6061 80x60x20", Unit: "個"},
		{Code: "DEMO-002", Name: "示範軸心", DrawingNo: "D-1002", DrawingRev: "B", Material: "S45C Ø20x150", Unit: "支"},
		{Name: "示範外殼", DrawingNo: "D-1003", DrawingRev: "A", Material: "SUS304 1.5t", Unit: "組"},
	} {
		if _, err := s.Create(ctx, p); err != nil {
			return err
		}
	}
	return nil
}

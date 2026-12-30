package staff

import (
	"context"
	"database/sql"
	"slices"
	"strings"

	"lean-backend/core/auth"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	"lean-backend/db/gen/refreshtoken"
	entstaff "lean-backend/db/gen/staff"
	"lean-backend/db/store"
)

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

type CreateParams struct {
	Username    string
	Password    string
	DisplayName string
	Role        Role
}

func (s *Service) Create(ctx context.Context, p CreateParams) (*StaffOut, error) {
	if strings.TrimSpace(p.DisplayName) == "" {
		return nil, errs.BadRequest("姓名要填", "NAME_REQUIRED")
	}
	if strings.TrimSpace(p.Username) == "" {
		return nil, errs.BadRequest("帳號要填", "USERNAME_REQUIRED")
	}
	hash, err := auth.HashPassword(p.Password)
	if err != nil {
		return nil, err
	}
	created, err := s.Ent.Staff.Create().
		SetUsername(p.Username).
		SetPasswordHash(hash).
		SetDisplayName(p.DisplayName).
		SetRole(p.Role).
		Save(ctx)
	if e := errs.FromDB(err); e != nil && strings.HasPrefix(e.Code, "DUPLICATE") {
		return nil, errs.Conflict("這個帳號已經有人用了", "USERNAME_TAKEN")
	}
	if err != nil {
		return nil, err
	}
	out := toStaffOut(created)
	return &out, nil
}

type AuthenticateParams struct {
	Username string
	Password string
}

func (s *Service) Authenticate(ctx context.Context, p AuthenticateParams) (*StaffOut, error) {
	found, err := s.Ent.Staff.Query().Where(entstaff.Username(p.Username), entstaff.Active(true)).Only(ctx)
	if gen.IsNotFound(err) {
		return nil, auth.CheckPassword("", p.Password)
	}
	if err != nil {
		return nil, err
	}
	if err := auth.CheckPassword(found.PasswordHash, p.Password); err != nil {
		return nil, err
	}
	out := toStaffOut(found)
	return &out, nil
}

type AllowParams struct {
	ID    int
	Roles []Role
}

func (s *Service) Allow(ctx context.Context, p AllowParams) error {
	found, err := s.Ent.Staff.Query().Where(entstaff.ID(p.ID), entstaff.Active(true)).Only(ctx)
	if gen.IsNotFound(err) {
		return errs.Unauthorized("請先登入", "NOT_AUTHENTICATED")
	}
	if err != nil {
		return err
	}
	if len(p.Roles) > 0 && found.Role != Admin && !slices.Contains(p.Roles, found.Role) {
		return errs.Forbidden("你的角色不能做這件事", "ROLE_NOT_ALLOWED")
	}
	return nil
}

func (s *Service) Me(ctx context.Context, id int) (*StaffOut, error) {
	found, err := s.Ent.Staff.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	out := toStaffOut(found)
	return &out, nil
}

func (s *Service) Get(ctx context.Context, id int) (*StaffOut, error) {
	found, err := s.Ent.Staff.Query().Where(entstaff.ID(id), entstaff.RoleNEQ(Admin)).Only(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這個員工")
	}
	if err != nil {
		return nil, err
	}
	out := toStaffOut(found)
	return &out, nil
}

type ListParams struct {
	page.Params
	Status string
}

func (s *Service) List(ctx context.Context, p ListParams) (*page.Result[StaffOut], error) {
	query := s.Ent.Staff.Query().
		Where(entstaff.RoleNEQ(Admin)).
		Order(gen.Desc(entstaff.FieldActive), gen.Asc(entstaff.FieldID))
	switch p.Status {
	case "all":
	case "inactive":
		query = query.Where(entstaff.Active(false))
	default:
		query = query.Where(entstaff.Active(true))
	}
	if search := strings.TrimSpace(p.Search); search != "" {
		query = query.Where(entstaff.Or(entstaff.UsernameContainsFold(search), entstaff.DisplayNameContainsFold(search)))
	}
	return page.Paginate(ctx, query, p.Params, toStaffOut)
}

type UpdateParams struct {
	ID          int
	DisplayName string
	Role        Role
}

func (s *Service) Update(ctx context.Context, p UpdateParams) (*StaffOut, error) {
	if strings.TrimSpace(p.DisplayName) == "" {
		return nil, errs.BadRequest("姓名要填", "NAME_REQUIRED")
	}
	updated, err := s.Ent.Staff.UpdateOneID(p.ID).
		Where(entstaff.RoleNEQ(Admin)).
		SetDisplayName(p.DisplayName).
		SetRole(p.Role).
		Save(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這個員工")
	}
	if err != nil {
		return nil, err
	}
	out := toStaffOut(updated)
	return &out, nil
}

type SetActiveParams struct {
	ID     int
	Active bool
	ByID   int
}

func (s *Service) SetActive(ctx context.Context, p SetActiveParams) (*StaffOut, error) {
	if !p.Active && p.ID == p.ByID {
		return nil, errs.BadRequest("不能把自己離職", "CANNOT_DEACTIVATE_SELF")
	}
	var out StaffOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		updated, err := client.Staff.UpdateOneID(p.ID).Where(entstaff.RoleNEQ(Admin)).SetActive(p.Active).Save(ctx)
		if gen.IsNotFound(err) {
			return errs.NotFound("找不到這個員工")
		}
		if err != nil {
			return err
		}
		if !p.Active {
			if _, err := client.RefreshToken.Delete().Where(refreshtoken.StaffID(p.ID)).Exec(ctx); err != nil {
				return err
			}
		}
		out = toStaffOut(updated)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (s *Service) Seed(ctx context.Context) error {
	for _, p := range []CreateParams{
		{Username: "admin", Password: "admin1234", DisplayName: "管理員", Role: Admin},
		{Username: "boss", Password: "boss1234", DisplayName: "王老闆", Role: Boss},
		{Username: "xiaomei", Password: "xiaomei1234", DisplayName: "小美", Role: Sales},
		{Username: "xiaochen", Password: "xiaochen1234", DisplayName: "小陳", Role: Sales},
		{Username: "aming", Password: "aming1234", DisplayName: "阿明", Role: Worker},
		{Username: "xiaohui", Password: "xiaohui1234", DisplayName: "小惠", Role: Accountant},
	} {
		exists, err := s.Ent.Staff.Query().Where(entstaff.Username(p.Username)).Exist(ctx)
		if err != nil {
			return err
		}
		if exists {
			continue
		}
		if _, err := s.Create(ctx, p); err != nil {
			return err
		}
	}
	return nil
}

package staff

import (
	"net/http"
	"time"

	"lean-backend/core/page"
	"lean-backend/db/gen"
	entstaff "lean-backend/db/gen/staff"
)

type Role = entstaff.Role

const (
	Admin      = entstaff.RoleADMIN
	Boss       = entstaff.RoleBOSS
	Sales      = entstaff.RoleSALES
	Worker     = entstaff.RoleWORKER
	Accountant = entstaff.RoleACCOUNTANT
)

func roleLabel(role Role) string {
	switch role {
	case Admin:
		return "管理員"
	case Boss:
		return "老闆"
	case Sales:
		return "業務"
	case Worker:
		return "師傅"
	case Accountant:
		return "會計"
	}
	return string(role)
}

type StaffOut struct {
	ID          int       `json:"id"`
	Username    string    `json:"username"`
	DisplayName string    `json:"display_name"`
	Role        Role      `json:"role"`
	RoleLabel   string    `json:"role_label"`
	Active      bool      `json:"active" doc:"false 是離職：登不進來"`
	CreateTime  time.Time `json:"create_time"`
	UpdateTime  time.Time `json:"update_time"`
}

func toStaffOut(e *gen.Staff) StaffOut {
	return StaffOut{
		ID:          e.ID,
		Username:    e.Username,
		DisplayName: e.DisplayName,
		Role:        e.Role,
		RoleLabel:   roleLabel(e.Role),
		Active:      e.Active,
		CreateTime:  e.CreateTime,
		UpdateTime:  e.UpdateTime,
	}
}

type ListInput struct {
	page.Params
	Status string `query:"status" enum:"active,inactive,all" default:"active" doc:"在職（active）、離職（inactive）、全部（all）"`
}

type ListOutput struct {
	Body *page.Result[StaffOut]
}

type IDInput struct {
	ID int `path:"id"`
}

type CreateInput struct {
	Body struct {
		Username    string `json:"username" maxLength:"150"`
		Password    string `json:"password" doc:"一開始的密碼，至少 8 個字"`
		DisplayName string `json:"display_name" maxLength:"50"`
		Role        string `json:"role" enum:"BOSS,SALES,WORKER,ACCOUNTANT"`
	}
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body struct {
		DisplayName string `json:"display_name" maxLength:"50"`
		Role        string `json:"role" enum:"BOSS,SALES,WORKER,ACCOUNTANT"`
	}
}

type LoginInput struct {
	Body struct {
		Username string `json:"username" minLength:"1" maxLength:"150"`
		Password string `json:"password" minLength:"1"`
	}
}

type StaffOutput struct {
	Body StaffOut
}

type LoginOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      StaffOut
}

type RefreshInput struct {
	RefreshToken string `cookie:"staff_refresh"`
}

type OKOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      struct {
		OK bool `json:"ok"`
	}
}

package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (CompanyProfile) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("name", "tax_id", "phone", "address", "terms")}
}

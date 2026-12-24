package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (Customer) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("name", "tax_id", "contact", "phone", "source")}
}

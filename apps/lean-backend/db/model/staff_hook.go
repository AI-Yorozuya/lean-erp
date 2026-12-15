package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (Staff) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("username", "display_name")}
}

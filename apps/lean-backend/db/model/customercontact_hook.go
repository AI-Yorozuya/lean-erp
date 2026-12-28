package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (CustomerContact) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("name", "title", "phone", "line_id", "email")}
}

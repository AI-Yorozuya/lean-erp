package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (Item) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("code", "name", "drawing_no", "drawing_rev", "material", "unit")}
}

package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (WorkStation) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("name")}
}

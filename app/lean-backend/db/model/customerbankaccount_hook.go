package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (CustomerBankAccount) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim("bank", "branch", "account", "note")}
}

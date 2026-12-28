package model

import (
	"entgo.io/ent"

	"lean-backend/core/entx"
)

func (Customer) Hooks() []ent.Hook {
	return []ent.Hook{entx.Trim(
		"name", "tax_id", "phone", "source", "payment_terms", "note", "invoice_title", "invoice_email", "address", "ship_address",
	)}
}

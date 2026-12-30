package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：沖帳明細
type ReceiptAllocation struct {
	ent.Schema
}

func (ReceiptAllocation) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (ReceiptAllocation) Fields() []ent.Field {
	return []ent.Field{
		field.Int("receipt_id").Immutable().Comment("收款"),
		field.Int("delivery_note_id").Immutable().Comment("銷貨單"),
		field.Int("amount").NonNegative().Immutable().Comment("沖帳金額，單位是元"),
		field.Int("short_amount").NonNegative().Default(0).Immutable().Comment("少付結清的金額，單位是元"),
		field.Enum("short_reason").Values("FEE", "ROUNDING", "BAD_DEBT").Optional().Nillable().Immutable().Comment("少付的原因"),
	}
}

func (ReceiptAllocation) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("receipt", Receipt.Type).Ref("allocations").Field("receipt_id").Unique().Required().Immutable(),
		edge.From("delivery_note", DeliveryNote.Type).Ref("receipt_allocations").Field("delivery_note_id").Unique().Required().Immutable(),
	}
}

func (ReceiptAllocation) Indexes() []ent.Index {
	return []ent.Index{index.Fields("receipt_id", "delivery_note_id").Unique(), index.Fields("delivery_note_id")}
}

func (ReceiptAllocation) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"receipt_allocations_not_empty":        "amount + short_amount > 0",
		"receipt_allocations_short_has_reason": "(short_amount = 0) = (short_reason IS NULL)",
	}}}
}

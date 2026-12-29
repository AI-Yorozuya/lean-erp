package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：銷貨單品項
type DeliveryNoteItem struct {
	ent.Schema
}

func (DeliveryNoteItem) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (DeliveryNoteItem) Fields() []ent.Field {
	return []ent.Field{
		field.Int("delivery_note_id").Comment("銷貨單"),
		field.Int("sales_order_item_id").Comment("訂單的哪一項"),
		field.Int("quantity_hundredths").Positive().Comment("這次出的數量（百分之一）"),
	}
}

func (DeliveryNoteItem) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("delivery_note", DeliveryNote.Type).Ref("items").Field("delivery_note_id").Unique().Required(),
		edge.From("sales_order_item", SalesOrderItem.Type).Ref("delivery_note_items").Field("sales_order_item_id").Unique().Required(),
	}
}

func (DeliveryNoteItem) Indexes() []ent.Index {
	return []ent.Index{index.Fields("delivery_note_id", "sales_order_item_id").Unique(), index.Fields("sales_order_item_id")}
}

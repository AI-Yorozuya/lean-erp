package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：報價單品項
type QuoteItem struct {
	ent.Schema
}

func (QuoteItem) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (QuoteItem) Fields() []ent.Field {
	return []ent.Field{
		field.Int("quote_id").Comment("報價單"),
		field.Int("position").Positive().Comment("第幾項"),
		field.String("name").NotEmpty().MaxRuneLen(100).Comment("品名"),
		field.String("drawing_no").Default("").MaxRuneLen(50).Comment("圖號"),
		field.String("drawing_rev").Default("").MaxRuneLen(20).Comment("圖的版次"),
		field.String("material").Default("").MaxRuneLen(100).Comment("材質尺寸"),
		field.Int("quantity").Positive().Comment("數量"),
		field.Int("unit_price_cents").NonNegative().Comment("單價（分）"),
	}
}

func (QuoteItem) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("quote", Quote.Type).Ref("items").Field("quote_id").Unique().Required(),
	}
}

func (QuoteItem) Indexes() []ent.Index {
	return []ent.Index{index.Fields("quote_id", "position").Unique()}
}

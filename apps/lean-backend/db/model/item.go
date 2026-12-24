package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：品項
type Item struct {
	ent.Schema
}

func (Item) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (Item) Fields() []ent.Field {
	return []ent.Field{
		field.String("code").Default("").MaxRuneLen(50).Comment("料號"),
		field.String("name").NotEmpty().MaxRuneLen(100).Comment("品名"),
		field.String("drawing_no").Default("").MaxRuneLen(50).Comment("圖號"),
		field.String("drawing_rev").Default("").MaxRuneLen(20).Comment("圖的版次"),
		field.String("material").Default("").MaxRuneLen(100).Comment("材質尺寸"),
		field.String("unit").Default("").MaxRuneLen(10).Comment("單位"),
		field.Bool("active").Default(true).Comment("使用中"),
	}
}

func (Item) Edges() []ent.Edge {
	return []ent.Edge{edge.To("quote_items", QuoteItem.Type).Annotations(entsql.OnDelete(entsql.Restrict))}
}

func (Item) Indexes() []ent.Index {
	return []ent.Index{index.Fields("code").Unique().Annotations(entsql.IndexWhere("code <> ''"))}
}

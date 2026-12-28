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
		field.String("spec").Default("").MaxRuneLen(200).Comment("規格"),
		field.Enum("pricing").Values("COUNT", "AREA", "LENGTH", "WEIGHT").Default("COUNT").Comment("計價方式"),
		field.Int("width_mm").Default(0).NonNegative().Comment("寬（公厘）"),
		field.Int("height_mm").Default(0).NonNegative().Comment("高（公厘）"),
		field.Int("length_mm").Default(0).NonNegative().Comment("長（公厘）"),
		field.Int("weight_grams").Default(0).NonNegative().Comment("一件多重（公克）"),
		field.Int("min_cai_hundredths").Default(0).NonNegative().Comment("最低才數（百分之一；0 是沒有最低）"),
		field.String("unit").Default("").MaxRuneLen(10).Comment("單位"),
		field.Int("quantity_hundredths").Positive().Comment("數量（百分之一）"),
		field.Int("unit_price_cents").NonNegative().Comment("單價（分）"),
		field.Int("item_id").Optional().Nillable().Comment("對到的品項"),
	}
}

func (QuoteItem) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("quote", Quote.Type).Ref("items").Field("quote_id").Unique().Required(),
		edge.From("item", Item.Type).Ref("quote_items").Field("item_id").Unique(),
	}
}

func (QuoteItem) Indexes() []ent.Index {
	return []ent.Index{index.Fields("quote_id", "position").Unique(), index.Fields("item_id")}
}

func (QuoteItem) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"quote_items_size_filled": "CASE pricing WHEN 'AREA' THEN width_mm > 0 AND height_mm > 0 WHEN 'LENGTH' THEN length_mm > 0 WHEN 'WEIGHT' THEN weight_grams > 0 ELSE true END",
	}}}
}

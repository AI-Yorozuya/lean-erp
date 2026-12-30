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
		field.String("spec").Default("").MaxRuneLen(200).Comment("規格"),
		field.String("category").Default("").MaxRuneLen(50).Comment("分類"),
		field.Enum("pricing").Values("COUNT", "AREA", "LENGTH", "WEIGHT").Default("COUNT").Comment("計價方式"),
		field.Int("min_cai_hundredths").Default(0).NonNegative().Comment("最低才數（百分之一；0 是沒有最低）"),
		field.String("unit").Default("").MaxRuneLen(10).Comment("單位"),
		field.Int("unit_price_cents").Default(0).NonNegative().Comment("單價（分，未稅；0 是沒填）"),
		field.Bool("active").Default(true).Comment("使用中"),
	}
}

func (Item) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("quote_items", QuoteItem.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("sales_order_items", SalesOrderItem.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (Item) Indexes() []ent.Index {
	return []ent.Index{index.Fields("code").Unique().Annotations(entsql.IndexWhere("code <> ''"))}
}

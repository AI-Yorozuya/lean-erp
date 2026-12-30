package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：訂單品項
type SalesOrderItem struct {
	ent.Schema
}

func (SalesOrderItem) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (SalesOrderItem) Fields() []ent.Field {
	return []ent.Field{
		field.Int("sales_order_id").Comment("訂單"),
		field.Int("position").Positive().Comment("第幾項"),
		field.String("name").NotEmpty().MaxRuneLen(100).Comment("品名"),
		field.String("spec").Default("").MaxRuneLen(200).Comment("規格"),
		field.Enum("pricing").Values("COUNT", "AREA", "LENGTH", "WEIGHT").Default("COUNT").Comment("計價方式"),
		field.Int("width_mm").Default(0).NonNegative().Comment("寬（公厘）"),
		field.Int("height_mm").Default(0).NonNegative().Comment("高（公厘）"),
		field.Int("length_mm").Default(0).NonNegative().Comment("長（公厘）"),
		field.Int("weight_grams").Default(0).NonNegative().Comment("單件重量（公克）"),
		field.Int("min_cai_hundredths").Default(0).NonNegative().Comment("最低才數（百分之一；0 是沒有最低）"),
		field.String("unit").Default("").MaxRuneLen(10).Comment("單位"),
		field.Int("quantity_hundredths").NonNegative().Comment("數量（百分之一）"),
		field.Int("shipped_hundredths").Default(0).NonNegative().Comment("已出的數量（百分之一）"),
		field.Int("unit_price_cents").NonNegative().Comment("單價（分）"),
		field.Time("due_date").Optional().Nillable().SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("交期"),
		field.Int("item_id").Optional().Nillable().Comment("對到的品項"),
	}
}

func (SalesOrderItem) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("sales_order", SalesOrder.Type).Ref("items").Field("sales_order_id").Unique().Required(),
		edge.From("item", Item.Type).Ref("sales_order_items").Field("item_id").Unique(),
		edge.To("delivery_note_items", DeliveryNoteItem.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (SalesOrderItem) Indexes() []ent.Index {
	return []ent.Index{index.Fields("sales_order_id", "position").Unique(), index.Fields("item_id"), index.Fields("due_date")}
}

func (SalesOrderItem) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"sales_order_items_not_over_shipped": "shipped_hundredths <= quantity_hundredths",
		"sales_order_items_size_filled":      "CASE pricing WHEN 'AREA' THEN width_mm > 0 AND height_mm > 0 WHEN 'LENGTH' THEN length_mm > 0 WHEN 'WEIGHT' THEN weight_grams > 0 ELSE true END",
	}}}
}

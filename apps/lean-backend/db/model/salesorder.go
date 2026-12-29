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

// 資料：訂單
type SalesOrder struct {
	ent.Schema
}

func (SalesOrder) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (SalesOrder) Fields() []ent.Field {
	return []ent.Field{
		field.String("draft_number").Unique().Immutable().NotEmpty().MaxRuneLen(30).Comment("草稿的暫時號"),
		field.String("number").Optional().Nillable().Unique().MaxRuneLen(30).Comment("正式單號（草稿是空的）"),
		field.Int("quote_id").Optional().Nillable().Immutable().Comment("來自哪張報價單"),
		field.Int("customer_id").Comment("客戶"),
		field.Int("staff_id").Immutable().Comment("業務"),
		field.String("customer_po").Default("").MaxRuneLen(50).Comment("客戶採購單號"),
		field.Time("order_date").SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("訂單日"),
		field.String("ship_address").Default("").MaxRuneLen(200).Comment("送貨地址"),
		field.String("payment_terms").Default("").MaxRuneLen(100).Comment("付款條件"),
		field.Bool("tax_included").Default(false).Comment("單價含稅"),
		field.Int("cai_mm2").Immutable().Default(90000).Positive().Comment("每才尺寸（平方公厘）"),
		field.Enum("status").Values("DRAFT", "CONFIRMED", "CANCELLED").Default("DRAFT").Comment("狀態"),
		field.Bool("production_started").Default(false).Comment("開始生產了"),
		field.String("cancel_reason").Default("").MaxRuneLen(200).Comment("取消原因"),
	}
}

func (SalesOrder) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("quote", Quote.Type).Ref("sales_orders").Field("quote_id").Unique().Immutable(),
		edge.From("customer", Customer.Type).Ref("sales_orders").Field("customer_id").Unique().Required(),
		edge.From("staff", Staff.Type).Ref("sales_orders").Field("staff_id").Unique().Required().Immutable(),
		edge.To("items", SalesOrderItem.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
		edge.To("delivery_notes", DeliveryNote.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("production_steps", ProductionStep.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}

func (SalesOrder) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("status", "order_date"),
		index.Fields("order_date"),
		index.Fields("quote_id"),
		index.Fields("customer_id"),
		index.Fields("staff_id"),
	}
}

func (SalesOrder) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"sales_orders_cancel_needs_reason":   "status <> 'CANCELLED' OR cancel_reason <> ''",
		"sales_orders_number_once_confirmed": "(status = 'DRAFT') = (number IS NULL)",
	}}}
}

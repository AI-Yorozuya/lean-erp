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

// 資料：報價單
type Quote struct {
	ent.Schema
}

func (Quote) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (Quote) Fields() []ent.Field {
	return []ent.Field{
		field.String("number").Unique().Immutable().NotEmpty().MaxLen(30).Comment("單號"),
		field.Int("customer_id").Comment("客戶"),
		field.Int("staff_id").Immutable().Comment("業務"),
		field.Time("quote_date").SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("報價日"),
		field.Time("valid_until").Optional().Nillable().SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("有效期"),
		field.String("delivery").Default("").MaxLen(100).Comment("交期"),
		field.String("payment_terms").Default("").MaxLen(100).Comment("付款條件"),
		field.Bool("tax_included").Default(false).Comment("單價含稅"),
		field.Enum("status").Values("DRAFT", "SENT", "WON", "LOST", "CANCELLED").Default("DRAFT").Comment("狀態"),
		field.String("cancel_reason").Default("").MaxLen(200).Comment("作廢原因"),
	}
}

func (Quote) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("customer", Customer.Type).Ref("quotes").Field("customer_id").Unique().Required(),
		edge.From("staff", Staff.Type).Ref("quotes").Field("staff_id").Unique().Required().Immutable(),
		edge.To("items", QuoteItem.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}

func (Quote) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("status", "quote_date"),
		index.Fields("quote_date"),
		index.Fields("customer_id"),
		index.Fields("staff_id"),
	}
}

func (Quote) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"quotes_cancel_needs_reason": "status <> 'CANCELLED' OR cancel_reason <> ''",
	}}}
}

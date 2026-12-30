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

// 資料：收款
type Receipt struct {
	ent.Schema
}

func (Receipt) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (Receipt) Fields() []ent.Field {
	date := map[string]string{dialect.Postgres: "date"}
	return []ent.Field{
		field.String("number").Unique().Immutable().NotEmpty().MaxRuneLen(30).Comment("單號"),
		field.Int("customer_id").Immutable().Comment("客戶"),
		field.Int("staff_id").Immutable().Comment("登記的人"),
		field.Time("receive_date").SchemaType(date).Comment("收款日"),
		field.Enum("method").Values("TRANSFER", "CASH", "CHECK").Immutable().Comment("收款方式"),
		field.Int("amount").NonNegative().Immutable().Comment("收到的金額，單位是元"),
		field.String("check_number").Default("").MaxRuneLen(30).Comment("票號"),
		field.Time("check_due_date").Optional().Nillable().SchemaType(date).Comment("支票到期日"),
		field.Time("cashed_date").Optional().Nillable().SchemaType(date).Comment("支票兌現日"),
		field.String("note").Default("").MaxRuneLen(500).Comment("備註"),
		field.Enum("status").Values("RECEIVED", "CANCELLED").Default("RECEIVED").Comment("狀態"),
		field.String("cancel_reason").Default("").MaxRuneLen(200).Comment("作廢原因"),
	}
}

func (Receipt) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("customer", Customer.Type).Ref("receipts").Field("customer_id").Unique().Required().Immutable(),
		edge.From("staff", Staff.Type).Ref("receipts").Field("staff_id").Unique().Required().Immutable(),
		edge.To("allocations", ReceiptAllocation.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}

func (Receipt) Indexes() []ent.Index {
	return []ent.Index{index.Fields("customer_id"), index.Fields("staff_id"), index.Fields("status", "receive_date"), index.Fields("receive_date")}
}

func (Receipt) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"receipts_cancel_needs_reason":  "status <> 'CANCELLED' OR cancel_reason <> ''",
		"receipts_check_has_number":     "(method = 'CHECK') = (check_number <> '' AND check_due_date IS NOT NULL)",
		"receipts_only_check_is_cashed": "method = 'CHECK' OR cashed_date IS NULL",
	}}}
}

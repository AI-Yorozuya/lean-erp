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

// 資料：銷貨單
type DeliveryNote struct {
	ent.Schema
}

func (DeliveryNote) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (DeliveryNote) Fields() []ent.Field {
	return []ent.Field{
		field.String("number").Unique().Immutable().NotEmpty().MaxRuneLen(30).Comment("單號"),
		field.Int("sales_order_id").Immutable().Comment("訂單"),
		field.Time("ship_date").SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("出貨日"),
		field.String("ship_address").Default("").MaxRuneLen(200).Comment("送貨地址"),
		field.String("contact").Default("").MaxRuneLen(50).Comment("聯絡人"),
		field.String("phone").Default("").MaxRuneLen(50).Comment("電話"),
		field.String("note").Default("").MaxRuneLen(500).Comment("備註"),
		field.String("customer_name").Immutable().NotEmpty().MaxRuneLen(100).Comment("出貨時的客戶名稱"),
		field.String("customer_tax_id").Immutable().Default("").MaxRuneLen(8).Comment("出貨時的客戶統編"),
		field.Int("total").Default(0).NonNegative().Comment("金額，含稅，單位是元"),
		field.Enum("status").Values("SHIPPED", "CANCELLED").Default("SHIPPED").Comment("狀態"),
		field.String("cancel_reason").Default("").MaxRuneLen(200).Comment("作廢原因"),
	}
}

func (DeliveryNote) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("sales_order", SalesOrder.Type).Ref("delivery_notes").Field("sales_order_id").Unique().Required().Immutable(),
		edge.To("items", DeliveryNoteItem.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
		edge.To("receipt_allocations", ReceiptAllocation.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (DeliveryNote) Indexes() []ent.Index {
	return []ent.Index{index.Fields("status", "ship_date"), index.Fields("ship_date"), index.Fields("sales_order_id")}
}

func (DeliveryNote) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"delivery_notes_cancel_needs_reason": "status <> 'CANCELLED' OR cancel_reason <> ''",
	}}}
}

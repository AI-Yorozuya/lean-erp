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
		field.String("number").Unique().Immutable().NotEmpty().MaxRuneLen(30).Comment("單號"),
		field.Int("customer_id").Comment("客戶"),
		field.Int("staff_id").Immutable().Comment("業務"),
		field.Time("quote_date").SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("報價日"),
		field.Time("valid_until").Optional().Nillable().SchemaType(map[string]string{dialect.Postgres: "date"}).Comment("有效期"),
		field.String("delivery").Default("").MaxRuneLen(100).Comment("交期"),
		field.String("payment_terms").Default("").MaxRuneLen(100).Comment("付款條件"),
		field.String("note").Default("").MaxRuneLen(500).Comment("備註"),
		field.Bool("tax_included").Default(false).Comment("單價含稅"),
		field.Int("cai_mm2").Immutable().Default(90000).Positive().Comment("每才尺寸（平方公厘）"),
		field.Enum("status").Values("QUOTING", "WON", "CANCELLED").Default("QUOTING").Comment("狀態"),
		field.String("cancel_reason").Default("").MaxRuneLen(200).Comment("作廢原因"),
		field.Time("print_time").Optional().Nillable().Comment("第一次列印的時間"),
		field.Int("company_profile_id").Optional().Nillable().Comment("成交時的公司資料"),
		field.String("customer_name").Default("").MaxRuneLen(100).Comment("成交時的客戶名稱"),
		field.String("customer_tax_id").Default("").MaxRuneLen(8).Comment("成交時的客戶統編"),
		field.String("customer_contact").Default("").MaxRuneLen(50).Comment("成交時的客戶聯絡人"),
		field.String("customer_phone").Default("").MaxRuneLen(50).Comment("成交時的客戶電話"),
	}
}

func (Quote) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("customer", Customer.Type).Ref("quotes").Field("customer_id").Unique().Required(),
		edge.From("staff", Staff.Type).Ref("quotes").Field("staff_id").Unique().Required().Immutable(),
		edge.From("company_profile", CompanyProfile.Type).Ref("quotes").Field("company_profile_id").Unique(),
		edge.To("sales_orders", SalesOrder.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("items", QuoteItem.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}

func (Quote) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("status", "quote_date"),
		index.Fields("quote_date"),
		index.Fields("customer_id"),
		index.Fields("staff_id"),
		index.Fields("company_profile_id"),
	}
}

func (Quote) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"quotes_cancel_needs_reason": "status <> 'CANCELLED' OR cancel_reason <> ''",
		"quotes_won_keeps_customer":  "status <> 'WON' OR customer_name <> ''",
	}}}
}

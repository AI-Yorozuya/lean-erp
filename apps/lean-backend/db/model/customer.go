package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/mixin"
)

// 資料：客戶
type Customer struct {
	ent.Schema
}

func (Customer) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (Customer) Fields() []ent.Field {
	return []ent.Field{
		field.String("name").NotEmpty().MaxRuneLen(100).Comment("名稱"),
		field.String("tax_id").Default("").MaxRuneLen(8).Comment("統編"),
		field.String("phone").Default("").MaxRuneLen(50).Comment("電話"),
		field.String("source").Default("").MaxRuneLen(50).Comment("來源"),
		field.String("payment_terms").Default("").MaxRuneLen(100).Comment("付款條件"),
		field.Int("settlement_day").Default(31).Comment("結帳日（31 是月底）"),
		field.Enum("payment_from").Values("SETTLEMENT", "SHIP").Default("SETTLEMENT").Comment("付款期限從哪一天起算"),
		field.Int("payment_days").Default(30).Comment("幾天內付款"),
		field.String("note").Default("").MaxRuneLen(500).Comment("備註"),
		field.String("invoice_title").Default("").MaxRuneLen(100).Comment("發票抬頭"),
		field.String("invoice_email").Default("").MaxRuneLen(100).Comment("收發票的 email"),
		field.String("address").Default("").MaxRuneLen(200).Comment("公司地址"),
		field.String("ship_address").Default("").MaxRuneLen(200).Comment("送貨地址"),
		field.Bool("active").Default(true).Comment("使用中"),
	}
}

func (Customer) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("quotes", Quote.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("sales_orders", SalesOrder.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("receipts", Receipt.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("contacts", CustomerContact.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
		edge.To("bank_accounts", CustomerBankAccount.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}

func (Customer) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"customers_settlement_day_in_month": "settlement_day BETWEEN 1 AND 31",
		"customers_payment_days_in_range":   "payment_days BETWEEN 0 AND 365",
	}}}
}

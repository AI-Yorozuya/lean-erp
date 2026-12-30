package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：客戶銀行帳號
type CustomerBankAccount struct {
	ent.Schema
}

func (CustomerBankAccount) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (CustomerBankAccount) Fields() []ent.Field {
	return []ent.Field{
		field.Int("customer_id").Comment("客戶"),
		field.Int("position").Positive().Comment("第幾個"),
		field.String("bank").Default("").MaxRuneLen(50).Comment("銀行"),
		field.String("branch").Default("").MaxRuneLen(50).Comment("分行"),
		field.String("account").NotEmpty().MaxRuneLen(30).Comment("帳號"),
		field.String("note").Default("").MaxRuneLen(100).Comment("備註"),
	}
}

func (CustomerBankAccount) Edges() []ent.Edge {
	return []ent.Edge{edge.From("customer", Customer.Type).Ref("bank_accounts").Field("customer_id").Unique().Required()}
}

func (CustomerBankAccount) Indexes() []ent.Index {
	return []ent.Index{index.Fields("customer_id", "position").Unique()}
}

package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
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
		field.String("contact").Default("").MaxRuneLen(50).Comment("聯絡人"),
		field.String("phone").Default("").MaxRuneLen(50).Comment("電話"),
		field.String("source").Default("").MaxRuneLen(50).Comment("來源"),
	}
}

func (Customer) Edges() []ent.Edge {
	return []ent.Edge{edge.To("quotes", Quote.Type).Annotations(entsql.OnDelete(entsql.Restrict))}
}

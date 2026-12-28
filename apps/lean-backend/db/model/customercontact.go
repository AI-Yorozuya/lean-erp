package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：客戶聯絡人
type CustomerContact struct {
	ent.Schema
}

func (CustomerContact) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (CustomerContact) Fields() []ent.Field {
	return []ent.Field{
		field.Int("customer_id").Comment("客戶"),
		field.Int("position").Positive().Comment("第幾個"),
		field.String("name").NotEmpty().MaxRuneLen(50).Comment("姓名"),
		field.String("title").Default("").MaxRuneLen(50).Comment("職稱"),
		field.String("phone").Default("").MaxRuneLen(50).Comment("電話"),
		field.String("line_id").Default("").MaxRuneLen(50).Comment("LINE"),
		field.String("email").Default("").MaxRuneLen(100).Comment("email"),
	}
}

func (CustomerContact) Edges() []ent.Edge {
	return []ent.Edge{edge.From("customer", Customer.Type).Ref("contacts").Field("customer_id").Unique().Required()}
}

func (CustomerContact) Indexes() []ent.Index {
	return []ent.Index{index.Fields("customer_id", "position").Unique()}
}

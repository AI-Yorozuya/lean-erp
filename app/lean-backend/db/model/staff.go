package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/mixin"
)

// 資料：員工
type Staff struct {
	ent.Schema
}

func (Staff) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (Staff) Fields() []ent.Field {
	return []ent.Field{
		field.String("username").Unique().NotEmpty().MaxRuneLen(150).Comment("帳號"),
		field.String("password_hash").Sensitive().Comment("密碼的雜湊"),
		field.String("display_name").NotEmpty().MaxRuneLen(50).Comment("姓名"),
		field.Enum("role").Values("ADMIN", "BOSS", "SALES", "WORKER", "ACCOUNTANT").Comment("角色"),
		field.Bool("active").Default(true).Comment("在職"),
	}
}

func (Staff) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("refresh_tokens", RefreshToken.Type).Annotations(entsql.OnDelete(entsql.Cascade)),
		edge.To("quotes", Quote.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("sales_orders", SalesOrder.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("production_steps", ProductionStep.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("receipts", Receipt.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
		edge.To("book_closings", BookClosing.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (Staff) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "staff"}}
}

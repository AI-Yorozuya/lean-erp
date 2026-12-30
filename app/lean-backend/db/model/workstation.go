package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/mixin"
)

// 資料：站別
type WorkStation struct {
	ent.Schema
}

func (WorkStation) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (WorkStation) Fields() []ent.Field {
	return []ent.Field{
		field.String("name").Unique().NotEmpty().MaxRuneLen(20).Comment("名稱"),
		field.Int("position").Positive().Comment("第幾個"),
		field.Bool("active").Default(true).Comment("使用中"),
	}
}

func (WorkStation) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("production_steps", ProductionStep.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

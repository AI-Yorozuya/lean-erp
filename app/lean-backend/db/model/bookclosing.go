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

// 資料：關帳紀錄
type BookClosing struct {
	ent.Schema
}

func (BookClosing) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (BookClosing) Fields() []ent.Field {
	date := map[string]string{dialect.Postgres: "date"}
	return []ent.Field{
		field.Time("month").SchemaType(date).Immutable().Comment("月份，存那個月的 1 日"),
		field.Enum("action").Values("CLOSE", "REOPEN").Immutable().Comment("關帳或重開"),
		field.Time("closed_through").Optional().Nillable().SchemaType(date).Immutable().Comment("這一筆之後關到哪個月，存那個月的 1 日；都沒關是空的"),
		field.Int("staff_id").Immutable().Comment("按的人"),
		field.String("reason").Default("").MaxRuneLen(200).Immutable().Comment("重開的原因"),
	}
}

func (BookClosing) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("staff", Staff.Type).Ref("book_closings").Field("staff_id").Unique().Required().Immutable(),
	}
}

func (BookClosing) Indexes() []ent.Index {
	return []ent.Index{index.Fields("staff_id"), index.Fields("month")}
}

func (BookClosing) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"book_closings_reopen_needs_reason": "action <> 'REOPEN' OR reason <> ''",
		"book_closings_month_is_first_day":  "EXTRACT(DAY FROM month) = 1",
	}}}
}

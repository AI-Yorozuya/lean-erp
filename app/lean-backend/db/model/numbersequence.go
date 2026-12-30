package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：發號
type NumberSequence struct {
	ent.Schema
}

func (NumberSequence) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (NumberSequence) Fields() []ent.Field {
	return []ent.Field{
		field.String("doc_type").NotEmpty().MaxRuneLen(30).Comment("哪種單"),
		field.String("period").MaxRuneLen(10).Comment("期間"),
		field.Int("last_no").Positive().Comment("發到第幾號"),
	}
}

func (NumberSequence) Indexes() []ent.Index {
	return []ent.Index{index.Fields("doc_type", "period").Unique()}
}

package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/mixin"
)

// 資料：寄件匣
type OutboxMessage struct {
	ent.Schema
}

func (OutboxMessage) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (OutboxMessage) Fields() []ent.Field {
	return []ent.Field{
		field.String("system").NotEmpty().MaxRuneLen(50).Comment("外部系統"),
		field.String("to").NotEmpty().MaxRuneLen(200).Comment("送給誰"),
		field.String("subject").Default("").MaxRuneLen(200).Comment("標題"),
		field.Text("body").Comment("內容"),
		field.Bool("sent").Default(false).Comment("真的送出去了"),
		field.Text("error").Default("").Comment("沒送成的原因"),
	}
}

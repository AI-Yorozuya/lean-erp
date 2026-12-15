package model

import (
	"entgo.io/ent"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：登入中的裝置
type RefreshToken struct {
	ent.Schema
}

func (RefreshToken) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (RefreshToken) Fields() []ent.Field {
	return []ent.Field{
		field.Int("staff_id").Immutable().Comment("員工"),
		field.String("token_hash").Unique().Immutable().Sensitive().Comment("token 的雜湊"),
		field.String("family").Immutable().Comment("同一次登入的編號"),
		field.Time("login_time").Immutable().Comment("登入時間"),
		field.Time("expire_time").Immutable().Comment("過期時間"),
		field.Time("used_time").Optional().Nillable().Comment("用過的時間"),
	}
}

func (RefreshToken) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("staff", Staff.Type).Ref("refresh_tokens").Field("staff_id").Unique().Required().Immutable(),
	}
}

func (RefreshToken) Indexes() []ent.Index {
	return []ent.Index{index.Fields("staff_id"), index.Fields("family"), index.Fields("expire_time")}
}

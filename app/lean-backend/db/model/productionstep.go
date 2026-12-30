package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"entgo.io/ent/schema/mixin"
)

// 資料：訂單要走的站
type ProductionStep struct {
	ent.Schema
}

func (ProductionStep) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (ProductionStep) Fields() []ent.Field {
	return []ent.Field{
		field.Int("sales_order_id").Immutable().Comment("訂單"),
		field.Int("work_station_id").Immutable().Comment("站別"),
		field.Int("staff_id").Optional().Nillable().Comment("完成的人"),
		field.Time("finish_time").Optional().Nillable().Comment("完成的時間"),
	}
}

func (ProductionStep) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("sales_order", SalesOrder.Type).Ref("production_steps").Field("sales_order_id").Unique().Required().Immutable(),
		edge.From("work_station", WorkStation.Type).Ref("production_steps").Field("work_station_id").Unique().Required().Immutable(),
		edge.From("staff", Staff.Type).Ref("production_steps").Field("staff_id").Unique(),
	}
}

func (ProductionStep) Indexes() []ent.Index {
	return []ent.Index{index.Fields("sales_order_id", "work_station_id").Unique(), index.Fields("work_station_id"), index.Fields("staff_id", "finish_time")}
}

func (ProductionStep) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"production_steps_finished_by_someone": "(staff_id IS NULL) = (finish_time IS NULL)",
	}}}
}

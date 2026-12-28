package model

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/mixin"
)

// 資料：公司資料
type CompanyProfile struct {
	ent.Schema
}

func (CompanyProfile) Mixin() []ent.Mixin {
	return []ent.Mixin{mixin.Time{}}
}

func (CompanyProfile) Fields() []ent.Field {
	return []ent.Field{
		field.String("name").Immutable().NotEmpty().MaxRuneLen(100).Comment("公司名稱"),
		field.String("tax_id").Immutable().Default("").MaxRuneLen(8).Comment("統編"),
		field.String("phone").Immutable().Default("").MaxRuneLen(50).Comment("電話"),
		field.String("address").Immutable().Default("").MaxRuneLen(200).Comment("地址"),
		field.String("terms").Immutable().Default("").MaxRuneLen(500).Comment("固定說明"),
		field.Int("cai_mm2").Immutable().Default(90000).Positive().Comment("一才多大（平方公厘）"),
		field.Bytes("stamp_image").Immutable().Optional().Comment("公司章"),
		field.String("stamp_content_type").Immutable().Default("").MaxRuneLen(50).Comment("公司章的圖檔格式"),
	}
}

func (CompanyProfile) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("quotes", Quote.Type).Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (CompanyProfile) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Checks: map[string]string{
		"company_profiles_stamp_has_type": "(stamp_image IS NULL) = (stamp_content_type = '')",
	}}}
}

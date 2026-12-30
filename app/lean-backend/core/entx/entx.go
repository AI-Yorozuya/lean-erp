// Package entx 是 ent schema 共用的 Hook。
package entx

import (
	"context"
	"strings"

	"entgo.io/ent"
)

// Trim 回傳一個 Hook：存檔前把這些文字欄位的頭尾空白去掉。
func Trim(fields ...string) ent.Hook {
	return func(next ent.Mutator) ent.Mutator {
		return ent.MutateFunc(func(ctx context.Context, m ent.Mutation) (ent.Value, error) {
			for _, name := range fields {
				if value, ok := m.Field(name); ok {
					if text, ok := value.(string); ok {
						if err := m.SetField(name, strings.TrimSpace(text)); err != nil {
							return nil, err
						}
					}
				}
			}
			return next.Mutate(ctx, m)
		})
	}
}

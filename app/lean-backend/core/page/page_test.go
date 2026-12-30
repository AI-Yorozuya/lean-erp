package page

import (
	"context"
	"math"
	"testing"
)

type fakeQuery struct {
	total, limit, offset int
}

func (q *fakeQuery) Count(context.Context) (int, error) { return q.total, nil }
func (q *fakeQuery) Limit(n int) *fakeQuery             { q.limit = n; return q }
func (q *fakeQuery) Offset(n int) *fakeQuery            { q.offset = n; return q }
func (q *fakeQuery) All(context.Context) ([]int, error) {
	var rows []int
	for i := q.offset; i < q.offset+q.limit && i < q.total; i++ {
		rows = append(rows, i)
	}
	return rows, nil
}

func same(n int) int { return n }

func TestPaginate(t *testing.T) {
	cases := []struct {
		name                              string
		total                             int
		params                            Params
		page, size, totalPages, resultLen int
	}{
		{"預設一頁 20 筆", 45, Params{}, 1, 20, 3, 20},
		{"最後一頁不滿", 45, Params{Page: 3}, 3, 20, 3, 5},
		{"page_size 超過 100 夾回 100", 250, Params{PageSize: 500}, 1, 100, 3, 100},
		{"page 小於 1 當成 1", 5, Params{Page: -2}, 1, 20, 1, 5},
		{"沒有資料時 total_pages 是 1", 0, Params{}, 1, 20, 1, 0},
		{"page 超過最後一頁回最後一頁", 45, Params{Page: 99}, 3, 20, 3, 5},
		{"page 大到乘起來會溢位也一樣", 45, Params{Page: math.MaxInt}, 3, 20, 3, 5},
	}
	for _, c := range cases {
		got, err := Paginate(context.Background(), &fakeQuery{total: c.total}, c.params, same)
		if err != nil {
			t.Fatalf("%s：%v", c.name, err)
		}
		if got.Count != c.total || got.Page != c.page || got.PageSize != c.size ||
			got.TotalPages != c.totalPages || len(got.Results) != c.resultLen {
			t.Errorf("%s：得到 %+v", c.name, got)
		}
		if got.Results == nil {
			t.Errorf("%s：results 要是空陣列，不是 null", c.name)
		}
	}
}

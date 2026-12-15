// Package page 是列表的分頁：參數 page、page_size、search，
// 回應 count、page、page_size、total_pages、results。
package page

import "context"

const (
	SizeDefault = 20
	SizeMax     = 100
)

// Params 放進列表端點的輸入 struct（用 embed）；要多的條件就在旁邊加欄位。
type Params struct {
	Page     int    `query:"page" doc:"第幾頁，從 1 開始"`
	PageSize int    `query:"page_size" doc:"一頁幾筆，預設 20、最多 100"`
	Search   string `query:"search" doc:"關鍵字"`
}

// Result 是列表的回應。
type Result[T any] struct {
	Count      int `json:"count"`
	Page       int `json:"page"`
	PageSize   int `json:"page_size"`
	TotalPages int `json:"total_pages"`
	Results    []T `json:"results"`
}

// Query 是 ent 產生的查詢（例如 *gen.ProductQuery）都有的方法。
type Query[E any, Q any] interface {
	Count(ctx context.Context) (int, error)
	Limit(int) Q
	Offset(int) Q
	All(ctx context.Context) ([]E, error)
}

// Paginate 數總筆數、取出這一頁，每一筆用 convert 轉成回應的型別。
// page、page_size 超出範圍時夾回範圍內，不報錯；page 超過最後一頁就回最後一頁。
func Paginate[E, T any, Q Query[E, Q]](ctx context.Context, q Q, p Params, convert func(E) T) (*Result[T], error) {
	pageNo := max(p.Page, 1)
	size := p.PageSize
	if size <= 0 {
		size = SizeDefault
	}
	size = min(size, SizeMax)

	count, err := q.Count(ctx)
	if err != nil {
		return nil, err
	}
	totalPages := max((count+size-1)/size, 1)
	pageNo = min(pageNo, totalPages)
	rows, err := q.Limit(size).Offset((pageNo - 1) * size).All(ctx)
	if err != nil {
		return nil, err
	}
	results := make([]T, len(rows))
	for i, row := range rows {
		results[i] = convert(row)
	}
	return &Result[T]{
		Count:      count,
		Page:       pageNo,
		PageSize:   size,
		TotalPages: totalPages,
		Results:    results,
	}, nil
}

package document

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"lean-backend/core/dbx"
	"lean-backend/core/errs"
)

const (
	taxPercent   = 5
	maxLineCents = 1_000_000_000_000
)

func Today() time.Time {
	now := time.Now().In(time.FixedZone("Asia/Taipei", 8*60*60))
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

type NumberParams struct {
	DocType DocType
	Prefix  string
	Day     time.Time
}

func NextNumber(ctx context.Context, tx *sql.Tx, p NumberParams) (string, error) {
	period := p.Day.Format("200601")
	taken, err := takeNumber(ctx, tx, p.DocType, period)
	if err != nil {
		return "", err
	}
	if len(taken) != 1 {
		return "", fmt.Errorf("發號沒有拿到號碼：%s %s", p.DocType, period)
	}
	return fmt.Sprintf("%s%s-%04d", p.Prefix, period, taken[0]), nil
}

type RecordParams struct {
	DocType     DocType
	DocID       int
	Action      Action
	StaffID     int
	Before      []Field
	After       []Field
	BeforeItems []Item
	AfterItems  []Item
	Total       *int
	Snapshot    any
}

func Record(ctx context.Context, tx *sql.Tx, p RecordParams) error {
	changes := append(diff(p.Before, p.After), diffItems(p.BeforeItems, p.AfterItems)...)
	if len(changes) == 0 && p.Action == Updated {
		return nil
	}
	encoded, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	var snapshot *string
	if p.Snapshot != nil {
		full, err := json.Marshal(p.Snapshot)
		if err != nil {
			return err
		}
		text := string(full)
		snapshot = &text
	}
	return insertLog(ctx, tx, p, string(encoded), snapshot)
}

type VersionsParams struct {
	DocType DocType
	DocID   int
	LogIDs  [2]int
}

func Versions(ctx context.Context, q dbx.Querier, p VersionsParams) (older, newer *Version, err error) {
	found, err := selectVersions(ctx, q, p)
	if err != nil {
		return nil, nil, err
	}
	if len(found) != 2 {
		return nil, nil, errs.NotFound("找不到這兩個版本，或其中一個沒有完整內容")
	}
	return &found[0], &found[1], nil
}

func Pairs(before, after []Item) []Pair {
	matched, used := pairItems(before, after)
	out := make([]Pair, len(after))
	for i, old := range matched {
		out[i] = Pair{Before: old, After: i}
	}
	for i := range before {
		if used[i] {
			continue
		}
		at := 0
		if i > 0 {
			at = 1 + slices.IndexFunc(out, func(p Pair) bool { return p.Before == i-1 })
		}
		out = slices.Insert(out, at, Pair{Before: i, After: -1})
	}
	return out
}

func History(ctx context.Context, q dbx.Querier, docType DocType, docID int) ([]LogOut, error) {
	rows, err := selectLogs(ctx, q, docType, docID)
	if err != nil {
		return nil, err
	}
	out := make([]LogOut, len(rows))
	for i, row := range rows {
		out[i] = LogOut{ID: row.ID, Time: row.Time, Action: row.Action, ActionLabel: actionLabel(docType, row.Action), StaffName: row.StaffName, Total: row.Total, TotalBefore: row.Before, Comparable: row.Comparable}
		if err := json.Unmarshal(row.Changes, &out[i].Changes); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func diff(before, after []Field) []Change {
	old := map[string]string{}
	for _, f := range before {
		old[f.Name] = f.Value
	}
	changes := []Change{}
	seen := map[string]bool{}
	for _, f := range after {
		seen[f.Name] = true
		if old[f.Name] != f.Value {
			changes = append(changes, Change{Kind: Edited, Field: f.Name, Before: old[f.Name], After: f.Value})
		}
	}
	for _, f := range before {
		if !seen[f.Name] && f.Value != "" {
			changes = append(changes, Change{Kind: Edited, Field: f.Name, Before: f.Value})
		}
	}
	return changes
}

func diffItems(before, after []Item) []Change {
	pairs, used := pairItems(before, after)
	names := repeated(before, after)
	changes := []Change{}
	for i, item := range after {
		if pairs[i] < 0 {
			changes = append(changes, Change{Kind: Added, Item: item.Name, After: item.Summary})
			continue
		}
		old := before[pairs[i]]
		for _, change := range diff(old.Fields, item.Fields) {
			change.Item = old.Name
			if names[old.Name] && old.Detail != "" {
				change.Item += " " + old.Detail
			}
			changes = append(changes, change)
		}
	}
	for i, item := range before {
		if !used[i] {
			changes = append(changes, Change{Kind: Removed, Item: item.Name, Before: item.Summary})
		}
	}
	return changes
}

func pairItems(before, after []Item) (pairs []int, used []bool) {
	pairs, used = make([]int, len(after)), make([]bool, len(before))
	for i := range pairs {
		pairs[i] = -1
	}
	for level := 0; ; level++ {
		waiting := map[string][]int{}
		for i, item := range before {
			if key, ok := item.key(level); ok && !used[i] {
				waiting[key] = append(waiting[key], i)
			}
		}
		if len(waiting) == 0 {
			return pairs, used
		}
		for i, item := range after {
			key, ok := item.key(level)
			if !ok || pairs[i] >= 0 || len(waiting[key]) == 0 {
				continue
			}
			pairs[i] = waiting[key][0]
			waiting[key] = waiting[key][1:]
			used[pairs[i]] = true
		}
	}
}

func (item Item) key(level int) (string, bool) {
	if level == 0 {
		return fmt.Sprintf("%q", item.Fields), true
	}
	if level > len(item.Keys) {
		return "", false
	}
	return item.Keys[level-1], true
}

func repeated(lists ...[]Item) map[string]bool {
	out := map[string]bool{}
	for _, items := range lists {
		seen := map[string]bool{}
		for _, item := range items {
			out[item.Name] = out[item.Name] || seen[item.Name]
			seen[item.Name] = true
		}
	}
	return out
}

func (b LineBody) sized() bool {
	switch b.Pricing {
	case Area:
		return b.WidthMM > 0 && b.HeightMM > 0
	case Length:
		return b.LengthMM > 0
	case Weight:
		return b.WeightGrams > 0
	}
	return true
}

func (b LineBody) cleaned() LineBody {
	b.Name, b.Spec, b.Unit = strings.TrimSpace(b.Name), strings.TrimSpace(b.Spec), strings.TrimSpace(b.Unit)
	if b.Pricing != Area {
		b.WidthMM, b.HeightMM, b.MinCaiHundredths = 0, 0, 0
	}
	if b.Pricing != Length {
		b.LengthMM = 0
	}
	if b.Pricing != Weight {
		b.WeightGrams = 0
	}
	return b
}

func (b LineBody) priced(caiMM2 int) LineOut {
	out := LineOut{
		Name: b.Name, Spec: b.Spec, Pricing: b.Pricing, WidthMM: b.WidthMM, HeightMM: b.HeightMM, LengthMM: b.LengthMM,
		WeightGrams: b.WeightGrams, MinCaiHundredths: b.MinCaiHundredths, PieceCents: b.UnitPriceCents, Unit: b.Unit,
		QuantityHundredths: b.QuantityHundredths, UnitPriceCents: b.UnitPriceCents, ItemID: b.ItemID,
	}
	switch b.Pricing {
	case Area:
		out.CaiHundredths = max(rounded(b.WidthMM*b.HeightMM*100, caiMM2), b.MinCaiHundredths)
		out.PieceCents = rounded(out.CaiHundredths*b.UnitPriceCents, 100)
	case Length:
		out.PieceCents = rounded(b.LengthMM*b.UnitPriceCents, 1000)
	case Weight:
		out.PieceCents = rounded(b.WeightGrams*b.UnitPriceCents, 1000)
	}
	out.Amount = rounded(out.PieceCents*b.QuantityHundredths, 100*100)
	return out
}

func rounded(value, unit int) int {
	return (value + unit/2) / unit
}

func CheckLines(lines []LineBody) error {
	if len(lines) == 0 {
		return errs.BadRequest("至少要有一個品項", "ITEMS_REQUIRED")
	}
	for i, line := range lines {
		if strings.TrimSpace(line.Name) == "" {
			return errs.BadRequest(fmt.Sprintf("第 %d 項的品名要填", i+1), "ITEM_NAME_REQUIRED")
		}
		if !line.sized() {
			return errs.BadRequest(fmt.Sprintf("第 %d 項照%s算，尺寸要填", i+1, PricingLabel(line.Pricing)), "ITEM_SIZE_REQUIRED")
		}
	}
	return nil
}

func CleanLines(lines []LineBody, caiMM2 int) ([]LineBody, error) {
	out := make([]LineBody, len(lines))
	for i, line := range lines {
		out[i] = line.cleaned()
		if line.QuantityHundredths > 0 && out[i].priced(caiMM2).PieceCents > maxLineCents*100/line.QuantityHundredths {
			return nil, errs.BadRequest(fmt.Sprintf("第 %d 項的金額太大，檢查一下尺寸、數量和單價", i+1), "AMOUNT_TOO_LARGE")
		}
	}
	return out, nil
}

type Totals struct {
	Lines    []LineOut
	Subtotal int
	Tax      int
}

type TotalsParams struct {
	Lines       []LineBody
	CaiMM2      int
	TaxIncluded bool
}

func TotalsOf(p TotalsParams) Totals {
	out := Totals{Lines: make([]LineOut, len(p.Lines))}
	for i, line := range p.Lines {
		out.Lines[i] = line.priced(p.CaiMM2)
		out.Subtotal += out.Lines[i].Amount
	}
	if !p.TaxIncluded {
		out.Tax = rounded(out.Subtotal*taxPercent, 100)
	}
	return out
}

func MonthOf(day time.Time) time.Time {
	return time.Date(day.Year(), day.Month(), 1, 0, 0, 0, 0, time.UTC)
}

func ClosedThrough(ctx context.Context, q dbx.Querier) (*time.Time, error) {
	rows, err := selectClosedThrough(ctx, q)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return rows[0].ClosedThrough, nil
}

func LockBooks(ctx context.Context, tx *sql.Tx) error {
	return lockBooksToClose(ctx, tx)
}

func CheckOpen(ctx context.Context, tx *sql.Tx, day time.Time) error {
	if err := lockBooksToWrite(ctx, tx); err != nil {
		return err
	}
	closed, err := ClosedThrough(ctx, tx)
	if err != nil {
		return err
	}
	if closed != nil && !MonthOf(day).After(*closed) {
		return errs.Conflict(fmt.Sprintf("%d 年 %d 月已經關帳了，要改請記在還沒關帳的月份", day.Year(), int(day.Month())), "MONTH_CLOSED")
	}
	return nil
}

package quote

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entcustomer "lean-backend/db/gen/customer"
	"lean-backend/db/gen/predicate"
	entquote "lean-backend/db/gen/quote"
	"lean-backend/db/gen/quoteitem"
	"lean-backend/db/store"
)

const (
	numberPrefix = "Q"
	taxPercent   = 5
	maxLineCents = 1_000_000_000_000
)

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

type QuoteItemParams struct {
	Name               string
	Spec               string
	Pricing            Pricing
	WidthMM            int
	HeightMM           int
	LengthMM           int
	WeightGrams        int
	MinCaiHundredths   int
	Unit               string
	QuantityHundredths int
	UnitPriceCents     int
	ItemID             int
}

func (p QuoteItemParams) sized() bool {
	switch p.Pricing {
	case Area:
		return p.WidthMM > 0 && p.HeightMM > 0
	case Length:
		return p.LengthMM > 0
	case Weight:
		return p.WeightGrams > 0
	}
	return true
}

func (p QuoteItemParams) cleaned() QuoteItemParams {
	if p.Pricing != Area {
		p.WidthMM, p.HeightMM, p.MinCaiHundredths = 0, 0, 0
	}
	if p.Pricing != Length {
		p.LengthMM = 0
	}
	if p.Pricing != Weight {
		p.WeightGrams = 0
	}
	return p
}

type line struct {
	cai    int
	piece  int
	amount int
}

func (p QuoteItemParams) line(caiMM2 int) line {
	out := line{piece: p.UnitPriceCents}
	switch p.Pricing {
	case Area:
		out.cai = max(rounded(p.WidthMM*p.HeightMM*100, caiMM2), p.MinCaiHundredths)
		out.piece = rounded(out.cai*p.UnitPriceCents, 100)
	case Length:
		out.piece = rounded(p.LengthMM*p.UnitPriceCents, 1000)
	case Weight:
		out.piece = rounded(p.WeightGrams*p.UnitPriceCents, 1000)
	}
	out.amount = rounded(out.piece*p.QuantityHundredths, 100*100)
	return out
}

func (p QuoteItemParams) tooLarge(caiMM2 int) bool {
	return p.line(caiMM2).piece > maxLineCents*100/p.QuantityHundredths
}

type SaveParams struct {
	ID           int
	ByID         int
	CustomerID   int
	QuoteDate    string
	ValidUntil   string
	Delivery     string
	PaymentTerms string
	Note         string
	TaxIncluded  bool
	Items        []QuoteItemParams
}

type dates struct {
	quote      time.Time
	validUntil *time.Time
}

func (p SaveParams) check() (*dates, error) {
	if p.CustomerID == 0 {
		return nil, errs.BadRequest("要選客戶", "CUSTOMER_REQUIRED")
	}
	if len(p.Items) == 0 {
		return nil, errs.BadRequest("至少要有一個品項", "ITEMS_REQUIRED")
	}
	for i, item := range p.Items {
		if strings.TrimSpace(item.Name) == "" {
			return nil, errs.BadRequest(fmt.Sprintf("第 %d 項的品名要填", i+1), "ITEM_NAME_REQUIRED")
		}
		if !item.sized() {
			return nil, errs.BadRequest(fmt.Sprintf("第 %d 項照%s算，尺寸要填", i+1, pricingLabel(item.Pricing)), "ITEM_SIZE_REQUIRED")
		}
	}
	day, err := time.Parse(dateFormat, p.QuoteDate)
	if err != nil {
		return nil, errs.BadRequest("報價日不對", "QUOTE_DATE_INVALID")
	}
	out := &dates{quote: day}
	if p.ValidUntil != "" {
		until, err := time.Parse(dateFormat, p.ValidUntil)
		if err != nil {
			return nil, errs.BadRequest("有效期不對", "VALID_UNTIL_INVALID")
		}
		if until.Before(day) {
			return nil, errs.BadRequest("有效期不能早於報價日", "VALID_UNTIL_INVALID")
		}
		out.validUntil = &until
	}
	return out, nil
}

func (s *Service) Create(ctx context.Context, p SaveParams) (*QuoteOut, error) {
	d, err := p.check()
	if err != nil {
		return nil, err
	}
	var out *QuoteOut
	err = s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		if err := checkCustomer(ctx, client, p.CustomerID); err != nil {
			return err
		}
		number, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.Quote, Prefix: numberPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		current, err := settings(ctx, client)
		if err != nil {
			return err
		}
		created, err := client.Quote.Create().SetCaiMm2(current.CaiMM2).
			SetNumber(number).SetCustomerID(p.CustomerID).SetStaffID(p.ByID).
			SetQuoteDate(d.quote).SetNillableValidUntil(d.validUntil).
			SetDelivery(strings.TrimSpace(p.Delivery)).SetPaymentTerms(strings.TrimSpace(p.PaymentTerms)).SetNote(strings.TrimSpace(p.Note)).SetTaxIncluded(p.TaxIncluded).
			Save(ctx)
		if err != nil {
			return err
		}
		if err := insertItems(ctx, client, created, p.Items); err != nil {
			return err
		}
		if out, err = load(ctx, client, created.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.Quote, DocID: created.ID, Action: document.Created, StaffID: p.ByID,
			After: auditFields(*out), AfterItems: auditItems(*out), Total: &out.Total, Snapshot: out,
		})
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Service) Update(ctx context.Context, p SaveParams) (*QuoteOut, error) {
	d, err := p.check()
	if err != nil {
		return nil, err
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Updated}, func(client *gen.Client, before *gen.Quote) error {
		if before.Status != Draft {
			return errs.Conflict("只有草稿可以改，這張已經是「"+statusLabel(before.Status)+"」；要改請作廢後重開一張", "QUOTE_LOCKED")
		}
		if p.CustomerID != before.CustomerID {
			if err := checkCustomer(ctx, client, p.CustomerID); err != nil {
				return err
			}
		}
		update := client.Quote.UpdateOneID(p.ID).
			SetCustomerID(p.CustomerID).SetQuoteDate(d.quote).
			SetDelivery(strings.TrimSpace(p.Delivery)).SetPaymentTerms(strings.TrimSpace(p.PaymentTerms)).SetNote(strings.TrimSpace(p.Note)).SetTaxIncluded(p.TaxIncluded)
		if d.validUntil == nil {
			update.ClearValidUntil()
		} else {
			update.SetValidUntil(*d.validUntil)
		}
		if err := update.Exec(ctx); err != nil {
			return err
		}
		if _, err := client.QuoteItem.Delete().Where(quoteitem.QuoteID(p.ID)).Exec(ctx); err != nil {
			return err
		}
		return insertItems(ctx, client, before, p.Items)
	})
}

type MoveParams struct {
	ID   int
	ByID int
	To   Status
}

func (s *Service) Move(ctx context.Context, p MoveParams) (*QuoteOut, error) {
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Moved}, func(client *gen.Client, before *gen.Quote) error {
		if !canMove(before.Status, p.To) {
			return errs.Conflict("「"+statusLabel(before.Status)+"」的報價單不能改成「"+statusLabel(p.To)+"」", "STATUS_NOT_ALLOWED")
		}
		update := client.Quote.UpdateOneID(p.ID).SetStatus(p.To)
		if p.To == Sent {
			if err := keepParties(ctx, client, update, before.CustomerID); err != nil {
				return err
			}
		}
		return update.Exec(ctx)
	})
}

func keepParties(ctx context.Context, client *gen.Client, update *gen.QuoteUpdateOne, customerID int) error {
	profile, err := company.Latest(ctx, client)
	if gen.IsNotFound(err) {
		return errs.Conflict("還沒填公司名稱，不能送出；請老闆先到「公司資料」填好", "COMPANY_REQUIRED")
	}
	if err != nil {
		return err
	}
	buyer, err := currentBuyer(ctx, client, customerID)
	if err != nil {
		return err
	}
	update.SetCompanyProfileID(profile.ID).
		SetCustomerName(buyer.Name).SetCustomerTaxID(buyer.TaxID).SetCustomerContact(buyer.Contact).SetCustomerPhone(buyer.Phone)
	return nil
}

func canMove(from, to Status) bool {
	switch to {
	case Sent:
		return from == Draft
	case Won:
		return from == Sent || from == Lost
	case Lost:
		return from == Sent || from == Won
	}
	return false
}

type CancelParams struct {
	ID     int
	ByID   int
	Reason string
}

func (s *Service) Cancel(ctx context.Context, p CancelParams) (*QuoteOut, error) {
	reason := strings.TrimSpace(p.Reason)
	if reason == "" {
		return nil, errs.BadRequest("作廢要填原因", "REASON_REQUIRED")
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Cancelled}, func(client *gen.Client, before *gen.Quote) error {
		if before.Status == Cancelled {
			return errs.Conflict("這張已經作廢了", "ALREADY_CANCELLED")
		}
		return client.Quote.UpdateOneID(p.ID).SetStatus(Cancelled).SetCancelReason(reason).Exec(ctx)
	})
}

type PrintParams struct {
	ID   int
	ByID int
}

func (s *Service) Print(ctx context.Context, p PrintParams) (*PrintOut, error) {
	var out PrintOut
	printed, err := s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Printed}, func(client *gen.Client, before *gen.Quote) error {
		if before.Status == Cancelled {
			return errs.Conflict("作廢的報價單不能印", "PRINT_NOT_ALLOWED")
		}
		if before.PrintTime == nil {
			if err := client.Quote.UpdateOneID(p.ID).SetPrintTime(time.Now()).Exec(ctx); err != nil {
				return err
			}
		}
		if before.Status == Draft {
			return currentParties(ctx, client, before, &out)
		}
		return keptParties(ctx, client, before, &out)
	})
	if err != nil {
		return nil, err
	}
	out.Quote = *printed
	return &out, nil
}

func currentParties(ctx context.Context, client *gen.Client, e *gen.Quote, out *PrintOut) error {
	profile, err := company.Latest(ctx, client)
	if err != nil && !gen.IsNotFound(err) {
		return err
	}
	if err == nil {
		out.Company = company.ToProfileOut(profile)
		out.Company.Stamp = ""
	}
	buyer, err := currentBuyer(ctx, client, e.CustomerID)
	if err != nil {
		return err
	}
	out.Customer = *buyer
	return nil
}

func currentBuyer(ctx context.Context, client *gen.Client, customerID int) (*PrintCustomer, error) {
	found, err := customer.WithContacts(ctx, client, customerID)
	if err != nil {
		return nil, err
	}
	contact, phone := customer.Reach(found)
	return &PrintCustomer{Name: found.Name, TaxID: found.TaxID, Contact: contact, Phone: phone}, nil
}

func keptParties(ctx context.Context, client *gen.Client, e *gen.Quote, out *PrintOut) error {
	profile, err := client.CompanyProfile.Get(ctx, *e.CompanyProfileID)
	if err != nil {
		return err
	}
	out.Company = company.ToProfileOut(profile)
	out.Customer = PrintCustomer{Name: e.CustomerName, TaxID: e.CustomerTaxID, Contact: e.CustomerContact, Phone: e.CustomerPhone}
	return nil
}

type DeleteParams struct {
	ID   int
	ByID int
}

func (s *Service) Delete(ctx context.Context, p DeleteParams) error {
	return s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		locked, err := lock(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if locked.Status != Draft {
			return errs.Conflict("只有草稿可以刪，送出過的只能作廢", "DELETE_NOT_ALLOWED")
		}
		if locked.PrintTime != nil {
			return errs.Conflict("印過的草稿不能刪，只能作廢", "DELETE_NOT_ALLOWED")
		}
		before, err := load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if err := client.Quote.DeleteOneID(p.ID).Exec(ctx); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.Quote, DocID: p.ID, Action: document.Deleted, StaffID: p.ByID,
			Before: append([]document.Field{{Name: "單號", Value: before.Number}}, auditFields(*before)...), BeforeItems: auditItems(*before),
		})
	})
}

type CompareParams struct {
	ID     int
	LogIDs [2]int
}

func (s *Service) Compare(ctx context.Context, p CompareParams) (*CompareOut, error) {
	older, newer, err := document.Versions(ctx, s.DB.Q(), document.VersionsParams{DocType: document.Quote, DocID: p.ID, LogIDs: p.LogIDs})
	if err != nil {
		return nil, err
	}
	before, err := toVersionOut(older)
	if err != nil {
		return nil, err
	}
	after, err := toVersionOut(newer)
	if err != nil {
		return nil, err
	}
	return &CompareOut{Before: *before, After: *after, Items: document.Pairs(auditItems(before.Quote), auditItems(after.Quote))}, nil
}

type changeParams struct {
	ID     int
	ByID   int
	Action document.Action
}

func (s *Service) change(ctx context.Context, p changeParams, apply func(client *gen.Client, before *gen.Quote) error) (*QuoteOut, error) {
	var after *QuoteOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		locked, err := lock(ctx, client, p.ID)
		if err != nil {
			return err
		}
		before, err := load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if err := apply(client, locked); err != nil {
			return err
		}
		if after, err = load(ctx, client, p.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.Quote, DocID: p.ID, Action: p.Action, StaffID: p.ByID,
			Before: auditFields(*before), After: auditFields(*after), BeforeItems: auditItems(*before), AfterItems: auditItems(*after), Total: &after.Total, Snapshot: after,
		})
	})
	if err != nil {
		return nil, err
	}
	return after, nil
}

func lock(ctx context.Context, client *gen.Client, id int) (*gen.Quote, error) {
	found, err := client.Quote.Query().Where(entquote.ID(id)).ForUpdate().Only(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這張報價單")
	}
	return found, err
}

func withDetails(query *gen.QuoteQuery) *gen.QuoteQuery {
	return query.WithCustomer().WithStaff().WithItems(func(items *gen.QuoteItemQuery) {
		items.Order(gen.Asc(quoteitem.FieldPosition))
	})
}

func load(ctx context.Context, client *gen.Client, id int) (*QuoteOut, error) {
	found, err := withDetails(client.Quote.Query().Where(entquote.ID(id))).Only(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這張報價單")
	}
	if err != nil {
		return nil, err
	}
	out := toQuoteOut(found, totalsOf(found))
	return &out, nil
}

type totals struct {
	lines    []line
	subtotal int
	tax      int
}

func totalsOf(e *gen.Quote) totals {
	out := totals{lines: make([]line, len(e.Edges.Items))}
	for i, item := range e.Edges.Items {
		out.lines[i] = QuoteItemParams{
			Pricing: item.Pricing, WidthMM: item.WidthMm, HeightMM: item.HeightMm, LengthMM: item.LengthMm, WeightGrams: item.WeightGrams,
			MinCaiHundredths: item.MinCaiHundredths, QuantityHundredths: item.QuantityHundredths, UnitPriceCents: item.UnitPriceCents,
		}.line(e.CaiMm2)
		out.subtotal += out.lines[i].amount
	}
	if !e.TaxIncluded {
		out.tax = rounded(out.subtotal*taxPercent, 100)
	}
	return out
}

func rounded(value, unit int) int {
	return (value + unit/2) / unit
}

func (s *Service) Settings(ctx context.Context) (*SettingsOut, error) {
	return settings(ctx, s.Ent)
}

func settings(ctx context.Context, client *gen.Client) (*SettingsOut, error) {
	profile, err := company.Latest(ctx, client)
	if gen.IsNotFound(err) {
		return &SettingsOut{CaiMM2: company.CaiDefault}, nil
	}
	if err != nil {
		return nil, err
	}
	return &SettingsOut{CaiMM2: profile.CaiMm2}, nil
}

func (s *Service) Get(ctx context.Context, id int) (*QuoteOut, error) {
	return load(ctx, s.Ent, id)
}

func (s *Service) History(ctx context.Context, id int) ([]document.LogOut, error) {
	return document.History(ctx, s.DB.Q(), document.Quote, id)
}

type LastPriceParams struct {
	CustomerID int
	ItemIDs    []int
}

func (s *Service) LastPrices(ctx context.Context, p LastPriceParams) ([]LastPriceOut, error) {
	rows, err := selectLastPrices(ctx, s.DB.Q(), p)
	if err != nil {
		return nil, err
	}
	out := make([]LastPriceOut, len(rows))
	for i, row := range rows {
		out[i] = toLastPriceOut(row)
	}
	return out, nil
}

type ListParams struct {
	page.Params
	Status     string
	CustomerID int
}

func (s *Service) List(ctx context.Context, p ListParams) (*QuoteList, error) {
	query := withDetails(s.Ent.Quote.Query()).Order(gen.Desc(entquote.FieldQuoteDate), gen.Desc(entquote.FieldID))
	found, exact, err := s.matching(ctx, strings.TrimSpace(p.Search))
	if err != nil {
		return nil, err
	}
	if p.CustomerID != 0 {
		found = append(found, entquote.CustomerIDEQ(p.CustomerID))
	}
	counts, err := s.countByStatus(ctx, found)
	if err != nil {
		return nil, err
	}
	query = query.Where(found...)
	switch {
	case exact, p.Status == "ALL":
	case p.Status == "" || p.Status == "ACTIVE":
		query = query.Where(entquote.StatusNEQ(Cancelled))
	default:
		query = query.Where(entquote.StatusEQ(Status(p.Status)))
	}
	result, err := page.Paginate(ctx, query, p.Params, rowOf)
	if err != nil {
		return nil, err
	}
	return &QuoteList{Result: result, Counts: counts}, nil
}

func (s *Service) matching(ctx context.Context, search string) (found []predicate.Quote, exact bool, err error) {
	if search == "" {
		return nil, false, nil
	}
	number := entquote.NumberEqualFold(search)
	exact, err = s.Ent.Quote.Query().Where(number).Exist(ctx)
	if err != nil {
		return nil, false, err
	}
	if exact {
		return []predicate.Quote{number}, true, nil
	}
	return []predicate.Quote{entquote.Or(
		entquote.NumberContainsFold(search),
		entquote.HasCustomerWith(entcustomer.NameContainsFold(search)),
		entquote.HasItemsWith(quoteitem.Or(quoteitem.NameContainsFold(search), quoteitem.SpecContainsFold(search))),
	)}, false, nil
}

func (s *Service) countByStatus(ctx context.Context, found []predicate.Quote) (map[string]int, error) {
	var rows []struct {
		Status Status
		Count  int
	}
	if err := s.Ent.Quote.Query().Where(found...).GroupBy(entquote.FieldStatus).Aggregate(gen.Count()).Scan(ctx, &rows); err != nil {
		return nil, err
	}
	counts := map[string]int{"ACTIVE": 0}
	for _, row := range rows {
		counts[string(row.Status)] = row.Count
		if row.Status != Cancelled {
			counts["ACTIVE"] += row.Count
		}
	}
	return counts, nil
}

func rowOf(e *gen.Quote) QuoteRow {
	return toQuoteRow(toQuoteOut(e, totalsOf(e)))
}

func checkCustomer(ctx context.Context, client *gen.Client, id int) error {
	found, err := client.Customer.Get(ctx, id)
	if gen.IsNotFound(err) {
		return errs.BadRequest("找不到這個客戶", "CUSTOMER_NOT_FOUND")
	}
	if err != nil {
		return err
	}
	if !found.Active {
		return errs.Conflict("「"+found.Name+"」停用了，不能選；要用先到「客戶」啟用", "CUSTOMER_INACTIVE")
	}
	return nil
}

func insertItems(ctx context.Context, client *gen.Client, quote *gen.Quote, items []QuoteItemParams) error {
	builders := make([]*gen.QuoteItemCreate, len(items))
	for i, raw := range items {
		item := raw.cleaned()
		if item.tooLarge(quote.CaiMm2) {
			return errs.BadRequest(fmt.Sprintf("第 %d 項的金額太大，檢查一下尺寸、數量和單價", i+1), "AMOUNT_TOO_LARGE")
		}
		builders[i] = client.QuoteItem.Create().
			SetQuoteID(quote.ID).SetPosition(i + 1).
			SetName(strings.TrimSpace(item.Name)).SetSpec(strings.TrimSpace(item.Spec)).
			SetPricing(item.Pricing).SetWidthMm(item.WidthMM).SetHeightMm(item.HeightMM).SetLengthMm(item.LengthMM).
			SetWeightGrams(item.WeightGrams).SetMinCaiHundredths(item.MinCaiHundredths).
			SetUnit(strings.TrimSpace(item.Unit)).SetQuantityHundredths(item.QuantityHundredths).SetUnitPriceCents(item.UnitPriceCents)
		if item.ItemID != 0 {
			builders[i].SetItemID(item.ItemID)
		}
	}
	return client.QuoteItem.CreateBulk(builders...).Exec(ctx)
}

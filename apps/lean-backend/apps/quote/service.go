package quote

import (
	"context"
	"database/sql"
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
	"lean-backend/db/gen/salesorder"
	"lean-backend/db/store"
)

const numberPrefix = "Q"

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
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
	Items        []document.LineBody
}

type dates struct {
	quote      time.Time
	validUntil *time.Time
}

func (p SaveParams) check() (*dates, error) {
	if p.CustomerID == 0 {
		return nil, errs.BadRequest("要選客戶", "CUSTOMER_REQUIRED")
	}
	if err := document.CheckLines(p.Items); err != nil {
		return nil, err
	}
	day, err := time.Parse(document.DateFormat, p.QuoteDate)
	if err != nil {
		return nil, errs.BadRequest("報價日不對", "QUOTE_DATE_INVALID")
	}
	out := &dates{quote: day}
	if p.ValidUntil != "" {
		until, err := time.Parse(document.DateFormat, p.ValidUntil)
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
		if err := customer.CheckActive(ctx, client, p.CustomerID); err != nil {
			return err
		}
		number, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.Quote, Prefix: numberPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		caiMM2, err := company.CaiNow(ctx, client)
		if err != nil {
			return err
		}
		created, err := client.Quote.Create().SetCaiMm2(caiMM2).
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
			After: auditFields(*out), AfterItems: document.LineItems(out.Items), Total: &out.Total, Snapshot: out,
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
		if before.Status != Quoting {
			return errs.Conflict("報價中才能改，這張已經是「"+statusLabel(before.Status)+"」", "QUOTE_LOCKED")
		}
		if p.CustomerID != before.CustomerID {
			if err := customer.CheckActive(ctx, client, p.CustomerID); err != nil {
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

type OrderedParams struct {
	ID   int
	ByID int
}

func Win(ctx context.Context, tx *sql.Tx, p OrderedParams) error {
	_, err := changeIn(ctx, tx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Moved}, func(client *gen.Client, before *gen.Quote) error {
		if before.Status == Cancelled {
			return errs.Conflict("作廢的報價單不能轉成訂單", "QUOTE_CANCELLED")
		}
		if before.Status == Won {
			return nil
		}
		buyer, err := currentBuyer(ctx, client, before.CustomerID)
		if err != nil {
			return err
		}
		update := client.Quote.UpdateOneID(p.ID).SetStatus(Won).
			SetCustomerName(buyer.Name).SetCustomerTaxID(buyer.TaxID).SetCustomerContact(buyer.Contact).SetCustomerPhone(buyer.Phone)
		profile, err := company.Latest(ctx, client)
		if err != nil && !gen.IsNotFound(err) {
			return err
		}
		if err == nil {
			update.SetCompanyProfileID(profile.ID)
		}
		return update.Exec(ctx)
	})
	return err
}

func Reopen(ctx context.Context, tx *sql.Tx, p OrderedParams) error {
	_, err := changeIn(ctx, tx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Moved}, func(client *gen.Client, before *gen.Quote) error {
		ordered, err := client.SalesOrder.Query().Where(salesorder.QuoteID(p.ID), salesorder.StatusNEQ(salesorder.StatusCANCELLED)).Exist(ctx)
		if err != nil || ordered || before.Status != Won {
			return err
		}
		return client.Quote.UpdateOneID(p.ID).SetStatus(Quoting).ClearCompanyProfileID().
			SetCustomerName("").SetCustomerTaxID("").SetCustomerContact("").SetCustomerPhone("").Exec(ctx)
	})
	return err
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
		if before.Status == Won {
			return errs.Conflict("這張報價單已經有訂單，要先取消訂單，或刪掉訂單草稿", "QUOTE_HAS_ORDER")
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
		if before.Status == Quoting {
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

func currentCompany(ctx context.Context, client *gen.Client) (company.ProfileOut, error) {
	profile, err := company.Latest(ctx, client)
	if gen.IsNotFound(err) {
		return company.ProfileOut{}, errs.Conflict("還沒填公司名稱，不能列印；請老闆先到「公司資料」填好", "COMPANY_REQUIRED")
	}
	if err != nil {
		return company.ProfileOut{}, err
	}
	return company.ToProfileOut(profile), nil
}

func currentParties(ctx context.Context, client *gen.Client, e *gen.Quote, out *PrintOut) error {
	profile, err := currentCompany(ctx, client)
	if err != nil {
		return err
	}
	buyer, err := currentBuyer(ctx, client, e.CustomerID)
	if err != nil {
		return err
	}
	out.Company, out.Customer = profile, *buyer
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
	out.Customer = PrintCustomer{Name: e.CustomerName, TaxID: e.CustomerTaxID, Contact: e.CustomerContact, Phone: e.CustomerPhone}
	if e.CompanyProfileID == nil {
		profile, err := currentCompany(ctx, client)
		out.Company = profile
		return err
	}
	profile, err := client.CompanyProfile.Get(ctx, *e.CompanyProfileID)
	if err != nil {
		return err
	}
	out.Company = company.ToProfileOut(profile)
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
		if locked.Status != Quoting {
			return errs.Conflict("報價中才能刪，這張已經是「"+statusLabel(locked.Status)+"」", "DELETE_NOT_ALLOWED")
		}
		if locked.PrintTime != nil {
			return errs.Conflict("印過的不能刪，只能作廢", "DELETE_NOT_ALLOWED")
		}
		ordered, err := client.SalesOrder.Query().Where(salesorder.QuoteID(p.ID)).Exist(ctx)
		if err != nil {
			return err
		}
		if ordered {
			return errs.Conflict("轉過訂單的不能刪，只能作廢", "DELETE_NOT_ALLOWED")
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
			Before: append([]document.Field{{Name: "單號", Value: before.Number}}, auditFields(*before)...), BeforeItems: document.LineItems(before.Items),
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
	return &CompareOut{Before: *before, After: *after, Items: document.Pairs(document.LineItems(before.Quote.Items), document.LineItems(after.Quote.Items))}, nil
}

type changeParams struct {
	ID     int
	ByID   int
	Action document.Action
}

func (s *Service) change(ctx context.Context, p changeParams, apply func(client *gen.Client, before *gen.Quote) error) (*QuoteOut, error) {
	var after *QuoteOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		var err error
		after, err = changeIn(ctx, tx, p, apply)
		return err
	})
	if err != nil {
		return nil, err
	}
	return after, nil
}

func changeIn(ctx context.Context, tx *sql.Tx, p changeParams, apply func(client *gen.Client, before *gen.Quote) error) (*QuoteOut, error) {
	client := store.InTx(tx)
	locked, err := lock(ctx, client, p.ID)
	if err != nil {
		return nil, err
	}
	before, err := load(ctx, client, p.ID)
	if err != nil {
		return nil, err
	}
	if err := apply(client, locked); err != nil {
		return nil, err
	}
	after, err := load(ctx, client, p.ID)
	if err != nil {
		return nil, err
	}
	if p.Action == document.Moved && before.Status == after.Status {
		return after, nil
	}
	return after, document.Record(ctx, tx, document.RecordParams{
		DocType: document.Quote, DocID: p.ID, Action: p.Action, StaffID: p.ByID,
		Before: auditFields(*before), After: auditFields(*after), BeforeItems: document.LineItems(before.Items), AfterItems: document.LineItems(after.Items), Total: &after.Total, Snapshot: after,
	})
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

func totalsOf(e *gen.Quote) document.Totals {
	lines := make([]document.LineBody, len(e.Edges.Items))
	for i, item := range e.Edges.Items {
		lines[i] = ToLineBody(item)
	}
	return document.TotalsOf(document.TotalsParams{Lines: lines, CaiMM2: e.CaiMm2, TaxIncluded: e.TaxIncluded})
}

func (s *Service) Settings(ctx context.Context) (*SettingsOut, error) {
	caiMM2, err := company.CaiNow(ctx, s.Ent)
	if err != nil {
		return nil, err
	}
	return &SettingsOut{CaiMM2: caiMM2}, nil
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
	QuoteID    int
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

func insertItems(ctx context.Context, client *gen.Client, quote *gen.Quote, items []document.LineBody) error {
	lines, err := document.CleanLines(items, quote.CaiMm2)
	if err != nil {
		return err
	}
	builders := make([]*gen.QuoteItemCreate, len(lines))
	for i, line := range lines {
		builders[i] = client.QuoteItem.Create().
			SetQuoteID(quote.ID).SetPosition(i + 1).
			SetName(line.Name).SetSpec(line.Spec).
			SetPricing(quoteitem.Pricing(line.Pricing)).SetWidthMm(line.WidthMM).SetHeightMm(line.HeightMM).SetLengthMm(line.LengthMM).
			SetWeightGrams(line.WeightGrams).SetMinCaiHundredths(line.MinCaiHundredths).
			SetUnit(line.Unit).SetQuantityHundredths(line.QuantityHundredths).SetUnitPriceCents(line.UnitPriceCents)
		if line.ItemID != 0 {
			builders[i].SetItemID(line.ItemID)
		}
	}
	return client.QuoteItem.CreateBulk(builders...).Exec(ctx)
}

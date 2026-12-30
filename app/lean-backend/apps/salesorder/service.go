package salesorder

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"

	entsql "entgo.io/ent/dialect/sql"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/apps/quote"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entcustomer "lean-backend/db/gen/customer"
	"lean-backend/db/gen/predicate"
	"lean-backend/db/gen/productionstep"
	entquote "lean-backend/db/gen/quote"
	"lean-backend/db/gen/quoteitem"
	entorder "lean-backend/db/gen/salesorder"
	"lean-backend/db/gen/salesorderitem"
	"lean-backend/db/gen/workstation"
	"lean-backend/db/store"
)

const (
	numberPrefix = "SO"
	draftPrefix  = "TSO"
)

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

type SaveParams struct {
	ID   int
	ByID int
	SalesOrderBody
}

func parseDue(raw string, position int) (*time.Time, error) {
	if raw == "" {
		return nil, nil
	}
	day, err := time.Parse(document.DateFormat, raw)
	if err != nil {
		return nil, errs.BadRequest(fmt.Sprintf("第 %d 項的交期不對", position), "DUE_DATE_INVALID")
	}
	return &day, nil
}

type checked struct {
	orderDate time.Time
	lines     []document.LineBody
	dues      []*time.Time
}

func (p SaveParams) check() (*checked, error) {
	if p.CustomerID == 0 {
		return nil, errs.BadRequest("要選客戶", "CUSTOMER_REQUIRED")
	}
	out := &checked{lines: make([]document.LineBody, len(p.Items)), dues: make([]*time.Time, len(p.Items))}
	for i, item := range p.Items {
		due, err := parseDue(item.DueDate, i+1)
		if err != nil {
			return nil, err
		}
		out.lines[i], out.dues[i] = item.LineBody, due
	}
	if err := document.CheckLines(out.lines); err != nil {
		return nil, err
	}
	day, err := time.Parse(document.DateFormat, p.OrderDate)
	if err != nil {
		return nil, errs.BadRequest("訂單日不對", "ORDER_DATE_INVALID")
	}
	out.orderDate = day
	return out, nil
}

func (s *Service) Create(ctx context.Context, p SaveParams) (*SalesOrderOut, error) {
	c, err := p.check()
	if err != nil {
		return nil, err
	}
	return s.add(ctx, p.ByID, func(tx *sql.Tx, client *gen.Client, draftNumber string) (*gen.SalesOrder, error) {
		if err := customer.CheckActive(ctx, client, p.CustomerID); err != nil {
			return nil, err
		}
		caiMM2, err := company.CaiNow(ctx, client)
		if err != nil {
			return nil, err
		}
		created, err := client.SalesOrder.Create().
			SetDraftNumber(draftNumber).SetCustomerID(p.CustomerID).SetStaffID(p.ByID).SetCaiMm2(caiMM2).SetOrderDate(c.orderDate).
			SetCustomerPo(strings.TrimSpace(p.CustomerPO)).SetShipAddress(strings.TrimSpace(p.ShipAddress)).
			SetPaymentTerms(strings.TrimSpace(p.PaymentTerms)).SetTaxIncluded(p.TaxIncluded).
			Save(ctx)
		if err != nil {
			return nil, err
		}
		if err := insertItems(ctx, client, created, c.lines, c.dues); err != nil {
			return nil, err
		}
		return created, planStations(ctx, tx, client, created, p.WorkStationIDs)
	})
}

type ConvertParams struct {
	QuoteID int
	ByID    int
	Again   bool
}

func (s *Service) Convert(ctx context.Context, p ConvertParams) (*SalesOrderOut, error) {
	return s.add(ctx, p.ByID, func(tx *sql.Tx, client *gen.Client, draftNumber string) (*gen.SalesOrder, error) {
		if err := quote.Win(ctx, tx, quote.OrderedParams{ID: p.QuoteID, ByID: p.ByID}); err != nil {
			return nil, err
		}
		if !p.Again {
			if err := checkNotConverted(ctx, client, p.QuoteID); err != nil {
				return nil, err
			}
		}
		source, err := client.Quote.Get(ctx, p.QuoteID)
		if err != nil {
			return nil, err
		}
		buyer, err := client.Customer.Get(ctx, source.CustomerID)
		if err != nil {
			return nil, err
		}
		items, err := client.QuoteItem.Query().Where(quoteitem.QuoteID(source.ID)).Order(gen.Asc(quoteitem.FieldPosition)).All(ctx)
		if err != nil {
			return nil, err
		}
		created, err := client.SalesOrder.Create().
			SetDraftNumber(draftNumber).SetQuoteID(source.ID).SetCustomerID(source.CustomerID).SetStaffID(source.StaffID).SetCaiMm2(source.CaiMm2).SetOrderDate(document.Today()).
			SetShipAddress(customer.ShipTo(buyer)).SetPaymentTerms(source.PaymentTerms).SetTaxIncluded(source.TaxIncluded).
			Save(ctx)
		if err != nil {
			return nil, err
		}
		lines := make([]document.LineBody, len(items))
		for i, item := range items {
			lines[i] = quote.ToLineBody(item)
		}
		if err := insertItems(ctx, client, created, lines, make([]*time.Time, len(lines))); err != nil {
			return nil, err
		}
		return created, planStations(ctx, tx, client, created, nil)
	})
}

func checkNotConverted(ctx context.Context, client *gen.Client, quoteID int) error {
	found, err := client.SalesOrder.Query().Where(entorder.QuoteID(quoteID), entorder.StatusNEQ(Cancelled)).Order(gen.Asc(entorder.FieldID)).All(ctx)
	if err != nil {
		return err
	}
	if len(found) == 0 {
		return nil
	}
	numbers := make([]string, len(found))
	for i, order := range found {
		numbers[i] = NumberOf(order)
	}
	return errs.Conflict("這張報價單已經有訂單 "+strings.Join(numbers, "、"), "QUOTE_ALREADY_ORDERED")
}

func (s *Service) add(ctx context.Context, byID int, create func(tx *sql.Tx, client *gen.Client, draftNumber string) (*gen.SalesOrder, error)) (*SalesOrderOut, error) {
	var out *SalesOrderOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		draftNumber, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.SalesOrderDraft, Prefix: draftPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		created, err := create(tx, client, draftNumber)
		if err != nil {
			return err
		}
		if out, err = Load(ctx, client, created.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.SalesOrder, DocID: created.ID, Action: document.Created, StaffID: byID,
			After: auditFields(*out), AfterItems: auditItems(*out), Total: &out.Total, Snapshot: out,
		})
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Service) Update(ctx context.Context, p SaveParams) (*SalesOrderOut, error) {
	c, err := p.check()
	if err != nil {
		return nil, err
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Updated}, func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error {
		if before.Status != Draft {
			return errs.Conflict("只有草稿可以改全部內容，這張已經是「"+statusLabel(before.Status)+"」", "ORDER_LOCKED")
		}
		if p.CustomerID != before.CustomerID {
			if before.QuoteID != nil {
				return errs.Conflict("從報價單轉來的訂單不能換客戶", "CUSTOMER_LOCKED")
			}
			if err := customer.CheckActive(ctx, client, p.CustomerID); err != nil {
				return err
			}
		}
		if err := client.SalesOrder.UpdateOneID(p.ID).
			SetCustomerID(p.CustomerID).SetOrderDate(c.orderDate).
			SetCustomerPo(strings.TrimSpace(p.CustomerPO)).SetShipAddress(strings.TrimSpace(p.ShipAddress)).
			SetPaymentTerms(strings.TrimSpace(p.PaymentTerms)).SetTaxIncluded(p.TaxIncluded).
			Exec(ctx); err != nil {
			return err
		}
		if _, err := client.SalesOrderItem.Delete().Where(salesorderitem.SalesOrderID(p.ID)).Exec(ctx); err != nil {
			return err
		}
		if err := insertItems(ctx, client, before, c.lines, c.dues); err != nil {
			return err
		}
		return changeStations(ctx, client, before, p.WorkStationIDs)
	})
}

type AdjustParams struct {
	ID             int
	ByID           int
	Items          []AdjustItemBody
	WorkStationIDs []int
}

func (s *Service) Adjust(ctx context.Context, p AdjustParams) (*SalesOrderOut, error) {
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Updated}, func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error {
		if before.Status != Confirmed {
			return errs.Conflict("已確認的訂單才用這裡改數量、交期和站別，這張是「"+statusLabel(before.Status)+"」", "ADJUST_NOT_ALLOWED")
		}
		items, err := client.SalesOrderItem.Query().Where(salesorderitem.SalesOrderID(p.ID)).Order(gen.Asc(salesorderitem.FieldPosition)).All(ctx)
		if err != nil {
			return err
		}
		if len(items) != len(p.Items) {
			return errs.BadRequest("品項的數目跟訂單不一樣，重新整理再改一次", "ITEMS_MISMATCH")
		}
		if err := checkQuantities(items, p.Items); err != nil {
			return err
		}
		lines := make([]document.LineBody, len(items))
		for i, item := range items {
			lines[i] = ToItemBody(item)
			lines[i].QuantityHundredths = p.Items[i].QuantityHundredths
		}
		if _, err := document.CleanLines(lines, before.CaiMm2); err != nil {
			return err
		}
		for i, item := range items {
			due, err := parseDue(p.Items[i].DueDate, i+1)
			if err != nil {
				return err
			}
			update := client.SalesOrderItem.UpdateOneID(item.ID).SetQuantityHundredths(p.Items[i].QuantityHundredths)
			if due == nil {
				update.ClearDueDate()
			} else {
				update.SetDueDate(*due)
			}
			if err := update.Exec(ctx); err != nil {
				return err
			}
		}
		return changeStations(ctx, client, before, p.WorkStationIDs)
	})
}

func planStations(ctx context.Context, tx *sql.Tx, client *gen.Client, order *gen.SalesOrder, wanted []int) error {
	if wanted != nil {
		return changeStations(ctx, client, order, wanted)
	}
	last, err := SelectLastStations(ctx, tx, order.CustomerID)
	if err != nil {
		return err
	}
	ids := make([]int, len(last))
	for i, station := range last {
		ids[i] = station.ID
	}
	return changeStations(ctx, client, order, ids)
}

func changeStations(ctx context.Context, client *gen.Client, order *gen.SalesOrder, wanted []int) error {
	if wanted == nil {
		return nil
	}
	steps, err := client.ProductionStep.Query().Where(productionstep.SalesOrderID(order.ID)).WithWorkStation().All(ctx)
	if err != nil {
		return err
	}
	add, kept, changed := clean(wanted), make([]int, len(steps)), false
	for i, step := range steps {
		kept[i] = step.WorkStationID
		if at := slices.Index(add, step.WorkStationID); at >= 0 {
			add = slices.Delete(add, at, at+1)
			continue
		}
		if step.FinishTime != nil {
			return errs.Conflict(fmt.Sprintf("「%s」已經做完了，先退回才能拿掉", step.Edges.WorkStation.Name), "STEP_FINISHED")
		}
		changed = true
		if err := client.ProductionStep.DeleteOneID(step.ID).Exec(ctx); err != nil {
			return err
		}
	}
	if !changed && len(add) == 0 {
		return nil
	}
	if order.Status == Confirmed {
		owing, err := client.SalesOrderItem.Query().Where(salesorderitem.SalesOrderID(order.ID), func(q *entsql.Selector) {
			q.Where(entsql.ColumnsLT(salesorderitem.FieldShippedHundredths, salesorderitem.FieldQuantityHundredths))
		}).Exist(ctx)
		if err != nil {
			return err
		}
		if !owing {
			return errs.Conflict("這張訂單已經出完了，不能再改站別", "ORDER_DONE")
		}
	}
	if order.ProductionStarted && len(wanted) == 0 {
		return errs.BadRequest("已經開始生產，至少要勾一站", "STATION_REQUIRED")
	}
	return addSteps(ctx, client, stepsParams{OrderID: order.ID, StationIDs: add, Kept: kept})
}

func clean(ids []int) []int {
	return slices.Compact(slices.Sorted(slices.Values(ids)))
}

type stepsParams struct {
	OrderID    int
	StationIDs []int
	Kept       []int
}

func addSteps(ctx context.Context, client *gen.Client, p stepsParams) error {
	if len(p.StationIDs) == 0 {
		return nil
	}
	allowed, err := client.WorkStation.Query().Where(workstation.IDIn(p.StationIDs...), workstation.Or(workstation.Active(true), workstation.IDIn(p.Kept...))).Count(ctx)
	if err != nil {
		return err
	}
	if allowed != len(p.StationIDs) {
		return errs.BadRequest("有一站不存在或停用了，重新整理再選一次", "STATION_NOT_ACTIVE")
	}
	builders := make([]*gen.ProductionStepCreate, len(p.StationIDs))
	for i, id := range p.StationIDs {
		builders[i] = client.ProductionStep.Create().SetSalesOrderID(p.OrderID).SetWorkStationID(id)
	}
	return client.ProductionStep.CreateBulk(builders...).Exec(ctx)
}

type StartParams struct {
	ID   int
	ByID int
}

func (s *Service) StartProduction(ctx context.Context, p StartParams) error {
	_, err := s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Moved}, func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error {
		if before.Status != Confirmed {
			return errs.Conflict("已確認的訂單才能生產", "ORDER_NOT_CONFIRMED")
		}
		if before.ProductionStarted {
			return errs.Conflict("這張訂單已經開始生產了", "PRODUCTION_STARTED")
		}
		order, err := WithDetails(client.SalesOrder.Query()).Where(entorder.ID(p.ID)).Only(ctx)
		if err != nil {
			return err
		}
		if stageOf(order) == Done {
			return errs.Conflict("這張訂單已經出完了", "ORDER_DONE")
		}
		if len(order.Edges.ProductionSteps) == 0 {
			return errs.BadRequest("還沒選站別，先在訂單明細勾要經過的站", "STATION_REQUIRED")
		}
		return client.SalesOrder.UpdateOneID(p.ID).SetProductionStarted(true).Exec(ctx)
	})
	return err
}

func checkQuantities(items []*gen.SalesOrderItem, wanted []AdjustItemBody) error {
	total := 0
	for i, item := range items {
		if wanted[i].QuantityHundredths < item.ShippedHundredths {
			return errs.Conflict(fmt.Sprintf("第 %d 項已經出了 %s，數量不能比這個少", i+1, document.Decimal(item.ShippedHundredths, 100)), "QUANTITY_BELOW_SHIPPED")
		}
		total += wanted[i].QuantityHundredths
	}
	if total == 0 {
		return errs.BadRequest("每一項都是 0；整張不要了，請按「取消訂單」", "QUANTITY_REQUIRED")
	}
	return nil
}

type ConfirmParams struct {
	ID   int
	ByID int
}

func (s *Service) Confirm(ctx context.Context, p ConfirmParams) (*SalesOrderOut, error) {
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Moved}, func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error {
		if before.Status != Draft {
			return errs.Conflict("只有草稿可以確認，這張是「"+statusLabel(before.Status)+"」", "STATUS_NOT_ALLOWED")
		}
		number, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.SalesOrder, Prefix: numberPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		return client.SalesOrder.UpdateOneID(p.ID).SetStatus(Confirmed).SetNumber(number).Exec(ctx)
	})
}

type CancelParams struct {
	ID     int
	ByID   int
	Reason string
}

func (s *Service) Cancel(ctx context.Context, p CancelParams) (*SalesOrderOut, error) {
	reason := strings.TrimSpace(p.Reason)
	if reason == "" {
		return nil, errs.BadRequest("取消要填原因", "REASON_REQUIRED")
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Cancelled}, func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error {
		if before.Status != Confirmed {
			return errs.Conflict("已確認的訂單才能取消，這張是「"+statusLabel(before.Status)+"」", "CANCEL_NOT_ALLOWED")
		}
		shipped, err := client.SalesOrderItem.Query().Where(salesorderitem.SalesOrderID(p.ID), salesorderitem.ShippedHundredthsGT(0)).Exist(ctx)
		if err != nil {
			return err
		}
		if shipped {
			return errs.Conflict("出過貨的訂單不能取消，要先作廢它的銷貨單", "ORDER_SHIPPED")
		}
		if err := client.SalesOrder.UpdateOneID(p.ID).SetStatus(Cancelled).SetCancelReason(reason).Exec(ctx); err != nil {
			return err
		}
		return reopenQuote(ctx, tx, before, p.ByID)
	})
}

func reopenQuote(ctx context.Context, tx *sql.Tx, order *gen.SalesOrder, byID int) error {
	if order.QuoteID == nil {
		return nil
	}
	return quote.Reopen(ctx, tx, quote.OrderedParams{ID: *order.QuoteID, ByID: byID})
}

type DeleteParams struct {
	ID   int
	ByID int
}

func (s *Service) Delete(ctx context.Context, p DeleteParams) error {
	return s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		locked, err := Lock(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if locked.Status != Draft {
			return errs.Conflict("只有草稿可以刪，確認過的只能取消", "DELETE_NOT_ALLOWED")
		}
		before, err := Load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if err := client.SalesOrder.DeleteOneID(p.ID).Exec(ctx); err != nil {
			return err
		}
		if err := reopenQuote(ctx, tx, locked, p.ByID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.SalesOrder, DocID: p.ID, Action: document.Deleted, StaffID: p.ByID,
			Before: auditFields(*before), BeforeItems: auditItems(*before),
		})
	})
}

type changeParams struct {
	ID     int
	ByID   int
	Action document.Action
}

func (s *Service) change(ctx context.Context, p changeParams, apply func(tx *sql.Tx, client *gen.Client, before *gen.SalesOrder) error) (*SalesOrderOut, error) {
	var after *SalesOrderOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		locked, err := Lock(ctx, client, p.ID)
		if err != nil {
			return err
		}
		before, err := Load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		if err := apply(tx, client, locked); err != nil {
			return err
		}
		if after, err = Load(ctx, client, p.ID); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.SalesOrder, DocID: p.ID, Action: p.Action, StaffID: p.ByID,
			Before: auditFields(*before), After: auditFields(*after), BeforeItems: auditItems(*before), AfterItems: auditItems(*after), Total: &after.Total, Snapshot: after,
		})
	})
	if err != nil {
		return nil, err
	}
	return after, nil
}

func notFound(err error) error {
	if gen.IsNotFound(err) {
		return errs.NotFound("找不到這張訂單")
	}
	return err
}

func Lock(ctx context.Context, client *gen.Client, id int) (*gen.SalesOrder, error) {
	found, err := client.SalesOrder.Query().Where(entorder.ID(id)).ForUpdate().Only(ctx)
	return found, notFound(err)
}

func WithDetails(query *gen.SalesOrderQuery) *gen.SalesOrderQuery {
	return query.WithCustomer().WithStaff().WithQuote().WithItems(func(items *gen.SalesOrderItemQuery) {
		items.Order(gen.Asc(salesorderitem.FieldPosition))
	}).WithProductionSteps(func(steps *gen.ProductionStepQuery) {
		steps.WithWorkStation().WithStaff().Order(productionstep.ByWorkStationField(workstation.FieldPosition), gen.Asc(productionstep.FieldID))
	})
}

func Load(ctx context.Context, client *gen.Client, id int) (*SalesOrderOut, error) {
	found, err := WithDetails(client.SalesOrder.Query().Where(entorder.ID(id))).Only(ctx)
	if err != nil {
		return nil, notFound(err)
	}
	out := toSalesOrderOut(found, totalsOf(found))
	return &out, nil
}

func totalsOf(e *gen.SalesOrder) document.Totals {
	lines := make([]document.LineBody, len(e.Edges.Items))
	for i, item := range e.Edges.Items {
		lines[i] = ToItemBody(item)
	}
	return document.TotalsOf(document.TotalsParams{Lines: lines, CaiMM2: e.CaiMm2, TaxIncluded: e.TaxIncluded})
}

func (s *Service) Get(ctx context.Context, id int) (*SalesOrderOut, error) {
	return Load(ctx, s.Ent, id)
}

func (s *Service) History(ctx context.Context, id int) ([]document.LogOut, error) {
	return document.History(ctx, s.DB.Q(), document.SalesOrder, id)
}

type CompareParams struct {
	ID     int
	LogIDs [2]int
}

func (s *Service) Compare(ctx context.Context, p CompareParams) (*SalesOrderCompareOut, error) {
	older, newer, err := document.Versions(ctx, s.DB.Q(), document.VersionsParams{DocType: document.SalesOrder, DocID: p.ID, LogIDs: p.LogIDs})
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
	return &SalesOrderCompareOut{Before: *before, After: *after, Items: document.Pairs(auditItems(before.Order), auditItems(after.Order))}, nil
}

type ListParams struct {
	page.Params
	Status     string
	CustomerID int
	QuoteID    int
}

func (s *Service) List(ctx context.Context, p ListParams) (*SalesOrderList, error) {
	found, exact, err := s.matching(ctx, strings.TrimSpace(p.Search))
	if err != nil {
		return nil, err
	}
	if p.CustomerID != 0 {
		found = append(found, entorder.CustomerIDEQ(p.CustomerID))
	}
	if p.QuoteID != 0 {
		found = append(found, entorder.QuoteIDEQ(p.QuoteID))
	}
	counts, err := s.countByStage(ctx, found)
	if err != nil {
		return nil, err
	}
	query := WithDetails(s.Ent.SalesOrder.Query()).Order(gen.Desc(entorder.FieldOrderDate), gen.Desc(entorder.FieldID)).Where(found...)
	switch {
	case exact, p.Status == "ALL":
	case p.Status == "" || p.Status == "ACTIVE":
		query = query.Where(entorder.StatusNEQ(Cancelled))
	default:
		query = query.Where(inStage(Stage(p.Status)))
	}
	result, err := page.Paginate(ctx, query, p.Params, RowOf)
	if err != nil {
		return nil, err
	}
	return &SalesOrderList{Result: result, Counts: counts}, nil
}

func (s *Service) matching(ctx context.Context, search string) (found []predicate.SalesOrder, exact bool, err error) {
	if search == "" {
		return nil, false, nil
	}
	number := entorder.Or(entorder.NumberEqualFold(search), entorder.DraftNumberEqualFold(search))
	exact, err = s.Ent.SalesOrder.Query().Where(number).Exist(ctx)
	if err != nil {
		return nil, false, err
	}
	if exact {
		return []predicate.SalesOrder{number}, true, nil
	}
	return []predicate.SalesOrder{Mentions(search)}, false, nil
}

func Mentions(search string) predicate.SalesOrder {
	return entorder.Or(
		entorder.NumberContainsFold(search),
		entorder.And(entorder.StatusEQ(Draft), entorder.DraftNumberContainsFold(search)),
		entorder.CustomerPoContainsFold(search),
		entorder.HasQuoteWith(entquote.NumberEqualFold(search)),
		entorder.HasCustomerWith(entcustomer.NameContainsFold(search)),
		entorder.HasItemsWith(salesorderitem.Or(salesorderitem.NameContainsFold(search), salesorderitem.SpecContainsFold(search))),
	)
}

func inStage(stage Stage) predicate.SalesOrder {
	shipped := entorder.HasItemsWith(salesorderitem.ShippedHundredthsGT(0))
	owing := entorder.HasItemsWith(predicate.SalesOrderItem(entsql.FieldsLT(salesorderitem.FieldShippedHundredths, salesorderitem.FieldQuantityHundredths)))
	switch stage {
	case Waiting:
		return entorder.And(entorder.StatusEQ(Confirmed), entorder.Not(shipped))
	case Partial:
		return entorder.And(entorder.StatusEQ(Confirmed), shipped, owing)
	case Done:
		return entorder.And(entorder.StatusEQ(Confirmed), shipped, entorder.Not(owing))
	}
	return entorder.StatusEQ(Status(stage))
}

func (s *Service) countByStage(ctx context.Context, found []predicate.SalesOrder) (map[string]int, error) {
	counts := map[string]int{"ACTIVE": 0}
	for _, stage := range []Stage{Stage(Draft), Waiting, Partial, Done, Stage(Cancelled)} {
		count, err := s.Ent.SalesOrder.Query().Where(found...).Where(inStage(stage)).Count(ctx)
		if err != nil {
			return nil, err
		}
		counts[string(stage)] = count
		if stage != Stage(Cancelled) {
			counts["ACTIVE"] += count
		}
	}
	return counts, nil
}

func RowOf(e *gen.SalesOrder) SalesOrderRow {
	out := toSalesOrderOut(e, totalsOf(e))
	due := ""
	for _, item := range out.Items {
		waiting := out.Stage == Done || item.ShippedHundredths < item.QuantityHundredths
		if waiting && item.DueDate != "" && (due == "" || item.DueDate < due) {
			due = item.DueDate
		}
	}
	return SalesOrderRow{
		ID: out.ID, Number: out.Number, CustomerName: out.CustomerName, StaffName: out.StaffName, OrderDate: out.OrderDate,
		DueDate: due, Overdue: out.Status == Confirmed && out.Stage != Done && due != "" && due < document.Today().Format(document.DateFormat),
		Stage: out.Stage, StatusLabel: out.StageLabel, ItemsText: document.LinesText(linesOf(out)), Total: out.Total,
		Production: out.Production, ProductionLabel: ProductionLabel(out.Production),
	}
}

func insertItems(ctx context.Context, client *gen.Client, order *gen.SalesOrder, items []document.LineBody, dues []*time.Time) error {
	lines, err := document.CleanLines(items, order.CaiMm2)
	if err != nil {
		return err
	}
	builders := make([]*gen.SalesOrderItemCreate, len(lines))
	for i, line := range lines {
		builders[i] = client.SalesOrderItem.Create().
			SetSalesOrderID(order.ID).SetPosition(i + 1).
			SetName(line.Name).SetSpec(line.Spec).
			SetPricing(salesorderitem.Pricing(line.Pricing)).SetWidthMm(line.WidthMM).SetHeightMm(line.HeightMM).SetLengthMm(line.LengthMM).
			SetWeightGrams(line.WeightGrams).SetMinCaiHundredths(line.MinCaiHundredths).
			SetUnit(line.Unit).SetQuantityHundredths(line.QuantityHundredths).SetUnitPriceCents(line.UnitPriceCents).
			SetNillableDueDate(dues[i])
		if line.ItemID != 0 {
			builders[i].SetItemID(line.ItemID)
		}
	}
	return client.SalesOrderItem.CreateBulk(builders...).Exec(ctx)
}

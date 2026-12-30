package delivery

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"lean-backend/apps/company"
	"lean-backend/apps/customer"
	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entnote "lean-backend/db/gen/deliverynote"
	"lean-backend/db/gen/deliverynoteitem"
	"lean-backend/db/gen/predicate"
	entorder "lean-backend/db/gen/salesorder"
	"lean-backend/db/gen/salesorderitem"
	"lean-backend/db/store"
)

const numberPrefix = "DN"

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

func parseShipDate(raw string) (time.Time, error) {
	day, err := time.Parse(document.DateFormat, raw)
	if err != nil {
		return time.Time{}, errs.BadRequest("出貨日不對", "SHIP_DATE_INVALID")
	}
	return day, nil
}

type CreateParams struct {
	SalesOrderID int
	ByID         int
	NoteBody
}

func (s *Service) Create(ctx context.Context, p CreateParams) (*NoteOut, error) {
	return s.add(ctx, p, func(context.Context, *gen.Client, *gen.SalesOrder) (*NoteBody, error) {
		return &p.NoteBody, nil
	})
}

type ShipAllParams struct {
	SalesOrderID int
	ByID         int
	ShipDate     string
}

func (s *Service) ShipAll(ctx context.Context, p ShipAllParams) (*NoteOut, error) {
	return s.add(ctx, CreateParams{SalesOrderID: p.SalesOrderID, ByID: p.ByID}, func(ctx context.Context, client *gen.Client, order *gen.SalesOrder) (*NoteBody, error) {
		body, err := everythingLeft(ctx, client, order)
		if err != nil {
			return nil, err
		}
		body.ShipDate = p.ShipDate
		return body, nil
	})
}

func (s *Service) Blank(ctx context.Context, orderID int) (*NoteBody, error) {
	order, err := s.Ent.SalesOrder.Get(ctx, orderID)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這張訂單")
	}
	if err != nil {
		return nil, err
	}
	if err := canShip(order); err != nil {
		return nil, err
	}
	body, err := everythingLeft(ctx, s.Ent, order)
	if err != nil {
		return nil, err
	}
	body.ShipDate = document.Today().Format(document.DateFormat)
	return body, nil
}

func canShip(order *gen.SalesOrder) error {
	if order.Status != salesorder.Confirmed {
		return errs.Conflict("已確認的訂單才能出貨", "ORDER_NOT_CONFIRMED")
	}
	return nil
}

func everythingLeft(ctx context.Context, client *gen.Client, order *gen.SalesOrder) (*NoteBody, error) {
	buyer, err := customer.WithContacts(ctx, client, order.CustomerID)
	if err != nil {
		return nil, err
	}
	items, err := orderItems(ctx, client, order.ID)
	if err != nil {
		return nil, err
	}
	body := &NoteBody{ShipAddress: order.ShipAddress}
	body.Contact, body.Phone = customer.Reach(buyer)
	for _, item := range items {
		if left := item.QuantityHundredths - item.ShippedHundredths; left > 0 {
			body.Items = append(body.Items, NoteItemBody{SalesOrderItemID: item.ID, QuantityHundredths: left})
		}
	}
	if len(body.Items) == 0 {
		return nil, errs.Conflict("這張訂單已經出完了", "NOTHING_LEFT")
	}
	return body, nil
}

func (s *Service) add(ctx context.Context, p CreateParams, fill func(ctx context.Context, client *gen.Client, order *gen.SalesOrder) (*NoteBody, error)) (*NoteOut, error) {
	var out *NoteOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		order, err := salesorder.Lock(ctx, client, p.SalesOrderID)
		if err != nil {
			return err
		}
		if err := canShip(order); err != nil {
			return err
		}
		body, err := fill(ctx, client, order)
		if err != nil {
			return err
		}
		day, err := parseShipDate(body.ShipDate)
		if err != nil {
			return err
		}
		if err := document.CheckOpen(ctx, tx, day); err != nil {
			return err
		}
		buyer, err := client.Customer.Get(ctx, order.CustomerID)
		if err != nil {
			return err
		}
		number, err := document.NextNumber(ctx, tx, document.NumberParams{DocType: document.DeliveryNote, Prefix: numberPrefix, Day: document.Today()})
		if err != nil {
			return err
		}
		created, err := client.DeliveryNote.Create().
			SetNumber(number).SetSalesOrderID(order.ID).SetCustomerName(buyer.Name).SetCustomerTaxID(buyer.TaxID).SetShipDate(day).
			SetShipAddress(strings.TrimSpace(body.ShipAddress)).SetContact(strings.TrimSpace(body.Contact)).SetPhone(strings.TrimSpace(body.Phone)).SetNote(strings.TrimSpace(body.Note)).
			Save(ctx)
		if err != nil {
			return err
		}
		if err := putItems(ctx, tx, putParams{Note: created, Items: body.Items}); err != nil {
			return err
		}
		if out, err = load(ctx, client, created.ID); err != nil {
			return err
		}
		if err := client.DeliveryNote.UpdateOneID(created.ID).SetTotal(out.Total).Exec(ctx); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.DeliveryNote, DocID: created.ID, Action: document.Created, StaffID: p.ByID,
			After: auditFields(*out), AfterItems: document.LineItems(linesOf(*out)), Total: &out.Total, Snapshot: out,
		})
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func orderItems(ctx context.Context, client *gen.Client, orderID int) ([]*gen.SalesOrderItem, error) {
	return client.SalesOrderItem.Query().Where(salesorderitem.SalesOrderID(orderID)).Order(gen.Asc(salesorderitem.FieldPosition)).All(ctx)
}

type putParams struct {
	Note  *gen.DeliveryNote
	Items []NoteItemBody
}

func putItems(ctx context.Context, tx *sql.Tx, p putParams) error {
	client := store.InTx(tx)
	if len(p.Items) == 0 {
		return errs.BadRequest("至少要有一項這次出的數量", "ITEMS_REQUIRED")
	}
	wanted := map[int]int{}
	for _, item := range p.Items {
		if _, twice := wanted[item.SalesOrderItemID]; twice {
			return errs.BadRequest("同一個品項不能列兩次", "ITEM_REPEATED")
		}
		wanted[item.SalesOrderItemID] = item.QuantityHundredths
	}
	if _, err := client.DeliveryNoteItem.Delete().Where(deliverynoteitem.DeliveryNoteID(p.Note.ID)).Exec(ctx); err != nil {
		return err
	}
	if err := recountShipped(ctx, tx, p.Note.SalesOrderID); err != nil {
		return err
	}
	items, err := orderItems(ctx, client, p.Note.SalesOrderID)
	if err != nil {
		return err
	}
	builders := []*gen.DeliveryNoteItemCreate{}
	for i, item := range items {
		quantity, ok := wanted[item.ID]
		if !ok {
			continue
		}
		if left := item.QuantityHundredths - item.ShippedHundredths; quantity > left {
			return errs.Conflict(fmt.Sprintf("第 %d 項「%s」只剩 %s 還沒出；客戶要多拿，先改訂單的數量", i+1, item.Name, document.Decimal(left, 100)), "OVER_SHIPPED")
		}
		builders = append(builders, client.DeliveryNoteItem.Create().SetDeliveryNoteID(p.Note.ID).SetSalesOrderItemID(item.ID).SetQuantityHundredths(quantity))
	}
	if len(builders) != len(wanted) {
		return errs.BadRequest("有品項不在這張訂單上，重新整理再試一次", "ITEMS_MISMATCH")
	}
	if err := client.DeliveryNoteItem.CreateBulk(builders...).Exec(ctx); err != nil {
		return err
	}
	return recountShipped(ctx, tx, p.Note.SalesOrderID)
}

type UpdateParams struct {
	ID   int
	ByID int
	NoteBody
}

func (s *Service) Update(ctx context.Context, p UpdateParams) (*NoteOut, error) {
	day, err := parseShipDate(p.ShipDate)
	if err != nil {
		return nil, err
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Updated}, func(tx *sql.Tx, before *gen.DeliveryNote) error {
		if before.Status != Shipped {
			return errs.Conflict("作廢的銷貨單不能改", "NOTE_LOCKED")
		}
		if err := document.CheckOpen(ctx, tx, day); err != nil {
			return err
		}
		if err := store.InTx(tx).DeliveryNote.UpdateOneID(p.ID).
			SetShipDate(day).SetShipAddress(strings.TrimSpace(p.ShipAddress)).
			SetContact(strings.TrimSpace(p.Contact)).SetPhone(strings.TrimSpace(p.Phone)).SetNote(strings.TrimSpace(p.Note)).
			Exec(ctx); err != nil {
			return err
		}
		return putItems(ctx, tx, putParams{Note: before, Items: p.Items})
	})
}

type CancelParams struct {
	ID     int
	ByID   int
	Reason string
}

func (s *Service) Cancel(ctx context.Context, p CancelParams) (*NoteOut, error) {
	reason := strings.TrimSpace(p.Reason)
	if reason == "" {
		return nil, errs.BadRequest("作廢要填原因", "REASON_REQUIRED")
	}
	return s.change(ctx, changeParams{ID: p.ID, ByID: p.ByID, Action: document.Cancelled}, func(tx *sql.Tx, before *gen.DeliveryNote) error {
		if before.Status != Shipped {
			return errs.Conflict("這張銷貨單已經作廢了", "CANCEL_NOT_ALLOWED")
		}
		if err := store.InTx(tx).DeliveryNote.UpdateOneID(p.ID).SetStatus(Cancelled).SetCancelReason(reason).Exec(ctx); err != nil {
			return err
		}
		return recountShipped(ctx, tx, before.SalesOrderID)
	})
}

type changeParams struct {
	ID     int
	ByID   int
	Action document.Action
}

func (s *Service) change(ctx context.Context, p changeParams, apply func(tx *sql.Tx, before *gen.DeliveryNote) error) (*NoteOut, error) {
	var after *NoteOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		found, err := client.DeliveryNote.Get(ctx, p.ID)
		if err != nil {
			return notFound(err)
		}
		if _, err := salesorder.Lock(ctx, client, found.SalesOrderID); err != nil {
			return err
		}
		locked, err := client.DeliveryNote.Query().Where(entnote.ID(p.ID)).ForUpdate().Only(ctx)
		if err != nil {
			return notFound(err)
		}
		before, err := load(ctx, client, p.ID)
		if err != nil {
			return err
		}
		paid, err := hasReceipt(ctx, tx, p.ID)
		if err != nil {
			return err
		}
		if paid {
			return errs.Conflict("這張銷貨單已經收款了，先作廢收款才能改", "NOTE_HAS_RECEIPT")
		}
		if err := document.CheckOpen(ctx, tx, locked.ShipDate); err != nil {
			return err
		}
		if err := apply(tx, locked); err != nil {
			return err
		}
		if after, err = load(ctx, client, p.ID); err != nil {
			return err
		}
		if err := client.DeliveryNote.UpdateOneID(p.ID).SetTotal(after.Total).Exec(ctx); err != nil {
			return err
		}
		return document.Record(ctx, tx, document.RecordParams{
			DocType: document.DeliveryNote, DocID: p.ID, Action: p.Action, StaffID: p.ByID,
			Before: auditFields(*before), After: auditFields(*after), BeforeItems: document.LineItems(linesOf(*before)), AfterItems: document.LineItems(linesOf(*after)),
			Total: &after.Total, Snapshot: after,
		})
	})
	if err != nil {
		return nil, err
	}
	return after, nil
}

func notFound(err error) error {
	if gen.IsNotFound(err) {
		return errs.NotFound("找不到這張銷貨單")
	}
	return err
}

func withDetails(query *gen.DeliveryNoteQuery) *gen.DeliveryNoteQuery {
	return query.
		WithSalesOrder(func(order *gen.SalesOrderQuery) { order.WithStaff() }).
		WithItems(func(items *gen.DeliveryNoteItemQuery) {
			items.WithSalesOrderItem().Order(gen.Asc(deliverynoteitem.FieldID))
		})
}

func outOf(e *gen.DeliveryNote) NoteOut {
	order := e.Edges.SalesOrder
	lines := make([]document.LineBody, len(e.Edges.Items))
	for i, item := range e.Edges.Items {
		lines[i] = salesorder.ToItemBody(item.Edges.SalesOrderItem)
		lines[i].QuantityHundredths = item.QuantityHundredths
	}
	return toNoteOut(e, document.TotalsOf(document.TotalsParams{Lines: lines, CaiMM2: order.CaiMm2, TaxIncluded: order.TaxIncluded}))
}

func load(ctx context.Context, client *gen.Client, id int) (*NoteOut, error) {
	found, err := withDetails(client.DeliveryNote.Query().Where(entnote.ID(id))).Only(ctx)
	if err != nil {
		return nil, notFound(err)
	}
	out := outOf(found)
	return &out, nil
}

func (s *Service) Get(ctx context.Context, id int) (*NoteOut, error) {
	return load(ctx, s.Ent, id)
}

func (s *Service) Paper(ctx context.Context, id int) (*PaperOut, error) {
	note, err := load(ctx, s.Ent, id)
	if err != nil {
		return nil, err
	}
	if note.Status == Cancelled {
		return nil, errs.Conflict("作廢的銷貨單不能印", "PRINT_NOT_ALLOWED")
	}
	profile, err := company.ForPrint(ctx, s.Ent)
	if err != nil {
		return nil, err
	}
	return &PaperOut{Note: *note, Company: profile}, nil
}

func (s *Service) History(ctx context.Context, id int) ([]document.LogOut, error) {
	return document.History(ctx, s.DB.Q(), document.DeliveryNote, id)
}

type CompareParams struct {
	ID     int
	LogIDs [2]int
}

func (s *Service) Compare(ctx context.Context, p CompareParams) (*NoteCompareOut, error) {
	older, newer, err := document.Versions(ctx, s.DB.Q(), document.VersionsParams{DocType: document.DeliveryNote, DocID: p.ID, LogIDs: p.LogIDs})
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
	return &NoteCompareOut{Before: *before, After: *after, Items: document.Pairs(document.LineItems(linesOf(before.Note)), document.LineItems(linesOf(after.Note)))}, nil
}

type ListParams struct {
	page.Params
	Status       string
	CustomerID   int
	SalesOrderID int
}

func (s *Service) List(ctx context.Context, p ListParams) (*NoteList, error) {
	found, exact, err := s.matching(ctx, strings.TrimSpace(p.Search))
	if err != nil {
		return nil, err
	}
	if p.CustomerID != 0 {
		found = append(found, entnote.HasSalesOrderWith(entorder.CustomerIDEQ(p.CustomerID)))
	}
	if p.SalesOrderID != 0 {
		found = append(found, entnote.SalesOrderIDEQ(p.SalesOrderID))
	}
	counts := map[string]int{}
	for _, status := range []Status{Shipped, Cancelled} {
		if counts[string(status)], err = s.Ent.DeliveryNote.Query().Where(found...).Where(entnote.StatusEQ(status)).Count(ctx); err != nil {
			return nil, err
		}
	}
	query := withDetails(s.Ent.DeliveryNote.Query()).Order(gen.Desc(entnote.FieldShipDate), gen.Desc(entnote.FieldID)).Where(found...)
	if !exact && p.Status != "ALL" {
		query = query.Where(entnote.StatusEQ(Status(p.Status)))
	}
	result, err := page.Paginate(ctx, query, p.Params, func(e *gen.DeliveryNote) NoteRow { return toNoteRow(outOf(e)) })
	if err != nil {
		return nil, err
	}
	return &NoteList{Result: result, Counts: counts}, nil
}

func (s *Service) matching(ctx context.Context, search string) (found []predicate.DeliveryNote, exact bool, err error) {
	if search == "" {
		return nil, false, nil
	}
	number := entnote.NumberEqualFold(search)
	exact, err = s.Ent.DeliveryNote.Query().Where(number).Exist(ctx)
	if err != nil {
		return nil, false, err
	}
	if exact {
		return []predicate.DeliveryNote{number}, true, nil
	}
	return []predicate.DeliveryNote{entnote.Or(
		entnote.NumberContainsFold(search),
		entnote.CustomerNameContainsFold(search),
		entnote.HasSalesOrderWith(entorder.Or(entorder.NumberEqualFold(search), entorder.CustomerPoContainsFold(search))),
		entnote.HasItemsWith(deliverynoteitem.HasSalesOrderItemWith(salesorderitem.Or(salesorderitem.NameContainsFold(search), salesorderitem.SpecContainsFold(search)))),
	)}, false, nil
}

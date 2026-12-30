package production

import (
	"context"
	"database/sql"
	"slices"
	"strings"
	"time"

	"lean-backend/apps/document"
	"lean-backend/apps/salesorder"
	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	"lean-backend/db/gen/productionstep"
	entorder "lean-backend/db/gen/salesorder"
	"lean-backend/db/gen/workstation"
	"lean-backend/db/store"
)

const taipeiOffset = 8 * time.Hour

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

func (s *Service) Stations(ctx context.Context, all bool) ([]StationOut, error) {
	query := s.Ent.WorkStation.Query().Order(gen.Desc(workstation.FieldActive), gen.Asc(workstation.FieldPosition), gen.Asc(workstation.FieldID))
	if !all {
		query = query.Where(workstation.Active(true))
	}
	found, err := query.All(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]StationOut, len(found))
	for i, station := range found {
		out[i] = toStationOut(station)
	}
	return out, nil
}

type StationParams struct {
	ID   int
	Name string
}

func (p StationParams) check() error {
	if strings.TrimSpace(p.Name) == "" {
		return errs.BadRequest("站別名稱要填", "NAME_REQUIRED")
	}
	return nil
}

func (s *Service) CreateStation(ctx context.Context, p StationParams) (*StationOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	position, err := nextPosition(ctx, s.Ent)
	if err != nil {
		return nil, err
	}
	return stationOutput(s.Ent.WorkStation.Create().SetName(p.Name).SetPosition(position).Save(ctx))
}

func (s *Service) RenameStation(ctx context.Context, p StationParams) (*StationOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return stationOutput(s.Ent.WorkStation.UpdateOneID(p.ID).SetName(p.Name).Save(ctx))
}

type SetStationActiveParams struct {
	ID     int
	Active bool
}

func (s *Service) SetStationActive(ctx context.Context, p SetStationActiveParams) (*StationOut, error) {
	update := s.Ent.WorkStation.UpdateOneID(p.ID).SetActive(p.Active)
	if p.Active {
		position, err := nextPosition(ctx, s.Ent)
		if err != nil {
			return nil, err
		}
		update.SetPosition(position)
	}
	return stationOutput(update.Save(ctx))
}

func (s *Service) SortStations(ctx context.Context, ids []int) ([]StationOut, error) {
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		active, err := client.WorkStation.Query().Where(workstation.Active(true)).Order(gen.Asc(workstation.FieldID)).ForUpdate().IDs(ctx)
		if err != nil {
			return err
		}
		if !slices.Equal(active, slices.Sorted(slices.Values(ids))) {
			return errs.Conflict("站別有人改過了，重新整理再排一次", "STATIONS_CHANGED")
		}
		for i, id := range ids {
			if err := client.WorkStation.UpdateOneID(id).SetPosition(i + 1).Exec(ctx); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.Stations(ctx, true)
}

func nextPosition(ctx context.Context, client *gen.Client) (int, error) {
	last, err := client.WorkStation.Query().Order(gen.Desc(workstation.FieldPosition)).First(ctx)
	if gen.IsNotFound(err) {
		return 1, nil
	}
	if err != nil {
		return 0, err
	}
	return last.Position + 1, nil
}

func stationOutput(saved *gen.WorkStation, err error) (*StationOut, error) {
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這一站")
	}
	if e := errs.FromDB(err); e != nil && strings.HasPrefix(e.Code, "DUPLICATE") {
		return nil, errs.Conflict("已經有同名的站", "NAME_TAKEN")
	}
	if err != nil {
		return nil, err
	}
	out := toStationOut(saved)
	return &out, nil
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.WorkStation.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	for _, name := range []string{"雷射", "折彎", "焊接", "烤漆", "包裝"} {
		if _, err := s.CreateStation(ctx, StationParams{Name: name}); err != nil {
			return err
		}
	}
	return nil
}

type ListParams struct {
	page.Params
	Status        string
	WorkStationID int
}

type ordered struct {
	ent           *gen.Client
	ids           []int
	limit, offset int
}

func (q ordered) Count(context.Context) (int, error) { return len(q.ids), nil }
func (q ordered) Limit(n int) ordered                { q.limit = n; return q }
func (q ordered) Offset(n int) ordered               { q.offset = n; return q }
func (q ordered) All(ctx context.Context) ([]*gen.SalesOrder, error) {
	ids := q.ids[q.offset:min(q.offset+q.limit, len(q.ids))]
	found, err := salesorder.WithDetails(q.ent.SalesOrder.Query()).Where(entorder.IDIn(ids...)).All(ctx)
	if err != nil {
		return nil, err
	}
	slices.SortFunc(found, func(a, b *gen.SalesOrder) int { return slices.Index(ids, a.ID) - slices.Index(ids, b.ID) })
	return found, nil
}

func (s *Service) List(ctx context.Context, p ListParams) (*ProductionList, error) {
	open, err := selectOpenOrders(ctx, s.DB.Q(), p.WorkStationID)
	if err != nil {
		return nil, err
	}
	if search := strings.TrimSpace(p.Search); search != "" {
		matched, err := s.Ent.SalesOrder.Query().Where(entorder.StatusEQ(salesorder.Confirmed), salesorder.Mentions(search)).IDs(ctx)
		if err != nil {
			return nil, err
		}
		open = slices.DeleteFunc(open, func(o openOrder) bool { return !slices.Contains(matched, o.ID) })
	}
	counts := map[string]int{"ALL": len(open), string(salesorder.NotStarted): 0, string(salesorder.Making): 0, string(salesorder.Ready): 0}
	ids := []int{}
	for _, order := range open {
		counts[string(order.Production)]++
		if p.Status == "" || p.Status == "ALL" || p.Status == string(order.Production) {
			ids = append(ids, order.ID)
		}
	}
	result, err := page.Paginate(ctx, ordered{ent: s.Ent, ids: ids}, p.Params, rowOf)
	if err != nil {
		return nil, err
	}
	stations, err := selectWaiting(ctx, s.DB.Q())
	if err != nil {
		return nil, err
	}
	progress, err := selectProgress(ctx, s.DB.Q(), document.Today().Add(-taipeiOffset))
	if err != nil {
		return nil, err
	}
	if total := progress.Making + progress.FinishedToday; total > 0 {
		progress.FinishRate = (progress.FinishedToday*100 + total/2) / total
	}
	return &ProductionList{Result: result, Progress: progress, Stations: stations, Counts: counts}, nil
}

func rowOf(e *gen.SalesOrder) ProductionRow {
	stations := make([]StationProgress, len(e.Edges.ProductionSteps))
	for i, step := range e.Edges.ProductionSteps {
		stations[i] = toStationProgress(step)
	}
	return toProductionRow(e, salesorder.RowOf(e), stations)
}

func (s *Service) Get(ctx context.Context, orderID int) (*ProductionOut, error) {
	return load(ctx, s.Ent, orderID)
}

func load(ctx context.Context, client *gen.Client, orderID int) (*ProductionOut, error) {
	order, err := salesorder.WithDetails(client.SalesOrder.Query()).Where(entorder.ID(orderID), entorder.StatusEQ(salesorder.Confirmed)).Only(ctx)
	if gen.IsNotFound(err) {
		return nil, errs.NotFound("找不到這張訂單，或是還沒確認")
	}
	if err != nil {
		return nil, err
	}
	out := &ProductionOut{ProductionRow: rowOf(order), Editable: owing(order), Items: make([]ProductionItemOut, len(order.Edges.Items))}
	for i, item := range order.Edges.Items {
		out.Items[i] = toItemOut(item)
	}
	return out, nil
}

func owing(order *gen.SalesOrder) bool {
	return slices.ContainsFunc(order.Edges.Items, func(item *gen.SalesOrderItem) bool { return item.ShippedHundredths < item.QuantityHundredths })
}

type StartParams struct {
	OrderID int
	ByID    int
}

func (s *Service) Start(ctx context.Context, p StartParams) (*ProductionOut, error) {
	orders := &salesorder.Service{DB: s.DB, Ent: s.Ent}
	if err := orders.StartProduction(ctx, salesorder.StartParams{ID: p.OrderID, ByID: p.ByID}); err != nil {
		return nil, err
	}
	return s.Get(ctx, p.OrderID)
}

func (s *Service) LastStations(ctx context.Context, customerID int) ([]StationOut, error) {
	found, err := salesorder.SelectLastStations(ctx, s.DB.Q(), customerID)
	if err != nil {
		return nil, err
	}
	out := make([]StationOut, len(found))
	for i, station := range found {
		out[i] = StationOut{ID: station.ID, Name: station.Name, Active: true}
	}
	return out, nil
}

func lockStarted(ctx context.Context, client *gen.Client, orderID int) error {
	order, err := salesorder.Lock(ctx, client, orderID)
	if err != nil {
		return err
	}
	if order.Status != salesorder.Confirmed {
		return errs.Conflict("已確認的訂單才能生產", "ORDER_NOT_CONFIRMED")
	}
	if !order.ProductionStarted {
		return errs.Conflict("這張訂單還沒開始生產", "PRODUCTION_NOT_STARTED")
	}
	return nil
}

type StationWorkParams struct {
	OrderID       int
	WorkStationID int
	ByID          int
}

func (s *Service) FinishStation(ctx context.Context, p StationWorkParams) (*ProductionOut, error) {
	return s.workStation(ctx, p, func(step *gen.ProductionStep) (*gen.ProductionStepUpdateOne, error) {
		if step.FinishTime != nil {
			return nil, errs.Conflict("這一站已經做完了", "STATION_FINISHED")
		}
		return step.Update().SetStaffID(p.ByID).SetFinishTime(time.Now()), nil
	})
}

func (s *Service) UndoStation(ctx context.Context, p StationWorkParams) (*ProductionOut, error) {
	return s.workStation(ctx, p, func(step *gen.ProductionStep) (*gen.ProductionStepUpdateOne, error) {
		if step.FinishTime == nil {
			return nil, errs.Conflict("這一站已經退回了", "STATION_NOT_DONE")
		}
		return step.Update().ClearStaffID().ClearFinishTime(), nil
	})
}

func (s *Service) workStation(ctx context.Context, p StationWorkParams, change func(step *gen.ProductionStep) (*gen.ProductionStepUpdateOne, error)) (*ProductionOut, error) {
	var out *ProductionOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		if err := lockStarted(ctx, client, p.OrderID); err != nil {
			return err
		}
		step, err := client.ProductionStep.Query().Where(productionstep.SalesOrderID(p.OrderID), productionstep.WorkStationID(p.WorkStationID)).Only(ctx)
		if gen.IsNotFound(err) {
			return errs.NotFound("這張訂單不用經過這一站，重新整理再看一次")
		}
		if err != nil {
			return err
		}
		update, err := change(step)
		if err != nil {
			return err
		}
		if err := update.Exec(ctx); err != nil {
			return err
		}
		out, err = load(ctx, client, p.OrderID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

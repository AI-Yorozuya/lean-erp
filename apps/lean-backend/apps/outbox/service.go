package outbox

import (
	"context"
	"errors"

	"lean-backend/db/gen"
	"lean-backend/db/gen/outboxmessage"
)

const (
	listMax  = 50
	errorMax = 1000
)

type Service struct {
	Ent        *gen.Client
	RecordOnly bool
}

type SendParams struct {
	System  string
	To      string
	Subject string
	Body    string
	Deliver func(ctx context.Context) error
}

func (s *Service) Send(ctx context.Context, p SendParams) error {
	message, err := s.Ent.OutboxMessage.Create().
		SetSystem(p.System).SetTo(p.To).SetSubject(p.Subject).SetBody(p.Body).
		Save(ctx)
	if err != nil || s.RecordOnly {
		return err
	}
	failed := p.Deliver(ctx)
	update := message.Update().SetSent(failed == nil)
	if failed != nil {
		reason := []rune(failed.Error())
		update.SetError(string(reason[:min(len(reason), errorMax)]))
	}
	return errors.Join(failed, update.Exec(context.WithoutCancel(ctx)))
}

type ListParams struct {
	To     string
	System string
}

func (s *Service) List(ctx context.Context, p ListParams) ([]MessageOut, error) {
	query := s.Ent.OutboxMessage.Query().Order(gen.Desc(outboxmessage.FieldID)).Limit(listMax)
	if p.To != "" {
		query = query.Where(outboxmessage.To(p.To))
	}
	if p.System != "" {
		query = query.Where(outboxmessage.System(p.System))
	}
	rows, err := query.All(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]MessageOut, len(rows))
	for i, row := range rows {
		out[i] = toMessageOut(row)
	}
	return out, nil
}

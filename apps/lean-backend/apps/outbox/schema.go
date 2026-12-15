package outbox

import (
	"time"

	"lean-backend/db/gen"
)

type MessageOut struct {
	ID         int       `json:"id"`
	System     string    `json:"system"`
	To         string    `json:"to"`
	Subject    string    `json:"subject"`
	Body       string    `json:"body"`
	Sent       bool      `json:"sent"`
	CreateTime time.Time `json:"create_time"`
}

func toMessageOut(e *gen.OutboxMessage) MessageOut {
	return MessageOut{
		ID: e.ID, System: e.System, To: e.To, Subject: e.Subject, Body: e.Body, Sent: e.Sent, CreateTime: e.CreateTime,
	}
}

type ListInput struct {
	To     string `query:"to"`
	System string `query:"system"`
}

type ListOutput struct {
	Body []MessageOut
}

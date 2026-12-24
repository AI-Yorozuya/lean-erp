package customer

import (
	"lean-backend/core/page"
	"lean-backend/db/gen"
)

type CustomerOut struct {
	ID      int    `json:"id"`
	Name    string `json:"name"`
	TaxID   string `json:"tax_id"`
	Contact string `json:"contact"`
	Phone   string `json:"phone"`
	Source  string `json:"source"`
}

func toCustomerOut(e *gen.Customer) CustomerOut {
	return CustomerOut{ID: e.ID, Name: e.Name, TaxID: e.TaxID, Contact: e.Contact, Phone: e.Phone, Source: e.Source}
}

type CustomerBody struct {
	Name    string `json:"name" maxLength:"100"`
	TaxID   string `json:"tax_id" maxLength:"8" doc:"8 個數字，可以空著"`
	Contact string `json:"contact" maxLength:"50"`
	Phone   string `json:"phone" maxLength:"50"`
	Source  string `json:"source" maxLength:"50" doc:"從哪裡認識的"`
}

type ListInput struct {
	page.Params
}

type ListOutput struct {
	Body *page.Result[CustomerOut]
}

type CreateInput struct {
	Body CustomerBody
}

type UpdateInput struct {
	ID   int `path:"id"`
	Body CustomerBody
}

type CustomerOutput struct {
	Body CustomerOut
}

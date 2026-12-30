package customer

import (
	"lean-backend/core/page"
	"lean-backend/db/gen"
)

type Contact struct {
	Name   string `json:"name" maxLength:"50"`
	Title  string `json:"title" maxLength:"50" doc:"職稱"`
	Phone  string `json:"phone" maxLength:"50"`
	LineID string `json:"line_id" maxLength:"50"`
	Email  string `json:"email" maxLength:"100"`
}

type BankAccount struct {
	Bank    string `json:"bank" maxLength:"50"`
	Branch  string `json:"branch" maxLength:"50"`
	Account string `json:"account" maxLength:"30"`
	Note    string `json:"note" maxLength:"100"`
}

type CustomerBody struct {
	Name          string        `json:"name" maxLength:"100"`
	Phone         string        `json:"phone" maxLength:"50"`
	Source        string        `json:"source" maxLength:"50" doc:"從哪裡認識的"`
	PaymentTerms  string        `json:"payment_terms" maxLength:"100" doc:"開報價單時帶出來"`
	SettlementDay int           `json:"settlement_day" minimum:"1" maximum:"31" doc:"每個月幾號結帳，31 是月底"`
	PaymentFrom   string        `json:"payment_from,omitempty" enum:"SETTLEMENT,SHIP" doc:"付款期限從結帳日還是出貨日起算；沒帶是結帳日"`
	PaymentDays   *int          `json:"payment_days,omitempty" minimum:"0" maximum:"365" doc:"幾天內付款；沒帶是 30"`
	Note          string        `json:"note" maxLength:"500"`
	TaxID         string        `json:"tax_id" maxLength:"8" doc:"8 個數字，可以空著"`
	InvoiceTitle  string        `json:"invoice_title" maxLength:"100" doc:"空著就用客戶名稱"`
	InvoiceEmail  string        `json:"invoice_email" maxLength:"100"`
	Address       string        `json:"address" maxLength:"200" doc:"公司地址"`
	ShipAddress   string        `json:"ship_address" maxLength:"200" doc:"送貨地址，空著就用公司地址"`
	Contacts      []Contact     `json:"contacts" nullable:"false" maxItems:"20" doc:"第一位是主要聯絡人"`
	BankAccounts  []BankAccount `json:"bank_accounts" nullable:"false" maxItems:"20"`
}

type CustomerOut struct {
	ID     int  `json:"id"`
	Active bool `json:"active"`
	CustomerBody
}

func toCustomerOut(e *gen.Customer) CustomerOut {
	out := CustomerOut{ID: e.ID, Active: e.Active, CustomerBody: CustomerBody{
		Name: e.Name, Phone: e.Phone, Source: e.Source, PaymentTerms: e.PaymentTerms, SettlementDay: e.SettlementDay, PaymentFrom: string(e.PaymentFrom), PaymentDays: &e.PaymentDays, Note: e.Note,
		TaxID: e.TaxID, InvoiceTitle: e.InvoiceTitle, InvoiceEmail: e.InvoiceEmail, Address: e.Address, ShipAddress: e.ShipAddress,
		Contacts: make([]Contact, len(e.Edges.Contacts)), BankAccounts: make([]BankAccount, len(e.Edges.BankAccounts)),
	}}
	for i, c := range e.Edges.Contacts {
		out.Contacts[i] = Contact{Name: c.Name, Title: c.Title, Phone: c.Phone, LineID: c.LineID, Email: c.Email}
	}
	for i, a := range e.Edges.BankAccounts {
		out.BankAccounts[i] = BankAccount{Bank: a.Bank, Branch: a.Branch, Account: a.Account, Note: a.Note}
	}
	return out
}

type CustomerRow struct {
	ID           int    `json:"id"`
	Name         string `json:"name"`
	TaxID        string `json:"tax_id"`
	Contact      string `json:"contact" doc:"主要聯絡人的姓名"`
	Phone        string `json:"phone" doc:"公司電話；沒填就是主要聯絡人的"`
	Source       string `json:"source"`
	PaymentTerms string `json:"payment_terms"`
	Address      string `json:"address"`
	ShipAddress  string `json:"ship_address"`
	Active       bool   `json:"active"`
}

func toCustomerRow(e *gen.Customer) CustomerRow {
	contact, phone := Reach(e)
	return CustomerRow{
		ID: e.ID, Name: e.Name, TaxID: e.TaxID, Contact: contact, Phone: phone, Source: e.Source, PaymentTerms: e.PaymentTerms,
		Address: e.Address, ShipAddress: e.ShipAddress, Active: e.Active,
	}
}

type ListInput struct {
	page.Params
	Status string `query:"status" enum:"active,inactive,all" default:"active" doc:"使用中（active）、停用（inactive）、全部（all）"`
}

type ListOutput struct {
	Body *page.Result[CustomerRow]
}

type IDInput struct {
	ID int `path:"id"`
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

package customer

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"strings"

	"lean-backend/core/dbx"
	"lean-backend/core/errs"
	"lean-backend/core/page"
	"lean-backend/db/gen"
	entcustomer "lean-backend/db/gen/customer"
	"lean-backend/db/gen/customerbankaccount"
	"lean-backend/db/gen/customercontact"
	"lean-backend/db/store"
)

const (
	endOfMonth         = 31
	defaultPaymentDays = 30
)

type Service struct {
	DB  *dbx.DB
	Ent *gen.Client
}

var (
	taxIDFormat = regexp.MustCompile(`^\d{8}$`)
	emailFormat = regexp.MustCompile(`^[^@\s]+@[^@\s]+$`)
)

func emailOK(raw string) bool {
	email := strings.TrimSpace(raw)
	return email == "" || emailFormat.MatchString(email)
}

func (b CustomerBody) check() error {
	if strings.TrimSpace(b.Name) == "" {
		return errs.BadRequest("客戶名稱要填", "NAME_REQUIRED")
	}
	if id := strings.TrimSpace(b.TaxID); id != "" && !taxIDFormat.MatchString(id) {
		return errs.BadRequest("統編是 8 個數字", "TAX_ID_INVALID")
	}
	if !emailOK(b.InvoiceEmail) {
		return errs.BadRequest("發票信箱不對", "EMAIL_INVALID")
	}
	for i, c := range b.Contacts {
		if strings.TrimSpace(c.Name) == "" {
			return errs.BadRequest(fmt.Sprintf("第 %d 位聯絡人的姓名要填", i+1), "CONTACT_NAME_REQUIRED")
		}
		if !emailOK(c.Email) {
			return errs.BadRequest(fmt.Sprintf("第 %d 位聯絡人的 email 不對", i+1), "EMAIL_INVALID")
		}
	}
	for i, a := range b.BankAccounts {
		if strings.TrimSpace(a.Account) == "" {
			return errs.BadRequest(fmt.Sprintf("第 %d 個銀行帳號要填帳號", i+1), "ACCOUNT_REQUIRED")
		}
	}
	return nil
}

func (b CustomerBody) fill(m *gen.CustomerMutation) {
	m.SetName(b.Name)
	m.SetPhone(b.Phone)
	m.SetSource(b.Source)
	m.SetPaymentTerms(b.PaymentTerms)
	m.SetSettlementDay(b.SettlementDay)
	m.SetPaymentFrom(entcustomer.PaymentFromSETTLEMENT)
	if b.PaymentFrom != "" {
		m.SetPaymentFrom(entcustomer.PaymentFrom(b.PaymentFrom))
	}
	m.SetPaymentDays(defaultPaymentDays)
	if b.PaymentDays != nil {
		m.SetPaymentDays(*b.PaymentDays)
	}
	m.SetNote(b.Note)
	m.SetTaxID(b.TaxID)
	m.SetInvoiceTitle(b.InvoiceTitle)
	m.SetInvoiceEmail(b.InvoiceEmail)
	m.SetAddress(b.Address)
	m.SetShipAddress(b.ShipAddress)
}

func (s *Service) Create(ctx context.Context, b CustomerBody) (*CustomerOut, error) {
	if err := b.check(); err != nil {
		return nil, err
	}
	return s.write(ctx, func(client *gen.Client) (int, error) {
		create := client.Customer.Create()
		b.fill(create.Mutation())
		created, err := create.Save(ctx)
		if err != nil {
			return 0, err
		}
		return created.ID, insertLists(ctx, client, created.ID, b)
	})
}

type UpdateParams struct {
	ID int
	CustomerBody
}

func (s *Service) Update(ctx context.Context, p UpdateParams) (*CustomerOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	return s.write(ctx, func(client *gen.Client) (int, error) {
		update := client.Customer.UpdateOneID(p.ID)
		p.fill(update.Mutation())
		if err := update.Exec(ctx); err != nil {
			return 0, notFound(err)
		}
		if _, err := client.CustomerContact.Delete().Where(customercontact.CustomerID(p.ID)).Exec(ctx); err != nil {
			return 0, err
		}
		if _, err := client.CustomerBankAccount.Delete().Where(customerbankaccount.CustomerID(p.ID)).Exec(ctx); err != nil {
			return 0, err
		}
		return p.ID, insertLists(ctx, client, p.ID, p.CustomerBody)
	})
}

func (s *Service) write(ctx context.Context, apply func(client *gen.Client) (int, error)) (*CustomerOut, error) {
	var out *CustomerOut
	err := s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		id, err := apply(client)
		if err != nil {
			return err
		}
		out, err = load(ctx, client, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func insertLists(ctx context.Context, client *gen.Client, id int, b CustomerBody) error {
	contacts := make([]*gen.CustomerContactCreate, len(b.Contacts))
	for i, c := range b.Contacts {
		contacts[i] = client.CustomerContact.Create().SetCustomerID(id).SetPosition(i + 1).
			SetName(c.Name).SetTitle(c.Title).SetPhone(c.Phone).SetLineID(c.LineID).SetEmail(c.Email)
	}
	if err := client.CustomerContact.CreateBulk(contacts...).Exec(ctx); err != nil {
		return err
	}
	accounts := make([]*gen.CustomerBankAccountCreate, len(b.BankAccounts))
	for i, a := range b.BankAccounts {
		accounts[i] = client.CustomerBankAccount.Create().SetCustomerID(id).SetPosition(i + 1).
			SetBank(a.Bank).SetBranch(a.Branch).SetAccount(a.Account).SetNote(a.Note)
	}
	return client.CustomerBankAccount.CreateBulk(accounts...).Exec(ctx)
}

func notFound(err error) error {
	if gen.IsNotFound(err) {
		return errs.NotFound("找不到這個客戶")
	}
	return err
}

func withContacts(query *gen.CustomerQuery) *gen.CustomerQuery {
	return query.WithContacts(func(contacts *gen.CustomerContactQuery) {
		contacts.Order(gen.Asc(customercontact.FieldPosition))
	})
}

func load(ctx context.Context, client *gen.Client, id int) (*CustomerOut, error) {
	found, err := withContacts(client.Customer.Query().Where(entcustomer.ID(id))).
		WithBankAccounts(func(accounts *gen.CustomerBankAccountQuery) {
			accounts.Order(gen.Asc(customerbankaccount.FieldPosition))
		}).Only(ctx)
	if err != nil {
		return nil, notFound(err)
	}
	out := toCustomerOut(found)
	return &out, nil
}

func (s *Service) Get(ctx context.Context, id int) (*CustomerOut, error) {
	return load(ctx, s.Ent, id)
}

func WithContacts(ctx context.Context, client *gen.Client, id int) (*gen.Customer, error) {
	return withContacts(client.Customer.Query().Where(entcustomer.ID(id))).Only(ctx)
}

func CheckActive(ctx context.Context, client *gen.Client, id int) error {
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

func ShipTo(e *gen.Customer) string {
	if e.ShipAddress != "" {
		return e.ShipAddress
	}
	return e.Address
}

func Reach(e *gen.Customer) (contact, phone string) {
	phone = e.Phone
	if len(e.Edges.Contacts) == 0 {
		return "", phone
	}
	primary := e.Edges.Contacts[0]
	if phone == "" {
		phone = primary.Phone
	}
	return primary.Name, phone
}

type SetActiveParams struct {
	ID     int
	Active bool
}

func (s *Service) SetActive(ctx context.Context, p SetActiveParams) (*CustomerOut, error) {
	if err := s.Ent.Customer.UpdateOneID(p.ID).SetActive(p.Active).Exec(ctx); err != nil {
		return nil, notFound(err)
	}
	return s.Get(ctx, p.ID)
}

type ListParams struct {
	page.Params
	Status string
}

func (s *Service) List(ctx context.Context, p ListParams) (*page.Result[CustomerRow], error) {
	query := withContacts(s.Ent.Customer.Query()).Order(gen.Asc(entcustomer.FieldName), gen.Asc(entcustomer.FieldID))
	switch p.Status {
	case "all":
	case "inactive":
		query = query.Where(entcustomer.Active(false))
	default:
		query = query.Where(entcustomer.Active(true))
	}
	if search := strings.TrimSpace(p.Search); search != "" {
		query = query.Where(entcustomer.Or(
			entcustomer.NameContainsFold(search), entcustomer.TaxIDContains(search), entcustomer.PhoneContains(search),
			entcustomer.HasContactsWith(customercontact.Or(
				customercontact.NameContainsFold(search), customercontact.PhoneContains(search),
			)),
		))
	}
	return page.Paginate(ctx, query, p.Params, toCustomerRow)
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.Customer.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	for _, b := range []CustomerBody{
		{
			Name: "範例機械有限公司", TaxID: "00000001", Phone: "02-0000-0001", Source: "展覽", PaymentTerms: "月結 30 天", SettlementDay: 25,
			InvoiceEmail: "invoice@example.com", Address: "示範市範例路 10 號", ShipAddress: "示範市工廠路 20 號",
			Contacts: []Contact{
				{Name: "林採購", Title: "採購", Phone: "0900-000-001", LineID: "demo-lin"},
				{Name: "許會計", Title: "會計", Phone: "02-0000-0001 分機 12", Email: "account@example.com"},
			},
			BankAccounts: []BankAccount{{Bank: "示範銀行", Branch: "範例分行", Account: "000-0000-0001"}},
		},
		{Name: "測試自動化股份有限公司", TaxID: "00000002", Phone: "04-0000-0002", Source: "客戶介紹", SettlementDay: endOfMonth, Contacts: []Contact{{Name: "陳工程師"}}},
		{Name: "假想設備行", Phone: "07-0000-0003", Source: "網站", SettlementDay: endOfMonth, Contacts: []Contact{{Name: "黃老闆"}}},
	} {
		if _, err := s.Create(ctx, b); err != nil {
			return err
		}
	}
	return nil
}

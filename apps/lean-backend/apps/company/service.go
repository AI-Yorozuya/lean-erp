package company

import (
	"bytes"
	"context"
	"encoding/base64"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"regexp"
	"strings"

	"lean-backend/core/errs"
	"lean-backend/db/gen"
	"lean-backend/db/gen/companyprofile"
)

const stampMaxBytes = 500 * 1024

var taxIDFormat = regexp.MustCompile(`^\d{8}$`)

type Service struct {
	Ent *gen.Client
}

type SaveParams struct {
	Name    string
	TaxID   string
	Phone   string
	Address string
	Terms   string
	CaiMM2  int
	Stamp   string
}

func (p SaveParams) check() error {
	if strings.TrimSpace(p.Name) == "" {
		return errs.BadRequest("公司名稱要填", "NAME_REQUIRED")
	}
	if id := strings.TrimSpace(p.TaxID); id != "" && !taxIDFormat.MatchString(id) {
		return errs.BadRequest("統編是 8 個數字", "TAX_ID_INVALID")
	}
	return nil
}

func Latest(ctx context.Context, client *gen.Client) (*gen.CompanyProfile, error) {
	return client.CompanyProfile.Query().Order(gen.Desc(companyprofile.FieldID)).First(ctx)
}

func ForPrint(ctx context.Context, client *gen.Client) (ProfileOut, error) {
	profile, err := Latest(ctx, client)
	if gen.IsNotFound(err) {
		return ProfileOut{}, errs.Conflict("還沒填公司名稱，不能列印；請老闆先到「公司資料」填好", "COMPANY_REQUIRED")
	}
	if err != nil {
		return ProfileOut{}, err
	}
	return ToProfileOut(profile), nil
}

func CaiNow(ctx context.Context, client *gen.Client) (int, error) {
	latest, err := Latest(ctx, client)
	if gen.IsNotFound(err) {
		return CaiDefault, nil
	}
	if err != nil {
		return 0, err
	}
	return latest.CaiMm2, nil
}

func (s *Service) Get(ctx context.Context) (*ProfileOut, error) {
	latest, err := Latest(ctx, s.Ent)
	if gen.IsNotFound(err) {
		return &ProfileOut{CaiMM2: CaiDefault}, nil
	}
	if err != nil {
		return nil, err
	}
	out := ToProfileOut(latest)
	return &out, nil
}

func (s *Service) Save(ctx context.Context, p SaveParams) (*ProfileOut, error) {
	if err := p.check(); err != nil {
		return nil, err
	}
	create := s.Ent.CompanyProfile.Create().
		SetName(p.Name).SetTaxID(p.TaxID).SetPhone(p.Phone).SetAddress(p.Address).SetTerms(p.Terms).SetCaiMm2(p.CaiMM2)
	if p.Stamp != "" {
		stamp, contentType, err := decodeStamp(p.Stamp)
		if err != nil {
			return nil, err
		}
		create.SetStampImage(stamp).SetStampContentType(contentType)
	}
	saved, err := create.Save(ctx)
	if err != nil {
		return nil, err
	}
	out := ToProfileOut(saved)
	return &out, nil
}

func decodeStamp(dataURL string) ([]byte, string, error) {
	invalid := errs.BadRequest("公司章要是 PNG 或 JPG 圖檔", "STAMP_INVALID")
	_, encoded, found := strings.Cut(dataURL, ",")
	if !found {
		return nil, "", invalid
	}
	stamp, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, "", invalid
	}
	if len(stamp) > stampMaxBytes {
		return nil, "", errs.BadRequest("公司章的圖檔太大，最大 500 KB", "STAMP_TOO_LARGE")
	}
	_, format, err := image.DecodeConfig(bytes.NewReader(stamp))
	if err != nil || (format != "png" && format != "jpeg") {
		return nil, "", invalid
	}
	return stamp, "image/" + format, nil
}

func (s *Service) Seed(ctx context.Context) error {
	exists, err := s.Ent.CompanyProfile.Query().Exist(ctx)
	if err != nil || exists {
		return err
	}
	_, err = s.Save(ctx, SaveParams{
		Name: "示範精密有限公司", TaxID: "00000000", Phone: "02-0000-0000", Address: "示範市範例路 1 號",
		Terms: "匯款帳號：示範銀行 000-0000-0000", CaiMM2: CaiDefault,
	})
	return err
}

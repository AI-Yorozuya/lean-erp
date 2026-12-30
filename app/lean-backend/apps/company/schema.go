package company

import (
	"encoding/base64"

	"lean-backend/db/gen"
)

const CaiDefault = 90000

type ProfileOut struct {
	Name    string `json:"name"`
	TaxID   string `json:"tax_id"`
	Phone   string `json:"phone"`
	Address string `json:"address"`
	Terms   string `json:"terms"`
	CaiMM2  int    `json:"cai_mm2" doc:"每才尺寸，單位是平方公厘"`
	Stamp   string `json:"stamp" doc:"公司章的圖，data URL；沒有章是空字串"`
}

func ToProfileOut(e *gen.CompanyProfile) ProfileOut {
	out := ProfileOut{Name: e.Name, TaxID: e.TaxID, Phone: e.Phone, Address: e.Address, Terms: e.Terms, CaiMM2: e.CaiMm2}
	if e.StampContentType != "" {
		out.Stamp = "data:" + e.StampContentType + ";base64," + base64.StdEncoding.EncodeToString(e.StampImage)
	}
	return out
}

type ProfileBody struct {
	Name    string `json:"name" maxLength:"100"`
	TaxID   string `json:"tax_id" maxLength:"8" doc:"8 個數字，可以空著"`
	Phone   string `json:"phone" maxLength:"50"`
	Address string `json:"address" maxLength:"200"`
	Terms   string `json:"terms" maxLength:"500" doc:"印在單子最下面的固定說明"`
	CaiMM2  int    `json:"cai_mm2" enum:"90000,91809" doc:"每才尺寸：90000 是 30 × 30 公分，91809 是 30.3 × 30.3 公分"`
	Stamp   string `json:"stamp" doc:"公司章的圖，data URL，PNG 或 JPG，最大 500 KB；空字串是不放章"`
}

type SaveInput struct {
	Body ProfileBody
}

type ProfileOutput struct {
	Body ProfileOut
}

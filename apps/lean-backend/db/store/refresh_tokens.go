package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"lean-backend/core/auth"
	"lean-backend/db/gen"
	"lean-backend/db/gen/refreshtoken"
)

const Staff auth.Kind = "staff"

type RefreshTokens struct{}

func (RefreshTokens) Create(ctx context.Context, tx *sql.Tx, t auth.Token) error {
	if t.Kind != Staff {
		return fmt.Errorf("登入的種類 %q 沒有對應的欄位：在 db/store/refresh_tokens.go 加上它", t.Kind)
	}
	return InTx(tx).RefreshToken.Create().
		SetStaffID(t.SubjectID).
		SetTokenHash(t.Hash).
		SetFamily(t.Family).
		SetLoginTime(t.LoginTime).
		SetExpireTime(t.ExpireTime).
		Exec(ctx)
}

func (RefreshTokens) Find(ctx context.Context, tx *sql.Tx, hash string, forUpdate bool) (*auth.Token, error) {
	query := InTx(tx).RefreshToken.Query().Where(refreshtoken.TokenHash(hash))
	if forUpdate {
		query.ForUpdate()
	}
	found, err := query.Only(ctx)
	if gen.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &auth.Token{
		ID: found.ID, Kind: Staff, SubjectID: found.StaffID, Hash: found.TokenHash, Family: found.Family,
		LoginTime: found.LoginTime, ExpireTime: found.ExpireTime, UsedTime: found.UsedTime,
	}, nil
}

func (RefreshTokens) MarkUsed(ctx context.Context, tx *sql.Tx, id int, at time.Time) error {
	return InTx(tx).RefreshToken.UpdateOneID(id).SetUsedTime(at).Exec(ctx)
}

func (RefreshTokens) DeleteFamily(ctx context.Context, tx *sql.Tx, family string) error {
	_, err := InTx(tx).RefreshToken.Delete().Where(refreshtoken.Family(family)).Exec(ctx)
	return err
}

func (RefreshTokens) DeleteExpired(ctx context.Context, tx *sql.Tx, now time.Time) error {
	_, err := InTx(tx).RefreshToken.Delete().Where(refreshtoken.ExpireTimeLT(now)).Exec(ctx)
	return err
}

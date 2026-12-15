package store

import (
	"database/sql"

	"lean-backend/core/dbx"
	"lean-backend/db/gen"
	_ "lean-backend/db/gen/runtime"
)

func Client(db *dbx.DB) *gen.Client {
	return gen.NewClient(gen.Driver(db.Driver()))
}

func InTx(tx *sql.Tx) *gen.Client {
	return gen.NewClient(gen.Driver(dbx.TxDriver(tx)))
}

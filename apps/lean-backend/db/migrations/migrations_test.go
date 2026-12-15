package migrations

import (
	"testing"

	"lean-backend/core/testkit"
)

func TestMigrationsApplyFromScratch(t *testing.T) {
	testkit.DB(t, FS)
}

package shop

import (
	"context"
	"github.com/jackc/pgx/v5"
	"strings"
	"sync"
	"testing"
)

func TestBatchLedger(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	run := func(b Object) error {
		_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) { return a.adminAction(s, "mill", b, a.AdminUser) })
		return e
	}
	ok := func(b Object) {
		if e := run(b); e != nil {
			t.Fatal(e, b)
		}
	}
	ok(Object{"kind": "material", "code": "rice", "name": "Gạo", "unit": "g"})
	receipt := Object{"kind": "receive", "code": "R1", "material": "rice", "unit": "kg", "qty": 1.5, "cost": 900000, "expiry": "2099-01-01"}
	var wg sync.WaitGroup
	twice := func(b Object) {
		for range 2 {
			wg.Go(func() {
				if e := run(b); e != nil {
					t.Error(e)
				}
			})
		}
		wg.Wait()
	}
	twice(receipt)
	bad := clean(receipt)
	bad["unit"] = "ml"
	bad["code"] = "R2"
	if run(bad) == nil {
		t.Fatal("unit")
	}
	ok(Object{"kind": "recipe", "code": "v1", "product": "com", "yield": 90, "inputs": Object{"rice": 1500}})
	batch := Object{"kind": "batch", "code": "B1", "recipe": "v1", "qty": 90, "waste": 0, "expiry": "2099-02-01", "inputs": Object{"rice": 1500}}
	ok(Object{"kind": "plan", "code": "P1", "recipe": "v1", "qty": 1})
	_, err := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		if _, e := millAction(s, batch, a.AdminUser); e != nil {
			t.Fatal(e)
		}
		return nil, context.Canceled
	})
	before, e := a.DB.Read(ctx)
	if err != context.Canceled || e != nil || num(find(obj(before["mill"]), "lots", "code", "R1")["remaining"]) != 1500 {
		t.Fatal("rollback")
	}
	twice(batch)
	s, _ := a.DB.Read(ctx)
	m := obj(s["mill"])
	if len(list(m["lots"])) != 2 || num(find(m, "lots", "code", "B1")["cost"]) != 900000 || num(find(m, "lots", "code", "R1")["remaining"]) != 0 {
		t.Fatal(m)
	}
	if strings.Contains(string(encoded(adminView(s, "production"))), "900000") {
		t.Fatal("cost exposed")
	}
}

func prepareLots(t *testing.T, s State, n int) {
	s["admins"] = []Object{{"id": "boss", "role": "owner"}}
	p := find(s, "products", "id", "com")
	p["stock"] = n
	for _, b := range []Object{
		{"kind": "opening", "code": "A", "product": "com", "qty": n, "cost": n * 10000, "expiry": "2099-01-01"},
		{"kind": "activate", "code": "ACT", "product": "com", "qty": n, "revision": productRevision(p), "reason": "count"},
	} {
		if _, e := millAction(s, b, "boss"); e != nil {
			t.Fatal(e)
		}
	}
}
func saleInput(t *testing.T, s State, n int, pos bool) Object {
	b := orderInput()
	b["key"] = id()
	b["payment"] = "cod"
	list(b["items"])[0]["quantity"] = n
	if pos {
		b["channel"] = "counter"
		b["payment"] = "cash"
		b["manualDiscount"] = 0
		b["fee"] = 0
		q, e := quoteCart(s, b, true)
		if e != nil {
			t.Fatal(e)
		}
		b["quoteRevision"] = q["quoteRevision"]
	} else {
		attachQuote(s, b)
	}
	return b
}
func TestLiveLedger(t *testing.T) {
	s := fixture()
	prepareLots(t, s, 10)
	check := func(n float64) {
		t.Helper()
		if num(list(s["products"])[0]["stock"]) != n {
			t.Fatal(s["mill"], s["products"])
		}
	}
	check(10)
	o, e := placeCart(s, saleInput(t, s, 3, false), "")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = placeCart(s, saleInput(t, s, 2, true), "sales"); e != nil {
		t.Fatal(e)
	}
	check(5)
	for _, b := range []Object{
		{"kind": "material", "code": "rice", "name": "Gạo", "unit": "g"},
		{"kind": "receive", "code": "G", "material": "rice", "unit": "g", "qty": 100, "cost": 50000, "expiry": "2099-01-01"},
		{"kind": "recipe", "code": "v1", "product": "com", "yield": 4, "inputs": Object{"rice": 100}},
		{"kind": "recipe", "code": "v2", "product": "com", "yield": 4, "inputs": Object{"rice": 200}},
		{"kind": "batch", "code": "B", "recipe": "v1", "qty": 4, "waste": 0, "inputs": Object{"rice": 100}, "expiry": "2098-01-01"},
	} {
		if _, e = millAction(s, b, "boss"); e != nil {
			t.Fatal(e)
		}
	}
	check(9)
	for range 2 {
		if e = changeOrder(s, Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid"}); e != nil {
			t.Fatal(e)
		}
		check(12)
	}
	b := saleInput(t, s, 5, false)
	o, e = placeCart(s, b, "")
	if e != nil {
		t.Fatal(e)
	}
	ops := obj(o["ops"])
	refs := list(ops["lots"])
	if len(refs) != 2 || refs[0]["code"] != "B" || num(ops["cost"]) != 60000 {
		t.Fatal(ops)
	}
	lot := find(obj(s["mill"]), "lots", "code", "B")
	if _, e = millAction(s, Object{"kind": "adjust", "lot": "B", "code": "fix", "qty": 4, "reason": "test", "revision": productRevision(lot)}, "boss"); e == nil {
		t.Fatal("issued units restored")
	}
	lot["expiry"] = "2001-01-01"
	if e = changeOrder(s, Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid"}); e != nil {
		t.Fatal(e)
	}
	check(8)
}
func TestLastLot(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) { prepareLots(t, s, 1); return nil, nil })
	if e != nil {
		t.Fatal(e)
	}
	s, _ := a.DB.Read(ctx)
	result := make(chan error, 2)
	for _, op := range []string{"", "cashier"} {
		b := saleInput(t, s, 1, op != "")
		go func() {
			_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) { return placeCart(s, b, op) })
			result <- e
		}()
	}
	if (<-result == nil) == (<-result == nil) {
		t.Fatal("expected one sale")
	}
	s, _ = a.DB.Read(ctx)
	if len(list(s["orders"])) != 1 || num(list(s["products"])[0]["stock"]) != 0 {
		t.Fatal("inventory")
	}
}

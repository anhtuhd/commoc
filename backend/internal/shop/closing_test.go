package shop

import (
	"bytes"
	"context"
	"github.com/jackc/pgx/v5"
	"testing"
)

func closeFixture() State {
	s := fixture()
	s["admins"] = []Object{{"id": "boss", "role": "owner"}}
	s["team"] = []Object{{"id": "acct", "login": "qa", "name": "QA", "active": true, "role": "accountant"}}
	s["orders"] = []Object{
		{"id": "1", "number": "A", "payment": "cash", "paymentStatus": "paid", "total": 100, "createdAt": "2025-12-31T17:30:00Z", "status": "completed", "ops": Object{"channel": "counter"}},
		{"id": "2", "number": "B", "payment": "cod", "paymentStatus": "paid", "total": 200, "paidAt": "2026-01-01T16:59:59Z", "status": "completed", "delivery": Object{"date": "2026-01-01", "slot": "Trưa"}, "ops": Object{"codCheck": Object{"amount": 199}}},
		{"id": "3", "number": "C", "payment": "bank", "paymentStatus": "paid", "total": 300, "paidAt": "2025-12-31T16:59:59Z", "status": "preparing", "delivery": Object{"date": "2026-01-01", "slot": "Chiều"}, "ops": Object{"channel": "pickup"}},
		{"id": "4", "number": "D", "payment": "cod", "paymentStatus": "unpaid", "total": 80, "status": "delivery_failed", "delivery": Object{"date": "2026-01-01", "slot": "Sáng"}},
	}
	lots := []Object{}
	for _, code := range []string{"Cốm", "Chả"} {
		l := Object{"code": code, "product": code, "live": true, "remaining": 5}
		for _, shift := range []string{"Sáng", "Trưa", "Chiều"} {
			appendRow(l, "counts", Object{"at": "2026-01-01T01:00:00Z", "shift": shift, "balance": 5, "amount": 1})
			appendRow(l, "counts", Object{"at": "2026-01-01T02:00:00Z", "shift": shift, "balance": 5, "amount": 4})
		}
		lots = append(lots, l)
	}
	s["mill"] = Object{"lots": lots}
	return s
}
func TestClosingTwoProductsThreeShifts(t *testing.T) {
	s := closeFixture()
	before := encoded(s)
	day := "2026-01-01"
	report, err := closeReport(s, day, "boss")
	if err != nil || !bytes.Equal(before, encoded(s)) {
		t.Fatal(err)
	}
	rows := list(report["rows"])
	if len(rows) != 10 || num(find(report, "rows", "code", "A")["cash"]) != 100 || num(find(report, "rows", "code", "B")["pending"]) != 200 || find(report, "rows", "code", "C")["bank"] != nil || find(report, "rows", "code", "C")["issue"] != "Chờ khách lấy" || find(report, "rows", "code", "D")["issue"] != "Giao thất bại" {
		t.Fatal(rows)
	}
	for _, r := range rows {
		if r["kind"] == "count" && num(r["delta"]) != -1 {
			t.Fatal(r)
		}
	}
	b := Object{"day": day, "revision": report["revision"], "action": "close", "owner": "acct", "reason": "QA", "shift": "Trưa", "cash": 0, "bank": 0, "cod": 199}
	if _, e := saveClosing(s, b, "boss"); e != nil {
		t.Fatal(e)
	}
	if _, e := saveClosing(s, b, "boss"); e == nil {
		t.Fatal("stale")
	}
	snap := list(s["closeHistory:"+day])[0]
	if len(list(snap["rows"])) != 3 {
		t.Fatal(snap)
	}
	for _, k := range []string{"closeHistory:" + day, "audit"} {
		delete(s, k)
	}
	if !bytes.Equal(before, encoded(s)) {
		t.Fatal("changed source")
	}
	o := find(s, "orders", "number", "B")
	o["paymentStatus"] = "refunded"
	o["refundedAt"] = "2026-01-01T17:00:00Z"
	after, _ := closeReport(s, "2026-01-02", "acct")
	refund := find(after, "rows", "code", "B")
	if num(refund["refund"]) != 200 || refund["cod"] != nil || refund["pending"] != nil || num(find(snap, "rows", "code", "B")["pending"]) != 200 {
		t.Fatal("history changed")
	}
	o["delivery"] = Object{"date": "2026-01-03", "slot": "Sáng"}
	moved, _ := closeReport(s, "2026-01-03", "acct")
	if find(moved, "rows", "code", "B")["shift"] != "Sáng" || find(moved, "rows", "code", "B")["refund"] != nil {
		t.Fatal("incorrect shift")
	}
}
func TestClosingFollowupProofAndCarry(t *testing.T) {
	s := closeFixture()
	day := "2026-01-01"
	r, _ := closeReport(s, day, "boss")
	b := Object{"day": day, "action": "follow", "key": find(r, "rows", "code", "B")["key"], "owner": "acct", "done": true, "reason": "QA", "revision": r["revision"]}
	if _, e := saveClosing(s, b, "boss"); e == nil {
		t.Fatal("no proof")
	}
	b["evidence"] = "=TEST"
	if _, e := saveClosing(s, b, "acct"); e != nil {
		t.Fatal(e)
	}
	next, _ := closeReport(s, "2026-01-02", "boss")
	row := find(next, "rows", "code", "B")
	if num(row["pending"]) != 200 || row["cod"] != nil || obj(row["follow"])["evidence"] != "=TEST" {
		t.Fatal(row)
	}
	b["revision"] = next["revision"]
	b["day"] = "2026-01-02"
	obj(find(s, "orders", "number", "B")["ops"])["codCheck"] = Object{"amount": 200}
	if _, e := saveClosing(s, b, "boss"); e == nil {
		t.Fatal("source changed")
	}
}

func TestClosingConcurrentSessions(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	createTestOrder(t, a)
	day := millDay()
	s, err := a.DB.readDay(ctx, day)
	if err != nil {
		t.Fatal(err)
	}
	report, err := closeReport(s, day, a.AdminUser)
	if err != nil {
		t.Fatal(err)
	}
	b := Object{"day": day, "action": "close", "revision": report["revision"], "reason": "QA", "owner": a.AdminUser, "cash": 0, "cod": 0, "bank": 0}
	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, e := a.DB.updateDay(ctx, day, false, func(s State, _ pgx.Tx) (any, error) { return saveClosing(s, b, a.AdminUser) })
			results <- e
		}()
	}
	first, second := <-results, <-results
	if (first == nil) == (second == nil) {
		t.Fatal(first, second)
	}
	live, e := a.DB.Read(ctx)
	if e != nil || live["closeHistory:"+day] != nil {
		t.Fatal("snapshot in storefront", e)
	}
	saved, e := a.DB.readDay(ctx, day)
	if e != nil || len(list(saved["closeHistory:"+day])) != 1 {
		t.Fatal("history", e)
	}
}

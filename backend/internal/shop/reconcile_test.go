package shop

import (
	"bytes"
	"context"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPackingLimit(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	var requests []Object
	_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		cfg := obj(s["shipping"])
		cfg["scheduleEnabled"] = true
		cfg["slots"] = []Object{{"label": "Trưa", "start": "12:00", "capacity": 5, "boxLimit": 20}}
		d := deliveryOptions(s, timeNow())[0]
		for _, k := range []string{"a", "b", "c"} {
			o := Object{"id": k, "createdAt": nowISO(), "number": k, "delivery": d, "status": "new"}
			if k == "c" {
				o["ops"] = Object{"gift": Object{"boxes": 15}}
			}
			appendRow(s, "orders", o)
		}
		if r := deliveryOptions(s, timeNow())[0]; num(r["remaining"]) != 2 || num(r["boxesLeft"]) != 5 {
			t.Fatal(r)
		}
		for _, k := range []string{"one", "two"} {
			appendRow(s, "inquiries", Object{"id": k, "type": "quote", "createdAt": nowISO()})
			b := orderInput()
			b["delivery"] = deliveryOptions(s, timeNow())[0]
			b["inquiry"] = k
			b["pack"] = "Quà"
			b["card"] = "PRIVATE"
			b["boxes"] = 5
			b["expires"] = "2099-01-01"
			b["manualDiscount"] = 0
			b["channel"] = "phone"
			b["fee"] = 0
			b["payment"] = "cod"
			q, e := quoteCart(s, b, true)
			if e != nil {
				return nil, e
			}
			b["quoteRevision"] = q["quoteRevision"]
			r, e := giftAction(s, b, a.AdminUser)
			if e != nil {
				return nil, e
			}
			g := obj(r)["id"]
			if _, e = giftAction(s, Object{"inquiry": k, "previous": g, "action": "approve"}, a.AdminUser); e != nil {
				return nil, e
			}
			requests = append(requests, Object{"inquiry": k, "gift": g})
		}
		return nil, nil
	})
	if e != nil {
		t.Fatal(e)
	}
	ch := make(chan int, 2)
	for _, b := range requests {
		go func() {
			r := httptest.NewRequest("POST", "/api/store/pos-order", bytes.NewReader(encoded(b)))
			r.Header.Set("Origin", a.Site)
			r.AddCookie(&http.Cookie{Name: cookieName, Value: a.session(a.AdminUser)})
			w := httptest.NewRecorder()
			a.store(w, r)
			ch <- w.Code
		}()
	}
	if first, second := <-ch, <-ch; first+second != 600 {
		t.Fatal(first, second)
	}
	s, e := a.DB.Read(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if len(list(s["orders"])) != 4 || num(deliveryOptions(s, timeNow())[0]["boxesLeft"]) != 0 {
		t.Fatal("limit")
	}
	var o Object
	for _, r := range list(s["orders"]) {
		if num(obj(obj(r["ops"])["gift"])["boxes"]) == 5 {
			o = r
		}
	}
	if e = changeOrder(s, Object{"id": o["id"], "status": "confirmed", "paymentStatus": "unpaid"}); e != nil {
		t.Fatal(e)
	}
	v := adminView(s, "production")
	if bytes.Contains(encoded(v), []byte("PRIVATE")) || num(obj(list(v["orders"])[0]["packing"])["boxes"]) != 5 {
		t.Fatal("projection")
	}
	for range 2 {
		if e = changeOrder(s, Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid"}); e != nil {
			t.Fatal(e)
		}
	}
	if num(deliveryOptions(s, timeNow())[0]["boxesLeft"]) != 5 {
		t.Fatal("release")
	}
}
func TestCountDoesNotWriteStock(t *testing.T) {
	s := fixture()
	prepareLots(t, s, 10)
	l := list(obj(s["mill"])["lots"])[0]
	for range 3 {
		b := Object{"code": "A", "revision": productRevision(l), "amount": 9}
		if _, e := reconcile(s, "lot-count", b, "boss"); e != nil {
			t.Fatal(e)
		}
		if _, e := reconcile(s, "lot-count", b, "boss"); e == nil {
			t.Fatal("stale")
		}
	}
	if num(l["remaining"]) != 10 || len(list(l["counts"])) != 3 {
		t.Fatal(l)
	}
	if _, e := placeOrder(s, saleInput(t, s, 3, false)); e != nil {
		t.Fatal(e)
	}
	if num(l["remaining"]) != 7 || len(list(l["moves"])) != 2 {
		t.Fatal(l)
	}
}

func TestScheduleGuard(t *testing.T) {
	s := fixture()
	slot := Object{"label": "A", "start": "12:00", "capacity": 5, "boxLimit": 20}
	s["shipping"] = Object{"slots": []Object{slot}}
	b := Object{"scheduleRevision": scheduleRevision(s)}
	s["orders"] = []Object{{"status": "delivery_failed", "delivery": Object{"date": "2020-01-01", "slot": "A"}, "ops": Object{"gift": Object{"boxes": 15}}}, {"status": "new"}}
	for k, v := range (Object{"label": "B", "capacity": 0, "start": "14:00", "boxLimit": 14}) {
		next := clean(slot)
		next[k] = v
		if guardSchedule(s, b, Object{"slots": []Object{next}}) == nil {
			t.Fatal(k)
		}
	}
	if guardSchedule(s, b, Object{}) == nil {
		t.Fatal("delete")
	}
	if err := guardSchedule(s, b, obj(s["shipping"])); err != nil {
		t.Fatal(err)
	}
	if guardSchedule(s, b, obj(s["shipping"])) == nil {
		t.Fatal("stale")
	}
}

func TestScheduleQuoteWarning(t *testing.T) {
	s := fixture()
	cfg := Object{"scheduleEnabled": true, "slots": []Object{{"label": "A", "start": "12:00", "capacity": 2}}}
	s["shipping"] = cfg
	g := Object{"id": "q1", "version": 1, "approvedBy": "manager", "expires": "2099-01-01", "boxes": 10, "cart": Object{"delivery": deliveryOptions(s, timeNow())[0]}}
	s["inquiries"] = []Object{{"name": "QA", "gifts": []Object{g}}}
	disabled := clean(cfg)
	disabled["scheduleEnabled"] = false
	b := Object{"scheduleRevision": scheduleRevision(s)}
	if guardSchedule(s, b, disabled) == nil {
		t.Fatal("missing acknowledgement")
	}
	b["scheduleAck"] = scheduleImpact(s, disabled, timeNow())["ack"]
	if err := guardSchedule(s, b, disabled); err != nil {
		t.Fatal(err)
	}
}

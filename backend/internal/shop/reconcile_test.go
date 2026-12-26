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
		for _, k := range []string{"one", "two"} {
			appendRow(s, "inquiries", Object{"id": k, "type": "quote", "createdAt": nowISO()})
			b := orderInput()
			b["delivery"] = deliveryOptions(s, timeNow())[0]
			b["inquiry"] = k
			b["pack"] = "Quà"
			b["card"] = "PRIVATE"
			b["boxes"] = 15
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
	if len(list(s["orders"])) != 1 || num(deliveryOptions(s, timeNow())[0]["boxesLeft"]) != 5 {
		t.Fatal("limit")
	}
	o := list(s["orders"])[0]
	if e = changeOrder(s, Object{"id": o["id"], "status": "confirmed", "paymentStatus": "unpaid"}); e != nil {
		t.Fatal(e)
	}
	v := adminView(s, "production")
	if bytes.Contains(encoded(v), []byte("PRIVATE")) || num(obj(list(v["orders"])[0]["packing"])["boxes"]) != 15 {
		t.Fatal("projection")
	}
	for range 2 {
		if e = changeOrder(s, Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid"}); e != nil {
			t.Fatal(e)
		}
	}
	if num(deliveryOptions(s, timeNow())[0]["boxesLeft"]) != 20 {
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

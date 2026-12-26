package shop

import (
	"bytes"
	"context"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

func TestGiftConversion(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	var request Object
	_, err := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		s["inquiries"] = []Object{{"id": "qa", "type": "quote", "createdAt": nowISO()}}
		c := obj(s["shipping"])
		c["scheduleEnabled"] = true
		c["slots"] = []Object{{"label": "Sáng", "start": "09:00", "capacity": 1}}
		b := orderInput()
		b["delivery"] = deliveryOptions(s, timeNow())[0]
		b["inquiry"] = "qa"
		b["pack"] = "Hộp"
		b["boxes"] = 1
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
		result, e := giftAction(s, b, a.AdminUser)
		if e != nil {
			return nil, e
		}
		request = Object{"inquiry": "qa", "gift": obj(result)["id"]}
		if _, e = approvedGift(s, request); e == nil {
			t.Fatal("draft converted")
		}
		approve := Object{"inquiry": "qa", "previous": request["gift"], "action": "approve"}
		if _, e = giftAction(s, approve, "visitor"); e == nil {
			t.Fatal("permission")
		}
		return giftAction(s, approve, a.AdminUser)
	})
	if err != nil {
		t.Fatal(err)
	}
	s, e := a.DB.Read(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if len(list(s["orders"])) != 0 || num(list(s["products"])[0]["stock"]) != 2 {
		t.Fatal("draft reservation")
	}
	g, err := approvedGift(s, request)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []func(){
		func() { g["expires"] = "2000-01-01" },
		func() { list(s["products"])[0]["stock"] = 1 },
		func() { list(s["products"])[0]["price"] = 1 },
		func() { s["orders"] = []Object{{"delivery": obj(g["cart"])["delivery"], "status": "new"}} },
	} {
		f()
		if _, e = approvedGift(s, request); e == nil {
			t.Fatal("stale gift")
		}
		s, e = a.DB.Read(ctx)
		if e != nil {
			t.Fatal(e)
		}
		g, _ = approvedGift(s, request)
	}
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() {
			r := httptest.NewRequest("POST", "/api/store/pos-order", bytes.NewReader(encoded(request)))
			r.Header.Set("Origin", a.Site)
			r.AddCookie(&http.Cookie{Name: cookieName, Value: a.session(a.AdminUser)})
			w := httptest.NewRecorder()
			a.store(w, r)
			if w.Code != 200 {
				t.Error(w.Code, w.Body.String())
			}
		})
	}
	wg.Wait()
	s, e = a.DB.Read(ctx)
	if e != nil || len(list(s["orders"])) != 1 || num(list(s["products"])[0]["stock"]) != 1 {
		t.Fatal("duplicate order", e)
	}
	o := list(s["orders"])[0]
	if obj(obj(o["ops"])["gift"])["pack"] != "Hộp" {
		t.Fatal("missing packing details")
	}
	for _, status := range []string{"confirmed", "preparing", "shipping", "completed"} {
		if e = changeOrder(s, Object{"id": o["id"], "status": status, "paymentStatus": "paid"}); e != nil {
			t.Fatal(e)
		}
	}
}

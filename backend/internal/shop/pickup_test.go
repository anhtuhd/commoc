package shop

import (
	"bytes"
	"testing"
	"time"
)

func TestExceptionalCalendar(t *testing.T) {
	for _, day := range []string{"2026-12-31", "2027-02-06", "2028-02-29"} {
		now, _ := time.Parse(time.RFC3339, day+"T00:00:00+07:00")
		s := fixture()
		cfg := obj(s["shipping"])
		cfg["scheduleEnabled"] = true
		cfg["slots"] = []Object{{"label": "A", "start": "12:00", "capacity": 1, "boxLimit": 3}}
		cfg["exceptions"] = []Object{{"date": day, "slot": "A", "capacity": 3, "boxLimit": 10}, {"date": now.AddDate(0, 0, 1).Format("2006-01-02"), "closed": true}}
		r := deliveryOptions(s, now)
		if len(r) != 6 || num(r[0]["remaining"]) != 3 || num(r[0]["boxesLeft"]) != 10 || num(r[1]["remaining"]) != 1 {
			t.Fatal(r)
		}
		if scheduleRows(s, cfg, now, true)[1]["status"] != "Nghỉ" {
			t.Fatal("closed")
		}
		s["orders"] = []Object{{"status": "confirmed", "delivery": r[0]}, {"status": "new", "delivery": r[0]}}
		if len(scheduleImpact(s, clean(cfg, "exceptions"), now)["conflicts"].([]string)) == 0 {
			t.Fatal("removal below booked")
		}
		closed := clean(cfg)
		closed["exceptions"] = []Object{{"date": day, "slot": "A", "closed": true}}
		if len(scheduleImpact(s, closed, now)["conflicts"].([]string)) != 0 || scheduleRows(s, closed, now, true)[0]["status"] != "Nghỉ" {
			t.Fatal("must allow closing without losing existing orders")
		}
	}
}

func collectFixture(t *testing.T, payment string) (State, Object) {
	t.Helper()
	s := fixture()
	s["admins"] = []Object{{"id": "owner", "role": "owner"}}
	cfg := obj(s["shipping"])
	cfg["pickup"] = Object{"enabled": true, "start": "12:00", "end": "14:00", "address": "12 QA Hà Nội", "capacity": 1}
	cfg["scheduleEnabled"] = true
	cfg["slots"] = []Object{{"label": "A", "start": "12:00", "capacity": 1}}
	b := orderInput()
	b["payment"] = payment
	obj(b["customer"])["region"] = "pickup"
	b["delivery"] = scheduleRows(s, pickupConfig(cfg), timeNow(), false)[0]
	attachQuote(s, b)
	o, e := placeOrder(s, b)
	if e != nil {
		t.Fatal(e)
	}
	if num(o["shipping"]) != 0 || o["paymentStatus"] != "unpaid" || num(deliveryOptions(s, timeNow())[0]["remaining"]) != 1 {
		t.Fatal("pickup consumed delivery or paid early")
	}
	if _, e = placeOrder(s, b); e != nil {
		t.Fatal(e)
	}
	b["key"] = "unique-request-002"
	if _, e = placeOrder(s, b); e == nil {
		t.Fatal("overbooked")
	}
	return s, o
}

func TestPickupHandover(t *testing.T) {
	for _, method := range []string{"cash", "bank"} {
		s, o := collectFixture(t, method)
		a := App{}
		act := func(status, payment string, h bool) error {
			_, e := a.adminAction(s, "order", Object{"id": o["id"], "status": status, "paymentStatus": payment, "handover": h}, "owner")
			return e
		}
		if e := act("confirmed", "unpaid", false); e != nil {
			t.Fatal(e)
		}
		paid := "unpaid"
		if method == "bank" {
			if act("preparing", "unpaid", false) == nil {
				t.Fatal("unpaid transfer")
			}
			paid = "paid"
		} else if act("confirmed", "paid", false) == nil {
			t.Fatal("early cash")
		}
		if e := act("preparing", paid, false); e != nil {
			t.Fatal(e)
		}
		if act("shipping", paid, false) == nil || act("completed", paid, false) == nil {
			t.Fatal("missing handover")
		}
		if e := act("completed", paid, true); e != nil {
			t.Fatal(e)
		}
		if o["paymentStatus"] != "paid" || obj(obj(o["ops"])["handover"])["at"] == nil {
			t.Fatal("receipt")
		}
		before := encoded(s)
		if act("completed", paid, true) != nil || !bytes.Equal(before, encoded(s)) {
			t.Fatal("duplicate")
		}
	}
}
func TestPickupCancellation(t *testing.T) {
	for _, stage := range []string{"new", "preparing", "spoiled", "expired"} {
		method := "cash"
		if stage == "expired" {
			method = "bank"
		}
		s, o := collectFixture(t, method)
		b := Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid"}
		if stage == "expired" {
			expireOrders(s, timeNow().Add(48*time.Hour))
			if o["status"] != "cancelled" {
				t.Fatal("late bank")
			}
		} else {
			if stage != "new" {
				o["status"] = "preparing"
				if changeOrder(s, b) == nil {
					t.Fatal("missing return decision")
				}
				b["restock"] = stage != "spoiled"
			}
			for range 2 {
				if e := changeOrder(s, b); e != nil {
					t.Fatal(e)
				}
			}
		}
		want := 2.
		if stage == "spoiled" {
			want = 1
		}
		if num(list(s["products"])[0]["stock"]) != want {
			t.Fatal(stage)
		}
	}
}

func TestPickupShelfLife(t *testing.T) {
	s := fixture()
	prepareLots(t, s, 1)
	list(obj(s["mill"])["lots"])[0]["expiry"] = millDay()
	cfg := obj(s["shipping"])
	cfg["pickup"] = Object{"enabled": true, "start": "12:00", "end": "14:00", "address": "12 QA Hà Nội", "capacity": 1}
	b := orderInput()
	obj(b["customer"])["region"] = "pickup"
	b["delivery"] = scheduleRows(s, pickupConfig(cfg), timeNow(), false)[1]
	attachQuote(s, b)
	if _, e := placeOrder(s, b); e == nil {
		t.Fatal("expired before collection")
	}
}

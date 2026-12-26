package shop

import (
	"strings"
	"testing"
)

func TestFailedDeliveryReturn(t *testing.T) {
	for _, restock := range []bool{true, false} {
		s := fixture()
		b := orderInput()
		b["payment"] = "cod"
		o, _ := placeOrder(s, b)
		o["status"] = "shipping"
		change := Object{"id": o["id"], "status": "delivery_failed", "paymentStatus": "unpaid"}
		if changeOrder(s, change) == nil {
			t.Fatal("missing reason")
		}
		change["failureReason"] = "Không liên lạc được"
		for _, status := range []string{"delivery_failed", "shipping", "delivery_failed"} {
			change["status"] = status
			if err := changeOrder(s, change); err != nil {
				t.Fatal(err)
			}
		}
		if len(list(obj(o["ops"])["failures"])) != 2 {
			t.Fatal("lost attempts")
		}
		change["status"] = "cancelled"
		if changeOrder(s, change) == nil {
			t.Fatal("must explicitly handle returns")
		}
		change["restock"] = restock
		for range 2 {
			if e := changeOrder(s, change); e != nil {
				t.Fatal(e)
			}
		}
		want := 1.
		if restock {
			want++
		}
		if num(list(s["products"])[0]["stock"]) != want {
			t.Fatal("wrong restock")
		}
	}
}

func TestPausedAndPOS(t *testing.T) {
	s := fixture()
	b := orderInput()
	b["payment"] = "cod"
	b["channel"] = "counter"
	b["manualDiscount"] = float64(5000)
	b["fee"] = float64(0)
	s["costs"] = Object{"com": 40000}
	o, e := placeOrder(s, b)
	if e != nil || num(o["total"]) != 130000 || obj(o["ops"])["channel"] != "web" {
		t.Fatal("forged overrides or wrong web quote", e)
	}
	s["salesMode"] = "paused"
	if _, e = placeOrder(s, b); e != nil {
		t.Fatal("replay", e)
	}
	b["key"] = id()
	if _, e = placeOrder(s, b); e == nil {
		t.Fatal("paused")
	}
	b["payment"] = "cash"
	q, e := quoteCart(s, b, true)
	if e != nil {
		t.Fatal(e)
	}
	if _, e := placeCart(s, b, "sales"); e == nil {
		t.Fatal("stale quote")
	}
	b["quoteRevision"] = q["quoteRevision"]
	for range 2 {
		p, err := placeCart(s, b, "sales")
		if err != nil || num(p["total"]) != 95000 || p["paymentStatus"] != "paid" || p["status"] != "completed" {
			t.Fatal(err, p)
		}
		obj(s["costs"])["com"] = 50000
		if num(obj(p["ops"])["cost"]) != 40000 {
			t.Fatal("cost changed")
		}
	}
	if num(list(s["products"])[0]["stock"]) != 0 {
		t.Fatal("stock")
	}
	b["manualDiscount"] = float64(-1)
	if _, e = placeCart(s, b, "sales"); e == nil {
		t.Fatal("key conflict")
	}
}

func TestTeamAndRedaction(t *testing.T) {
	s := fixture()
	a := App{AdminUser: "boss"}
	s["admins"] = []Object{{"id": "boss", "role": "owner"}}
	b := Object{"login": "linh", "role": "staff", "name": "Linh", "password": "test long password", "active": true}
	if _, e := a.adminAction(s, "team", b, "boss"); e != nil {
		t.Fatal(e)
	}
	u := str(list(s["team"])[0]["id"])
	if role(s, u) != "staff" {
		t.Fatal("bad role")
	}
	if _, e := a.adminAction(s, "team", b, u); e == nil {
		t.Fatal("escalation")
	}
	s["costs"] = Object{"com": 42421}
	if _, e := placeOrder(s, orderInput()); e != nil {
		t.Fatal(e)
	}
	for _, r := range []string{"staff", "production", "warehouse", "editor"} {
		raw := string(encoded(adminView(s, r)))
		if strings.Contains(raw, "42421") || strings.Contains(raw, "credential") || (r != "staff" && strings.Contains(raw, "0900000000")) {
			t.Fatal("private data exposed to", r)
		}
	}
	b["id"] = u
	b["active"] = false
	b["password"] = ""
	if _, e := a.adminAction(s, "team", b, "boss"); e != nil || role(s, u) != "" {
		t.Fatal("old cookie still valid", e)
	}
}

package shop

import (
	"strings"
	"testing"
)

func TestReadinessByChannel(t *testing.T) {
	s := fixture()
	a := App{Mode: "live", AutoMatch: true}
	s["salesMode"] = "paused"
	brand := obj(s["brand"])
	delete(brand, "bankAccount")
	r := a.readiness(s)
	if !yes(r["cod"]) || yes(r["bank"]) || yes(r["webhook"]) || yes(r["sepay"]) {
		t.Fatal(r)
	}
	brand["bankAccount"] = "123456"
	s["payments"] = Object{"enabled": true, "accountNumber": "123456", "bankBin": "970422", "gateway": "MB"}
	a.SePaySecret = strings.Repeat("x", 32)
	r = a.readiness(s)
	if !yes(r["bank"]) || !yes(r["qr"]) || !yes(r["sepay"]) || !yes(r["webhook"]) || !yes(r["cod"]) {
		t.Fatal(r)
	}
	brand["bankBin"] = ""
	r = a.readiness(s)
	if yes(r["sepay"]) || yes(r["qr"]) || !yes(r["bank"]) {
		t.Fatal("manual transfer should work without QR", r)
	}
	obj(s["shipping"])["enabled"] = false
	if yes(a.readiness(s)["cod"]) || s["salesMode"] != "paused" {
		t.Fatal("configuration changed mode")
	}
}

func TestKitchenViewOnlyExposesPreparationFields(t *testing.T) {
	s := fixture()
	b := orderInput()
	b["payment"] = "cod"
	o, e := placeOrder(s, b)
	if e != nil {
		t.Fatal(e)
	}
	o["status"] = "confirmed"
	i := list(o["items"])[0]
	i["note"] = "ít ngọt"
	i["internalCost"] = 12347
	i["options"] = []Object{{"id": "s", "name": "nhỏ", "priceDelta": 27000, "private": "must not leak"}}
	s["shipping"] = Object{"fee": 5000, "slots": []Object{{"label": "Sáng", "start": "08:00", "capacity": 30}}}
	obj(s["brand"])["phone"] = "0900000000"
	view := adminView(s, "production")
	if !strings.Contains(string(encoded(view["shipping"])), "08:00") {
		t.Fatal("missing slot start")
	}
	raw := string(encoded(view))
	for _, blocked := range []string{"customer", "price", "actualFee", "bankAccount", "fee", "phone", "private", "internalCost", "capacity", "payment", "readiness"} {
		if strings.Contains(raw, "\""+blocked+"\"") {
			t.Errorf("unexpected %s", blocked)
		}
	}
	if !strings.Contains(raw, "ít ngọt") || !strings.Contains(raw, "nhỏ") || len(list(view["orders"])) != 1 {
		t.Fatal("missing preparation fields")
	}
}

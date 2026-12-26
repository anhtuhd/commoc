package shop

import (
	"encoding/json"
	"testing"
)

func TestProductFormDoesNotOverwriteCheckout(t *testing.T) {
	var s State
	if err := json.Unmarshal(Seed, &s); err != nil {
		t.Fatal(err)
	}
	s["admins"] = []Object{{"id": "qa", "role": "owner"}}
	app := &App{}
	p := list(s["products"])[0]
	stale := adminProducts(s)[0]
	oldStock := num(p["stock"])
	b := orderInput()
	b["payment"] = "cod"
	b["items"] = []Object{{"id": p["id"], "quantity": 1}}
	attachQuote(s, b)
	if _, err := placeOrder(s, b); err != nil {
		t.Fatal(err)
	}
	stale["name"] = "Đổi tên món"
	if _, err := app.adminAction(s, "product", stale, "qa"); err == nil || num(p["stock"]) != oldStock-1 {
		t.Fatal("old form replaced inventory")
	}
	delete(stale, "productRevision")
	if _, err := app.adminAction(s, "product", stale, "qa"); err == nil {
		t.Fatal("legacy update accepted")
	}
	fresh := adminProducts(s)[0]
	fresh["name"] = stale["name"]
	if _, err := app.adminAction(s, "product", fresh, "qa"); err != nil || p["name"] != fresh["name"] || num(p["stock"]) != oldStock-1 || p["productRevision"] != nil {
		t.Fatal("fresh edit lost data", err)
	}
	if _, err := app.adminAction(s, "product", fresh, "qa"); err == nil {
		t.Fatal("stale edit accepted after rename")
	}
	created := clean(fresh, "productRevision")
	created["id"] = "other"
	created["sku"] = "OTHER"
	if _, err := app.adminAction(s, "product", created, "qa"); err != nil {
		t.Fatal(err)
	}
	if _, err := app.adminAction(s, "product", created, "qa"); err == nil {
		t.Fatal("duplicate create replaced product")
	}
}

func TestFixedQuoteMustBeConfirmed(t *testing.T) {
	for _, field := range []string{"price", "fee", "coupon", "missing", "changed_cart"} {
		t.Run(field, func(t *testing.T) {
			s := fixture()
			b := orderInput()
			b["payment"] = "cod"
			coupon := Object{"code": "QA", "active": true, "endsAt": "2099-12-31", "percent": 10, "limit": 5, "maxDiscount": 50000}
			s["coupons"] = []Object{coupon}
			b["coupon"] = "QA"
			attachQuote(s, b)
			p := list(s["products"])[0]
			switch field {
			case "price":
				p["price"] = 120000
			case "fee":
				obj(s["shipping"])["fee"] = 50000
			case "coupon":
				coupon["percent"] = 12
			case "missing":
				delete(b, "quoteRevision")
			case "changed_cart":
				list(b["items"])[0]["quantity"] = 2
			}
			if _, err := placeOrder(s, b); err == nil || len(list(s["orders"])) != 0 || num(p["stock"]) != 2 || num(coupon["used"]) != 0 {
				t.Fatal("unchecked quote or reservation leaked")
			}
			attachQuote(s, b)
			o, err := placeOrder(s, b)
			if err != nil {
				t.Fatal(err)
			}
			p["price"] = 170000
			again, err := placeOrder(s, b)
			if err != nil || o["id"] != again["id"] || num(coupon["used"]) != 1 {
				t.Fatal("replay must return original order", err)
			}
		})
	}
}

func TestRefundAfterCancellationRestoresOnlyOnce(t *testing.T) {
	for _, method := range []string{"cod", "bank"} {
		s := fixture()
		b := orderInput()
		b["payment"] = method
		s["coupons"] = []Object{{"code": "QA", "active": true, "endsAt": "2099-12-31", "percent": 10, "limit": 5, "maxDiscount": 50000, "used": 1}}
		b["coupon"] = "QA"
		attachQuote(s, b)
		o, e := placeOrder(s, b)
		if e != nil {
			t.Fatal(e)
		}
		markPaid(o, "test:1")
		req := Object{"id": o["id"], "status": "cancelled", "paymentStatus": "paid", "note": "Hủy theo yêu cầu"}
		if err := changeOrder(s, req); err != nil {
			t.Fatal(err)
		}
		req["paymentStatus"] = "refunded"
		req["refundReason"] = "Khách hủy đơn"
		req["refundReference"] = "QA-01"
		for n := 0; n < 2; n++ {
			if err := changeOrder(s, req); err != nil {
				t.Fatal(err)
			}
			if num(list(s["products"])[0]["stock"]) != 2 || num(list(s["coupons"])[0]["used"]) != 1 || o["paymentStatus"] != "refunded" || o["sepayTransactionId"] != "test:1" {
				t.Fatal("inconsistent refund")
			}
		}
	}
}

func TestRefundBlocksForwardTransitions(t *testing.T) {
	for _, method := range []string{"cod", "bank"} {
		for _, from := range []string{"new", "confirmed", "preparing", "shipping"} {
			for _, prev := range []string{"paid", "refunded"} {
				for _, payment := range []string{"paid", "unpaid", "refunded"} {
					if prev == "paid" && payment != "refunded" {
						continue
					}
					s := fixture()
					o := Object{"id": "test", "payment": method, "status": from, "paymentStatus": prev}
					s["orders"] = []Object{o}
					req := Object{"id": "test", "status": transitions[from][0], "paymentStatus": payment, "refundReason": "Hủy đơn", "refundReference": "QA"}
					if err := changeOrder(s, req); err == nil || o["status"] != from || o["paymentStatus"] != prev {
						t.Errorf("accepted %s %s %s to %s", method, from, prev, payment)
					}
				}
			}
		}
	}
}

func TestOwnerRefundEvidenceAndPermissions(t *testing.T) {
	for _, pair := range [][2]string{{"confirmed", "cancelled"}, {"cancelled", "cancelled"}, {"completed", "completed"}} {
		s := fixture()
		s["admins"] = []Object{{"id": "admin", "role": "owner"}, {"id": "agent", "role": "staff"}}
		app := &App{}
		o, err := placeOrder(s, orderInput())
		if err != nil {
			t.Fatal(err)
		}
		o["status"] = pair[0]
		markPaid(o, "test:1")
		b := Object{"id": o["id"], "paymentStatus": "refunded", "status": pair[1]}
		if _, err = app.adminAction(s, "order", b, "admin"); err == nil {
			t.Fatal("refund without proof")
		}
		b["refundReference"] = "QA-42"
		b["refundReason"] = " Hoàn theo yêu cầu "
		if _, err = app.adminAction(s, "order", b, "agent"); err == nil {
			t.Fatal("staff refund allowed")
		}
		if o["paymentStatus"] != "paid" || o["status"] != pair[0] || num(list(s["products"])[0]["stock"]) != 1 {
			t.Fatal("failed refund mutated order")
		}
		if _, err = app.adminAction(s, "order", b, "admin"); err != nil {
			t.Fatal(err)
		}
		if o["refundedBy"] != "admin" || o["refundReason"] != "Hoàn theo yêu cầu" || o["refundReference"] != "QA-42" || o["refundedAt"] == nil {
			t.Fatal("missing evidence")
		}
		stock := float64(1)
		if pair[0] == "confirmed" {
			stock = 2
		}
		if num(list(s["products"])[0]["stock"]) != stock {
			t.Fatal("incorrect restock")
		}
		b["refundReference"] = "replaced"
		if _, err = app.adminAction(s, "order", b, "admin"); err != nil || o["refundReference"] != "QA-42" {
			t.Fatal("refund evidence modified")
		}
		b["paymentStatus"] = "paid"
		if _, err = app.adminAction(s, "order", b, "admin"); err == nil {
			t.Fatal("reversed refund")
		}
	}
}

func TestInvalidRefundDoesNotCancel(t *testing.T) {
	s := fixture()
	o, err := placeOrder(s, orderInput())
	if err != nil {
		t.Fatal(err)
	}
	b := Object{"id": o["id"], "paymentStatus": "refunded", "status": "cancelled", "refundReason": "Hủy", "refundReference": "QA-02"}
	if err = changeOrder(s, b); err == nil || o["status"] != "new" {
		t.Fatal("unpaid order refunded")
	}
	markPaid(o, "test:2")
	b["status"] = "new"
	if err = changeOrder(s, b); err == nil {
		t.Fatal("refund for open order accepted")
	}
}

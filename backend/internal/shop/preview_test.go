package shop

import (
	"bytes"
	"testing"
	"time"
)

func TestSchedulePreview(t *testing.T) {
	s := fixture()
	d := Object{"date": "2026-12-27", "slot": "Sáng"}
	s["orders"] = []Object{{"delivery": d, "status": "confirmed"}, {"delivery": d, "status": "cancelled"}}
	cfg := Object{"scheduleEnabled": true, "leadHours": 2, "maxDays": 3, "slots": []Object{{"label": "Sáng", "start": "09:00", "capacity": 1}}}
	before := encoded(s)
	now, _ := time.Parse(time.RFC3339, "2026-12-26T01:00:00Z")
	rows := scheduleRows(s, cfg, now, true)
	if len(rows) != 7 || rows[0]["status"] != "Quá giờ chốt" || rows[1]["status"] != "Đã đầy" || rows[2]["status"] != "Còn chỗ" || rows[3]["status"] != "Chưa mở" || !bytes.Equal(before, encoded(s)) {
		t.Fatal(rows)
	}
	if len(deliveryOptions(s, now)) != 0 || len(scheduleRows(s, cfg, now, false)) != 1 {
		t.Fatal("preview changed live slots")
	}
}
func TestGiftEstimate(t *testing.T) {
	s := fixture()
	s["admins"] = []Object{{"id": "owner", "role": "owner"}}
	i := Object{"id": "qa", "type": "quote"}
	s["inquiries"] = []Object{i}
	b := orderInput()
	b["inquiry"] = "qa"
	b["pack"] = "Hộp"
	b["boxes"] = 1
	b["expires"] = "2099-01-01"
	b["manualDiscount"] = 0
	b["channel"] = "phone"
	b["fee"] = 0
	b["payment"] = "cod"
	b["preliminary"] = true
	q, e := quoteCart(s, b, true)
	if e != nil {
		t.Fatal(e)
	}
	b["quoteRevision"] = q["quoteRevision"]
	result, e := giftAction(s, b, "owner")
	if e != nil {
		t.Fatal(e)
	}
	prev := obj(result)["id"]
	if _, e = giftAction(s, Object{"inquiry": "qa", "previous": prev, "action": "approve"}, "owner"); e == nil {
		t.Fatal("approved estimate")
	}
	if _, e = approvedGift(s, Object{"inquiry": "qa", "gift": prev}); e == nil {
		t.Fatal("converted estimate")
	}
	if len(list(s["orders"])) != 0 || num(list(s["products"])[0]["stock"]) != 2 {
		t.Fatal("reserved")
	}
	b["previous"] = prev
	b["preliminary"] = false
	if _, e = giftAction(s, b, "owner"); e == nil {
		t.Fatal("no slot")
	}
	cfg := obj(s["shipping"])
	cfg["scheduleEnabled"] = true
	cfg["slots"] = []Object{{"label": "Trưa", "start": "12:00", "capacity": 2}}
	b["delivery"] = deliveryOptions(s, timeNow())[0]
	list(s["products"])[0]["price"] = 110000
	if _, e = giftAction(s, b, "owner"); e == nil {
		t.Fatal("stale price")
	}
	q, _ = quoteCart(s, b, true)
	b["quoteRevision"] = q["quoteRevision"]
	if _, e = giftAction(s, b, "owner"); e != nil {
		t.Fatal(e)
	}
	if _, e = giftAction(s, b, "owner"); e == nil {
		t.Fatal("stale version")
	}
	versions := list(i["gifts"])
	if len(versions) != 2 || num(obj(versions[1]["price"])["total"]) != 100000 || versions[0]["approvedBy"] != nil {
		t.Fatal(versions)
	}
}

package shop

import (
	"bytes"
	"testing"
)

func TestCareConsentAndTaskVersions(t *testing.T) {
	s := fixture()
	s["admins"] = []Object{{"id": "owner", "role": "owner"}}
	phone := "0900000000"
	s["orders"] = []Object{{"customer": Object{"phone": phone}, "paymentStatus": "paid", "status": "completed", "total": 15000}}
	before := encoded(s["orders"])
	b := Object{"phone": phone, "title": "Hẹn QA", "owner": "owner", "action": "save", "due": "2099-01-01"}
	reject := func() {
		t.Helper()
		if _, e := careChange(s, b, "owner"); e == nil {
			t.Fatal("should reject", b)
		}
	}
	reject()
	consent := func(ok bool) {
		_, e := operationalChange(s, "crm", Object{"phone": phone, "consent": ok, "revision": obj(obj(s["crm"])[phone])["revision"]})
		if e != nil {
			t.Fatal(e)
		}
	}
	consent(true)
	b["revision"] = obj(obj(s["crm"])[phone])["revision"]
	save := func() {
		t.Helper()
		if _, e := careChange(s, b, "owner"); e != nil {
			t.Fatal(e)
		}
	}
	save()
	reject()
	task := list(s["care"])[0]
	b["id"] = task["id"]
	b["version"] = task["version"]
	b["due"] = "2099-01-02"
	save()
	reject()
	b["version"] = task["version"]
	b["action"] = "finish"
	b["result"] = "reached"
	consent(false)
	reject()
	consent(true)
	reject()
	if len(list(adminView(s, "staff")["care"])) != 0 || !bytes.Equal(before, encoded(s["orders"])) {
		t.Fatal("withdrawal")
	}
}
func TestReasonRequiresLatestUnconverted(t *testing.T) {
	s := fixture()
	s["admins"] = []Object{{"id": "owner", "role": "owner"}}
	g := Object{"id": "v2"}
	i := Object{"id": "qa", "gifts": []Object{g, {"id": "v1"}}}
	s["inquiries"] = []Object{i}
	b := Object{"gift": "v1", "inquiry": "qa", "reason": "multi"}
	if _, e := quoteReason(s, b, "owner"); e == nil {
		t.Fatal("old version")
	}
	b["gift"] = "v2"
	if _, e := quoteReason(s, b, "owner"); e != nil {
		t.Fatal(e)
	}
	if _, e := quoteReason(s, b, "owner"); e == nil {
		t.Fatal("stale edit")
	}
	b["previous"] = obj(i["blocker"])["id"]
	g["number"] = "MV"
	if _, e := quoteReason(s, b, "owner"); e == nil {
		t.Fatal("sold")
	}
}

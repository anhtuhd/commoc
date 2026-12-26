package shop

import (
	"fmt"
	"sort"
	"time"
)

type shiftKey struct{ date, slot string }
type load struct {
	orders, open int
	boxes        float64
}

func reservations(s State) map[shiftKey]load {
	counts := map[shiftKey]load{}
	for _, o := range list(s["orders"]) {
		if o["status"] == "cancelled" {
			continue
		}
		d := obj(o["delivery"])
		k := shiftKey{str(d["date"]), str(d["slot"])}
		if k.date == "" || k.slot == "" {
			continue
		}
		n := counts[k]
		n.orders++
		n.boxes += num(obj(obj(o["ops"])["gift"])["boxes"])
		if o["status"] != "completed" {
			n.open++
		}
		counts[k] = n
	}
	return counts
}

func scheduleRevision(s State) string {
	return productRevision(Object{"config": s["shipping"], "version": s["scheduleVersion"]})
}

// Open orders keep their slot even after a failed delivery. Completed orders
// still count against today's limits until the service date has passed.
func scheduleImpact(s State, next Object, now time.Time) Object {
	old := obj(s["shipping"])
	today := now.In(time.FixedZone("VN", 25200)).Format("2006-01-02")
	conflicts, warnings := []string{}, []string{}
	for k, n := range reservations(s) {
		if n.open == 0 && k.date < today {
			continue
		}
		before := find(old, "slots", "label", k.slot)
		after := find(next, "slots", "label", k.slot)
		if before == nil && after == nil {
			continue
		}
		reason := ""
		switch {
		case after == nil:
			reason = "Không thể xóa hoặc đổi tên ca."
		case before != nil && before["start"] != after["start"]:
			reason = "Không thể đổi giờ ca."
		case num(after["capacity"]) < float64(n.orders) || num(after["boxLimit"]) > 0 && num(after["boxLimit"]) < n.boxes:
			reason = "Hạn mức thấp hơn lượng đã nhận."
		}
		if reason != "" {
			conflicts = append(conflicts, fmt.Sprintf("%s · %s · %d đơn, %.0f hộp. %s", k.date, k.slot, n.orders, n.boxes, reason))
		}
	}
	available := map[shiftKey]Object{}
	for _, r := range scheduleRows(s, next, now, false) {
		available[shiftKey{str(r["date"]), str(r["slot"])}] = r
	}
	for _, i := range list(s["inquiries"]) {
		versions := list(i["gifts"])
		if len(versions) == 0 {
			continue
		}
		g := versions[0]
		if yes(g["preliminary"]) || g["number"] != nil || str(g["expires"]) < today {
			continue
		}
		d := obj(obj(g["cart"])["delivery"])
		k := shiftKey{str(d["date"]), str(d["slot"])}
		a := available[k]
		if a == nil || a["boxesLeft"] != nil && num(a["boxesLeft"]) < num(g["boxes"]) || find(old, "slots", "label", k.slot)["start"] != find(next, "slots", "label", k.slot)["start"] {
			warnings = append(warnings, fmt.Sprintf("%s · %s · %s · V%.0f · %.0f hộp", k.date, k.slot, str(i["name"]), num(g["version"]), num(g["boxes"])))
		}
	}
	sort.Strings(conflicts)
	sort.Strings(warnings)
	return Object{"conflicts": conflicts, "warnings": warnings, "ack": productRevision(Object{"next": next, "warnings": warnings})}
}
func guardSchedule(s State, b, next Object) error {
	if str(b["scheduleRevision"]) != scheduleRevision(s) {
		return fail("Lịch đã đổi. Tải lại cấu hình trước khi lưu.")
	}
	impact := scheduleImpact(s, next, timeNow())
	if c := impact["conflicts"].([]string); len(c) > 0 {
		return fail(c[0])
	}
	if len(impact["warnings"].([]string)) > 0 && b["scheduleAck"] != impact["ack"] {
		return fail("Có báo giá cần xem lại. Kiểm tra tác động trước khi lưu.")
	}
	s["scheduleVersion"] = id()
	return nil
}

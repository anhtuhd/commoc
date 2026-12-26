package shop

import (
	"sort"
	"strings"
	"time"
)

func closeDayOf(raw any) string {
	t := parseTime(raw)
	if t.IsZero() {
		return ""
	}
	return t.In(time.FixedZone("VN", 25200)).Format("2006-01-02")
}

func closeOwners(s State) []Object {
	out := []Object{}
	for _, m := range list(s["admins"]) {
		if m["role"] == "owner" {
			out = append(out, Object{"id": m["id"], "name": "Chủ cửa hàng"})
		}
	}
	for _, m := range list(s["team"]) {
		if yes(m["active"]) && contains([]string{"manager", "accountant"}, str(m["role"])) {
			out = append(out, kitchenFields(m, "id", "name"))
		}
	}
	return out
}

func closeShift(v any) string {
	if label := strings.TrimSpace(str(v)); label != "" {
		return label
	}
	return "Chưa xếp ca"
}

// Money follows its own timestamp. A fulfillment issue is classified once,
// even when a failed delivery also has a pending COD settlement.
func closingRows(s State, day string) []Object {
	rows := []Object{}
	latest := map[string]Object{}
	for _, e := range list(s["closeEvents"]) {
		latest[str(e["key"])] = e
	}
	add := func(r Object) {
		if e := latest[str(r["key"])]; e != nil {
			r["follow"] = e
		}
		rows = append(rows, r)
	}
	for _, o := range list(s["orders"]) {
		d, ops := obj(o["delivery"]), obj(o["ops"])
		date := str(d["date"])
		if date == "" {
			date = closeDayOf(o["createdAt"])
		}
		status, payment, method := str(o["status"]), str(o["paymentStatus"]), str(o["payment"])
		total := num(o["total"])
		r := Object{"code": o["number"], "kind": "order", "date": date, "shift": closeShift(d["slot"]), "status": status, "payment": payment, "method": method, "total": total, "channel": ops["channel"], "paidAt": o["paidAt"], "refundedAt": o["refundedAt"], "at": o["createdAt"]}
		paid := payment == "paid" || payment == "refunded"
		received := closeDayOf(o["paidAt"])
		if received == "" {
			received = closeDayOf(o["createdAt"])
		}
		if paid && received == day && contains([]string{"cash", "bank", "cod"}, method) {
			r[method] = total
		}
		if payment == "refunded" && closeDayOf(o["refundedAt"]) == day {
			r["refund"] = total
		}
		if date == day && status == "completed" && payment == "paid" {
			r["sales"] = total
		}
		if date != "" && date <= day {
			check := obj(ops["codCheck"])
			pending := method == "cod" && payment == "paid" && (check["amount"] == nil || num(check["amount"]) != total)
			if pending {
				r["pending"] = total
			}
			switch {
			case status == "delivery_failed":
				r["issue"] = "Giao thất bại"
			case status == "cancelled" && payment == "paid":
				r["issue"] = "Hủy còn tiền đã thu"
			case pending:
				r["issue"] = "COD chưa khớp"
			case status == "completed" && payment == "unpaid":
				r["issue"] = "Hoàn tất chưa thu tiền"
			case status != "completed" && status != "cancelled":
				if ops["channel"] == "pickup" {
					r["issue"] = "Chờ khách lấy"
				} else {
					r["issue"] = "Đơn chưa xong"
				}
			}
		}
		if date != day && r["issue"] == nil && r[method] == nil && r["refund"] == nil {
			continue
		}
		r["key"] = productRevision(Object{"id": o["id"], "date": date, "shift": r["shift"], "issue": r["issue"], "status": status, "payment": payment, "failure": len(list(ops["failures"]))})
		add(r)
	}
	for _, lot := range list(obj(s["mill"])["lots"]) {
		code := str(lot["code"])
		scope := "Chính thức"
		if lot["material"] != nil {
			scope = "Nguyên liệu"
		} else if !yes(lot["live"]) {
			scope = "Thử"
		}
		if closeDayOf(lot["at"]) == day && num(lot["waste"]) > 0 {
			add(Object{"key": "waste/" + code, "kind": "waste", "code": code, "date": day, "shift": closeShift(lot["shift"]), "scope": scope, "at": lot["at"], "waste": lot["waste"], "product": lot["product"]})
		}
		// Only the last count in a shift describes its closing balance.
		seen := map[shiftKey]bool{}
		counts := list(lot["counts"])
		for i := len(counts) - 1; i >= 0; i-- {
			c := counts[i]
			date := closeDayOf(c["at"])
			shift := closeShift(c["shift"])
			k := shiftKey{date, shift}
			if date == "" || date > day || seen[k] {
				continue
			}
			seen[k] = true
			delta := num(c["amount"]) - num(c["balance"])
			key := productRevision(Object{"lot": code, "index": i, "at": c["at"]})
			if date != day && (delta == 0 || yes(latest[key]["done"])) {
				continue
			}
			r := Object{"key": key, "kind": "count", "code": code, "date": date, "shift": shift, "scope": scope, "at": c["at"], "by": c["by"], "balance": c["balance"], "actual": c["amount"], "delta": delta, "product": lot["product"], "material": lot["material"]}
			if delta != 0 {
				r["issue"] = "Lệch kiểm kho"
			}
			add(r)
		}
	}
	sort.Slice(rows, func(i, j int) bool { return str(rows[i]["key"]) < str(rows[j]["key"]) })
	return rows
}

func closeReport(s State, day string, user string) (Object, error) {
	if e := requireRole(s, user, "owner", "manager", "accountant"); e != nil {
		return nil, e
	}
	if _, e := time.Parse("2006-01-02", day); e != nil || day > millDay() {
		return nil, fail("Chọn ngày hợp lệ không sau hôm nay.")
	}
	rows := closingRows(s, day)
	history := []Object{}
	for _, v := range list(s["closeHistory:"+day]) {
		if v["day"] == day {
			history = append(history, v)
		}
	}
	events := []Object{}
	keys := map[string]bool{}
	for _, r := range rows {
		keys[str(r["key"])] = true
	}
	for _, e := range list(s["closeEvents"]) {
		if e["day"] == day || keys[str(e["key"])] {
			events = append(events, e)
		}
	}
	owners := closeOwners(s)
	rev := productRevision(Object{"day": day, "rows": rows, "owners": owners, "history": len(history), "events": len(events)})
	return Object{"revision": rev, "day": day, "rows": rows, "history": history, "events": events, "owners": owners}, nil
}

func saveClosing(s State, b Object, user string) (any, error) {
	day := str(b["day"])
	report, e := closeReport(s, day, user)
	if e != nil {
		return nil, e
	}
	if b["revision"] != report["revision"] {
		return nil, fail("Chứng từ hoặc bàn giao đã thay đổi. Tải lại đối chiếu trước khi lưu.")
	}
	owner := find(report, "owners", "id", str(b["owner"]))
	reason, evidence := strings.TrimSpace(str(b["reason"])), strings.TrimSpace(str(b["evidence"]))
	if owner == nil || reason == "" || len([]rune(reason)) > 500 || len([]rune(evidence)) > 500 {
		return nil, fail("Chọn người phụ trách và nhập lý do hợp lệ.")
	}
	record := Object{"day": day, "owner": owner["id"], "name": owner["name"], "reason": reason, "evidence": evidence, "at": nowISO(), "by": actor(s, user), "id": id()}
	action := ""
	switch b["action"] {
	case "follow":
		r := find(report, "rows", "key", str(b["key"]))
		done := yes(b["done"])
		if r["issue"] == nil || done && evidence == "" {
			return nil, fail("Việc chưa hợp lệ hoặc thiếu bằng chứng xử lý.")
		}
		record["key"] = r["key"]
		record["code"] = r["code"]
		record["issue"] = r["issue"]
		record["shift"] = r["shift"]
		record["done"] = done
		appendRow(s, "closeEvents", record)
		action = "Theo dõi " + str(r["code"])
	case "close":
		shift := str(b["shift"])
		rows := []Object{}
		for _, r := range list(report["rows"]) {
			if shift == "" || r["shift"] == shift {
				rows = append(rows, r)
			}
		}
		if len(rows) == 0 {
			return nil, fail("Không có chứng từ để chốt.")
		}
		record["shift"] = shift
		record["rows"] = rows
		for _, method := range []string{"cash", "bank", "cod"} {
			if !validAmount(b[method], 1e15) {
				return nil, fail("Nhập số thực thu từng phương thức, kể cả khi bằng 0.")
			}
			record[method] = b[method]
		}
		appendRow(s, "closeHistory:"+day, record)
		action = "Chốt và bàn giao " + shift
	default:
		return nil, fail("Thao tác đối chiếu không hợp lệ.")
	}
	audit(s, actor(s, user), action+" · "+day)
	return closeReport(s, day, user)
}

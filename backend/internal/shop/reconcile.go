package shop

// Old lots start with their last known balance. Never infer historical movements.
func moveLot(l Object, kind string, delta float64) {
	if l["moves"] == nil {
		l["baseline"] = num(l["remaining"])
	}
	appendRow(l, "moves", Object{"kind": kind, "delta": delta, "at": nowISO()})
	l["remaining"] = num(l["remaining"]) + delta
}

func reconcile(s State, path string, b Object, user string) (any, error) {
	roles := []string{"owner", "manager"}
	switch path {
	case "pack":
		roles = append(roles, "staff")
	case "cod-check":
		roles = append(roles, "accountant")
	case "lot-count":
		roles = append(roles, "warehouse")
	}
	if e := requireRole(s, user, roles...); e != nil {
		return nil, e
	}
	who := actor(s, user)
	record := Object{"by": who, "at": nowISO()}
	ok := Object{"ok": true}
	if path == "lot-count" {
		l := find(obj(s["mill"]), "lots", "code", str(b["code"]))
		if l == nil || b["revision"] != productRevision(l) || !validAmount(b["amount"], 1e8) {
			return nil, fail("Lô đã thay đổi hoặc số kiểm chưa hợp lệ. Tải lại để kiểm tra.")
		}
		record["shift"] = truncate(str(b["shift"]), 80)
		record["amount"] = b["amount"]
		record["balance"] = l["remaining"]
		record["index"] = len(list(l["moves"]))
		appendRow(l, "counts", record)
		audit(s, who, "Đối chiếu lô "+str(l["code"]))
		return ok, nil
	}
	o := find(s, "orders", "id", str(b["id"]))
	if o == nil {
		return nil, fail("Không tìm thấy đơn.")
	}
	ops := obj(o["ops"])
	if path == "pack" {
		if ops["packed"] != nil {
			return ok, nil
		}
		if !contains([]string{"confirmed", "preparing"}, str(o["status"])) || (o["payment"] == "bank" && o["paymentStatus"] != "paid") {
			return nil, fail("Đơn chưa đủ điều kiện đóng gói.")
		}
		ops["packed"] = record
		audit(s, who, "Đóng gói "+str(o["number"]))
	} else {
		if o["payment"] != "cod" || o["status"] != "completed" || o["paymentStatus"] != "paid" || !validAmount(b["amount"], 1e12) || num(b["amount"]) != num(o["total"]) {
			return nil, fail("Chưa khớp tiền COD đã thu hoặc trạng thái đơn.")
		}
		if ops["codCheck"] != nil {
			return ok, nil
		}
		record["amount"] = o["total"]
		ops["codCheck"] = record
		audit(s, who, "Khớp COD "+str(o["number"]))
	}
	o["ops"] = ops
	return ok, nil
}

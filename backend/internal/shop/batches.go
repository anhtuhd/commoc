package shop

import (
	"math"
	"sort"
	"strings"
	"time"
)

func millDay() string                { return timeNow().In(time.FixedZone("VN", 25200)).Format("2006-01-02") }
func tracked(s State, k string) bool { return yes(obj(obj(s["mill"])["active"])[k]) }
func syncLots(s State) {
	m := obj(s["mill"])
	today := millDay()
	for k := range obj(m["active"]) {
		n := 0.
		for _, l := range list(m["lots"]) {
			if l["product"] == k && yes(l["live"]) && str(l["expiry"]) >= today {
				n += num(l["remaining"])
			}
		}
		if p := find(s, "products", "id", k); p != nil {
			p["stock"] = n
		}
	}
}

// Called under Store.Update. Any error aborts the whole transaction.
func consume(m Object, field, key string, n float64, date string) ([]Object, float64, error) {
	lots := append([]Object{}, list(m["lots"])...)
	sort.SliceStable(lots, func(i, j int) bool { return str(lots[i]["expiry"]) < str(lots[j]["expiry"]) })
	var refs []Object
	cost := 0.
	for _, l := range lots {
		if l[field] != key || str(l["expiry"]) < date || (field == "product" && !yes(l["live"])) {
			continue
		}
		take := math.Min(n, num(l["remaining"]))
		if take <= 0 {
			continue
		}
		moveLot(l, "issued", -take)
		l["issued"] = num(l["issued"]) + take
		n -= take
		cost += num(l["cost"]) * take / num(l["qty"])
		refs = append(refs, Object{"code": l["code"], "qty": take})
		if n == 0 {
			return refs, cost, nil
		}
	}
	return nil, 0, fail("Không đủ lô còn hạn cho " + key + ". Kiểm tra lại ngày giao và tồn kho.")
}

func millAction(s State, b Object, user string) (any, error) {
	kind, k, r := str(b["kind"]), str(b["code"]), role(s, user)
	manager := r == "owner" || r == "manager"
	if !manager && !(r == "warehouse" && contains([]string{"material", "receive"}, kind)) && !(r == "production" && (kind == "batch" || kind == "plan")) {
		return nil, fail("Không có quyền ghi phiếu này.")
	}
	if !match("^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$", k) {
		return nil, fail("Mã phiếu gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.")
	}
	m := obj(s["mill"])
	hash := productRevision(b)
	ok := Object{"ok": true}
	if prev := find(m, "log", "code", k); prev != nil {
		if prev["hash"] == hash {
			return ok, nil
		}
		return nil, fail("Mã đã dùng. Kiểm tra phiếu trước khi tạo mã mới.")
	}
	today := millDay()
	qty := num(b["qty"])
	product := str(b["product"])
	material := str(b["material"])
	row := Object{"code": k, "kind": kind, "by": actor(s, user), "at": nowISO(), "reason": truncate(strings.TrimSpace(str(b["reason"])), 500)}
	invalid := fail("Kiểm tra số lượng, nguyên liệu, đơn vị, hạn dùng và định mức.")
	expiry := str(b["expiry"])
	if contains([]string{"receive", "batch", "opening"}, kind) {
		if _, e := time.Parse("2006-01-02", expiry); e != nil || expiry < today {
			return nil, invalid
		}
		row["expiry"] = expiry
	}
	switch kind {
	case "material":
		if !contains([]string{"g", "ml", "chiếc"}, str(b["unit"])) || strings.TrimSpace(str(b["name"])) == "" {
			return nil, invalid
		}
		row["unit"] = b["unit"]
		row["name"] = truncate(str(b["name"]), 100)
		appendRow(m, "materials", row)
	case "plan":
		if find(m, "recipes", "code", str(b["recipe"])) == nil || !validAmount(b["qty"], 1000) || num(b["qty"]) < 1 {
			return nil, invalid
		}
		row["recipe"] = b["recipe"]
		row["qty"] = qty
	case "recipe", "batch":
		recipe := find(m, "recipes", "code", str(b["recipe"]))
		inputs := obj(b["inputs"])
		if len(inputs) == 0 {
			return nil, invalid
		}
		for id, n := range inputs {
			if find(m, "materials", "code", id) == nil || !validAmount(n, 100000000) || num(n) <= 0 {
				return nil, invalid
			}
		}
		row["inputs"] = inputs
		if kind == "recipe" {
			if find(s, "products", "id", product) == nil || !validAmount(b["yield"], 100000) || num(b["yield"]) < 1 {
				return nil, invalid
			}
			row["product"] = product
			row["yield"] = b["yield"]
			row["variant"] = truncate(str(b["variant"]), 100)
			prepend(m, "recipes", row, 0)
			break
		}
		if recipe == nil || !validAmount(b["qty"], 100000) || !validAmount(b["waste"], 100000) || qty+num(b["waste"]) <= 0 || (num(b["waste"]) > 0 && row["reason"] == "") {
			return nil, invalid
		}
		for id := range obj(recipe["inputs"]) {
			if inputs[id] == nil {
				return nil, invalid
			}
		}
		cost := 0.
		refs := []Object{}
		for id, n := range inputs {
			used, c, e := consume(m, "material", id, num(n), today)
			if e != nil {
				return nil, e
			}
			refs = append(refs, used...)
			cost += c
		}
		product = str(recipe["product"])
		row["recipe"] = recipe["code"]
		row["used"] = refs
		row["waste"] = b["waste"]
		row["cost"] = math.Round(cost)
		row["live"] = tracked(s, product)
		row["product"] = product
		row["qty"] = qty
		row["remaining"] = qty
		appendRow(m, "lots", row)
	case "opening", "receive":
		if qty <= 0 || !validAmount(b["cost"], 1e12) {
			return nil, invalid
		}
		if kind == "receive" {
			mat := find(m, "materials", "code", material)
			if mat == nil {
				return nil, invalid
			}
			if b["unit"] != mat["unit"] {
				if !(b["unit"] == "kg" && mat["unit"] == "g" || b["unit"] == "l" && mat["unit"] == "ml") {
					return nil, invalid
				}
				qty = math.Round(qty*1e6) / 1000
			}
			row["material"] = material
		} else {
			if r != "owner" || tracked(s, product) || find(s, "products", "id", product) == nil {
				return nil, invalid
			}
			row["product"] = product
			row["live"] = true
		}
		if qty <= 0 || !validAmount(qty, 100000000) {
			return nil, invalid
		}
		row["qty"] = qty
		row["remaining"] = qty
		row["cost"] = b["cost"]
		appendRow(m, "lots", row)
	case "activate":
		p := find(s, "products", "id", product)
		if r != "owner" || p == nil || tracked(s, product) || b["revision"] != productRevision(p) || row["reason"] == "" {
			return nil, invalid
		}
		for _, o := range list(s["orders"]) {
			if !contains([]string{"completed", "cancelled"}, str(o["status"])) {
				for _, i := range list(o["items"]) {
					if i["id"] == product {
						return nil, fail("Xử lý hết đơn đang giữ hàng trước khi chuyển sang lô.")
					}
				}
			}
		}
		total := 0.
		for _, l := range list(m["lots"]) {
			if l["product"] == product && yes(l["live"]) && str(l["expiry"]) >= today {
				total += num(l["remaining"])
			}
		}
		if total != num(p["stock"]) || qty != total || !validAmount(b["qty"], 1000000) {
			return nil, fail("Tồn kiểm kê, lô đầu kỳ và tồn bán phải khớp.")
		}
		active := obj(m["active"])
		active[product] = true
		m["active"] = active
		row["product"] = product
		row["qty"] = qty
	case "adjust":
		l := find(m, "lots", "code", str(b["lot"]))
		if l == nil || row["reason"] == "" || !validAmount(b["qty"], num(l["qty"])-num(l["issued"])) || b["revision"] != productRevision(l) {
			return nil, fail("Lô đã đổi hoặc số lượng và lý do chưa hợp lệ.")
		}
		row["lot"] = l["code"]
		row["old"] = l["remaining"]
		row["qty"] = qty
		moveLot(l, "adjust", qty-num(l["remaining"]))
		l["adjustment"] = k
	default:
		return nil, invalid
	}
	if row["remaining"] != nil {
		row["moves"] = []Object{{"kind": "received", "delta": qty, "at": nowISO()}}
	}
	row["hash"] = hash
	prepend(m, "log", clean(row, "moves", "inputs", "used", "cost", "remaining"), 0)
	s["mill"] = m
	syncLots(s)
	audit(s, actor(s, user), kind+" "+k)
	return ok, nil
}
func millView(s State, r string) Object {
	m := obj(s["mill"])
	out := Object{"active": obj(m["active"]), "materials": list(m["materials"]), "recipes": list(m["recipes"]), "lots": []Object{}, "log": []Object{}, "today": millDay()}
	for _, l := range list(m["lots"]) {
		v := clean(l, "hash")
		v["revision"] = productRevision(l)
		if r == "production" || r == "warehouse" {
			delete(v, "cost")
		}
		out["lots"] = append(list(out["lots"]), v)
	}
	for _, x := range list(m["log"]) {
		out["log"] = append(list(out["log"]), clean(x, "hash"))
	}
	return out
}

package shop

import (
	"encoding/hex"
	"math"
	"sort"
	"strings"

	"golang.org/x/crypto/scrypt"
)

var teamRoles = []string{"manager", "staff", "warehouse", "production", "accountant", "marketing"}

func validAmount(raw any, limit float64) bool {
	switch raw.(type) {
	case float64, int, int64:
	default:
		return false
	}
	v := num(raw)
	return v >= 0 && v <= limit && math.Trunc(v) == v
}

func actor(s State, user string) string {
	if u := find(s, "team", "id", user); u != nil {
		return str(u["login"])
	}
	return user
}

func (a *App) updateMember(s State, b Object) error {
	login := strings.ToLower(strings.TrimSpace(str(b["login"])))
	name := strings.TrimSpace(str(b["name"]))
	pw := str(b["password"])
	active, ok := b["active"].(bool)
	if !ok || !contains(teamRoles, str(b["role"])) || !match("^[a-z0-9][a-z0-9._-]{2,49}$", login) || strings.EqualFold(login, a.AdminUser) || name == "" || len([]rune(name)) > 80 {
		return fail("Kiểm tra tên đăng nhập, họ tên và vai trò.")
	}
	m := find(s, "team", "login", login)
	if (m == nil && str(b["id"]) != "") || (m != nil && str(b["id"]) != m["id"]) {
		return fail("Tài khoản trùng hoặc đã thay đổi. Hãy tải lại.")
	}
	if m == nil || pw != "" {
		if len([]rune(strings.TrimSpace(pw))) < 12 || len(pw) > 256 {
			return fail("Mật khẩu cần từ 12 ký tự và tối đa 256 byte.")
		}
		salt := id()
		hash, e := scrypt.Key([]byte(pw), []byte(salt), 16384, 8, 1, 64)
		if e != nil {
			return e
		}
		if m == nil {
			m = Object{"login": login}
			appendRow(s, "team", m)
		}
		m["credential"] = salt + ":" + hex.EncodeToString(hash)
	}
	// Rotating the signed identity revokes outstanding cookies, including after reactivation.
	m["id"] = "member:" + id()
	m["name"] = name
	m["role"] = b["role"]
	m["active"] = active
	return nil
}

func kitchenFields(row Object, fields ...string) Object {
	result := Object{}
	for _, k := range fields {
		if value, exists := row[k]; exists {
			result[k] = value
		}
	}
	return result
}
func adminView(s State, r string) Object {
	v := Object{"brand": clean(obj(s["brand"]), "draft"), "shipping": s["shipping"]}
	for _, k := range []string{"products", "collections", "campaigns", "articles", "coupons", "orders", "inquiries", "reviews", "audit", "admins", "events", "team"} {
		v[k] = []Object{}
	}
	if r == "production" {
		v["brand"] = kitchenFields(obj(s["brand"]), "name", "logo")
		slots := []Object{}
		for _, slot := range list(obj(s["shipping"])["slots"]) {
			slots = append(slots, kitchenFields(slot, "label", "start"))
		}
		v["shipping"] = Object{"slots": slots}
		if len(obj(s["mill"])) > 0 {
			for _, p := range list(s["products"]) {
				appendRow(v, "products", kitchenFields(p, "id", "name", "unit"))
			}
		}
	}
	if contains([]string{"owner", "manager", "production", "warehouse", "accountant"}, r) {
		v["mill"] = millView(s, r)
	}
	owner := r == "owner"
	management := owner || r == "manager"
	sales := management || r == "staff"
	finance := management || r == "accountant"
	if management {
		v["scheduleRevision"] = scheduleRevision(s)
	}
	if r == "warehouse" {
		v["brand"] = kitchenFields(obj(s["brand"]), "name", "logo")
		v["shipping"] = Object{"slots": []Object{}}
		for _, p := range adminProducts(s) {
			appendRow(v, "products", kitchenFields(p, "id", "sku", "name", "unit", "stock", "productRevision"))
		}
	}
	if sales || finance || contains([]string{"editor", "marketing"}, r) {
		v["products"] = adminProducts(s)
	}
	if management || r == "editor" || r == "marketing" {
		for _, k := range []string{"collections", "campaigns", "articles", "coupons"} {
			v[k] = list(s[k])
		}
	}
	if sales {
		v["inquiries"] = list(s["inquiries"])
		v["crm"] = obj(s["crm"])
		v["care"] = []Object{}
		for _, t := range list(s["care"]) {
			if t["result"] != "withdrawn" && yes(obj(obj(s["crm"])[str(t["phone"])])["consent"]) {
				appendRow(v, "care", t)
			}
		}
	}
	if finance {
		v["costs"] = obj(s["costs"])
		v["events"] = list(s["events"])
	}
	if management {
		v["reviews"] = list(s["reviews"])
	}
	if owner {
		for _, k := range []string{"admins", "audit", "brand", "salesMode"} {
			v[k] = s[k]
		}
		for _, m := range list(s["team"]) {
			v["team"] = append(list(v["team"]), clean(m, "credential"))
		}
	}
	orders := []Object{}
	for _, o := range list(s["orders"]) {
		if r == "production" {
			if !contains([]string{"confirmed", "preparing"}, str(o["status"])) || (o["payment"] == "bank" && o["paymentStatus"] != "paid") {
				continue
			}
			row := kitchenFields(o, "id", "number", "status", "createdAt")
			row["ready"] = yes(obj(o["ops"])["ready"])
			if refs := list(obj(o["ops"])["lots"]); len(refs) > 0 {
				row["ops"] = Object{"lots": refs}
			}
			if g := obj(obj(o["ops"])["gift"]); len(g) > 0 {
				row["packing"] = kitchenFields(g, "boxes", "pack")
			}
			if d := obj(o["delivery"]); len(d) > 0 {
				row["delivery"] = kitchenFields(d, "date", "slot")
			}
			for _, i := range list(o["items"]) {
				item := kitchenFields(i, "id", "name", "unit", "quantity", "note")
				for _, op := range list(i["options"]) {
					item["options"] = append(list(item["options"]), kitchenFields(op, "groupId", "groupName", "id", "name"))
				}
				row["items"] = append(list(row["items"]), item)
			}
			orders = append(orders, row)
		} else if sales || finance {
			row := clean(o, "key", "fingerprint")
			if !finance {
				row["ops"] = clean(obj(o["ops"]), "cost", "actualFee")
				delete(row, "refundReference")
				delete(row, "refundReason")
			}
			if !sales {
				row["ops"] = clean(obj(row["ops"]), "gift")
				row["customer"] = clean(obj(o["customer"]), "address", "note")
				delete(row, "note")
			}
			orders = append(orders, row)
		}
	}
	sort.Slice(orders, func(i, j int) bool { return str(orders[i]["createdAt"]) > str(orders[j]["createdAt"]) })
	v["orders"] = orders
	return v
}

func operationalChange(s State, path string, b Object) (string, error) {
	k := str(b["id"])
	switch path {
	case "sales-mode":
		mode := str(b["mode"])
		if !contains([]string{"trial", "paused", "open"}, mode) {
			return "", fail("Chế độ nhận đơn không hợp lệ.")
		}
		s["salesMode"] = mode
		return mode, nil
	case "crm":
		phone := str(b["phone"])
		consent, ok := b["consent"].(bool)
		note := strings.TrimSpace(str(b["note"]))
		if ok && match("^0[0-9]{9}$", phone) && len([]rune(note)) <= 2000 {
			for _, o := range list(s["orders"]) {
				if obj(o["customer"])["phone"] == phone {
					crm := obj(s["crm"])
					if consent && str(obj(crm[phone])["revision"]) != str(b["revision"]) {
						return "", fail("Hồ sơ đã đổi. Tải lại và kiểm tra đồng ý của khách.")
					}
					if !consent {
						withdrawCare(s, phone)
					}
					crm[phone] = Object{"revision": id(), "note": note, "consent": consent, "updatedAt": nowISO()}
					s["crm"] = crm
					return "•••" + phone[6:], nil
				}
			}
		}
		return "", fail("Kiểm tra khách hàng và ghi chú.")
	case "cost", "stock":
		p := find(s, "products", "id", k)
		if p == nil || str(b["productRevision"]) != productRevision(p) {
			return "", fail("Sản phẩm đã thay đổi. Hãy tải lại.")
		}
		if path == "cost" {
			if !validAmount(b["amount"], 100000000) {
				return "", fail("Giá vốn không hợp lệ.")
			}
			costs := obj(s["costs"])
			costs[k] = b["amount"]
			s["costs"] = costs
		} else {
			if !validAmount(b["amount"], 1000000) {
				return "", fail("Số tồn không hợp lệ.")
			}
			if tracked(s, k) {
				return "", fail("Điều chỉnh theo lô.")
			}
			p["stock"] = b["amount"]
		}
		return str(p["sku"]) + " = " + string(encoded(b["amount"])), nil
	case "prepare":
		o := find(s, "orders", "id", k)
		if o == nil || o["status"] != b["status"] || !contains([]string{"confirmed", "preparing"}, str(o["status"])) {
			return "", fail("Trạng thái đã thay đổi.")
		}
		if o["status"] == "confirmed" {
			if e := changeOrder(s, Object{"id": k, "status": "preparing", "paymentStatus": o["paymentStatus"], "note": o["note"]}); e != nil {
				return "", e
			}
		} else {
			ops := obj(o["ops"])
			ops["ready"] = true
			o["ops"] = ops
		}
		return str(o["number"]), nil
	}
	return "", fail("Thao tác không hợp lệ.")
}

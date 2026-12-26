package shop

import (
	"strings"
	"time"
)

// Gift versions live on the inquiry so the same transaction locks both the
// decision and the sale. Only the latest version can be accepted.
func giftCheck(s State, g Object) error {
	if yes(g["preliminary"]) {
		return fail("Bản sơ bộ chưa có ca giao. Hãy lập phiên bản mới trước khi duyệt.")
	}
	return checkGiftPricing(s, g, true)
}
func checkGiftPricing(s State, g Object, requireSlot bool) error {
	b := obj(g["cart"])
	day := str(g["expires"])
	if _, err := time.Parse("2006-01-02", day); err != nil || day < millDay() {
		return fail("Báo giá đã hết hạn hoặc thiếu hạn dùng.")
	}
	if requireSlot {
		d := obj(b["delivery"])
		available := false
		for _, v := range deliveryOptions(s, timeNow()) {
			if v["date"] == d["date"] && v["slot"] == d["slot"] {
				if v["boxesLeft"] != nil && num(v["boxesLeft"]) < num(g["boxes"]) {
					return fail("Ca không đủ sức đóng gói. Chọn ca khác và lập lại báo giá.")
				}
				available = true
				break
			}
		}
		if !available {
			return fail("Ca giao đã đầy, hết giờ hoặc chưa bật lịch giao.")
		}
	}
	q, e := quoteCart(s, b, true)
	if e != nil {
		return e
	}
	if b["quoteRevision"] != q["quoteRevision"] {
		return errQuoteChanged
	}
	for _, i := range list(q["items"]) {
		k := str(i["id"])
		if num(obj(g["stock"])[k]) != num(find(s, "products", "id", k)["stock"]) {
			return fail("Tồn kho đã thay đổi. Lập phiên bản mới.")
		}
	}
	return nil
}
func giftAction(s State, b Object, user string) (any, error) {
	if e := requireRole(s, user, "owner", "manager", "staff"); e != nil {
		return nil, e
	}
	i := find(s, "inquiries", "id", str(b["inquiry"]))
	if i == nil || i["type"] == "after_sales" {
		return nil, fail("Không tìm thấy yêu cầu tư vấn.")
	}
	versions := list(i["gifts"])
	var prev Object
	if len(versions) > 0 {
		prev = versions[0]
	}
	if str(prev["id"]) != str(b["previous"]) || prev["number"] != nil {
		return nil, fail("Báo giá đã thay đổi hoặc đã tạo đơn.")
	}
	who := actor(s, user)
	if b["action"] == "approve" {
		if e := requireRole(s, user, "owner", "manager"); e != nil {
			return nil, e
		}
		if prev == nil || prev["approvedBy"] != nil {
			return nil, fail("Không còn bản nháp.")
		}
		if e := giftCheck(s, prev); e != nil {
			return nil, e
		}
		prev["approvedBy"] = who
		prev["approvedAt"] = nowISO()
		audit(s, who, "Duyệt quà "+str(prev["id"]))
		return Object{"ok": true}, nil
	}
	c := kitchenFields(obj(b["customer"]), "name", "phone", "address", "note")
	if !match("^0[0-9]{9}$", str(c["phone"])) || len([]rune(strings.TrimSpace(str(c["name"])))) < 2 || len([]rune(str(c["name"]))) > 100 || len([]rune(str(c["address"]))) > 300 || len([]rune(str(c["note"]))) > 1000 {
		return nil, fail("Kiểm tra tên, điện thoại, địa chỉ và ghi chú người nhận.")
	}
	b["pack"] = strings.TrimSpace(str(b["pack"]))
	if b["channel"] == "counter" || !contains([]string{"cod", "bank"}, str(b["payment"])) || len([]rune(str(c["address"]))) < 8 || len([]rune(str(b["card"]))) > 300 || len([]rune(str(b["pack"]))) > 150 || str(b["pack"]) == "" || !validAmount(b["boxes"], 10000) || num(b["boxes"]) < 1 {
		return nil, fail("Kiểm tra quy cách, số hộp và địa chỉ giao.")
	}
	preliminary := yes(b["preliminary"])
	if preliminary {
		delete(b, "delivery")
	}
	cart := Object{"customer": c, "channel": b["channel"], "items": b["items"], "payment": b["payment"], "coupon": b["coupon"], "manualDiscount": b["manualDiscount"], "fee": b["fee"], "delivery": b["delivery"], "quoteRevision": b["quoteRevision"]}
	q, e := quoteCart(s, cart, true)
	if e != nil {
		return nil, e
	}
	stock := Object{}
	for _, item := range list(q["items"]) {
		k := str(item["id"])
		stock[k] = find(s, "products", "id", k)["stock"]
	}
	g := Object{"id": id(), "version": len(versions) + 1, "by": who, "at": nowISO(), "cart": cart, "price": q, "stock": stock, "card": str(b["card"]), "pack": b["pack"], "boxes": b["boxes"], "expires": b["expires"]}
	g["preliminary"] = preliminary
	if e = checkGiftPricing(s, g, !preliminary); e != nil {
		return nil, e
	}
	prepend(i, "gifts", g, 0)
	audit(s, who, "Lập báo giá quà "+str(g["id"]))
	return Object{"id": g["id"]}, nil
}
func approvedGift(s State, b Object) (Object, error) {
	i := find(s, "inquiries", "id", str(b["inquiry"]))
	versions := list(i["gifts"])
	if len(versions) == 0 || versions[0]["id"] != b["gift"] || versions[0]["approvedBy"] == nil {
		return nil, fail("Cần báo giá mới nhất đã duyệt.")
	}
	g := versions[0]
	if yes(g["preliminary"]) {
		return nil, fail("Không thể chuyển bản sơ bộ thành đơn.")
	}
	if g["number"] == nil {
		if e := giftCheck(s, g); e != nil {
			return nil, e
		}
	}
	return g, nil
}

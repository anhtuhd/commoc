package shop

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"sort"
	"strings"
	"time"
)

var timeNow = time.Now
var errQuoteChanged = fail("Giá hoặc lựa chọn đã thay đổi. Vui lòng cập nhật và xác nhận lại đơn hàng.")

func quote(s State, b Object) (Object, error) {
	cfg := obj(s["shipping"])
	if !yes(cfg["enabled"]) || str(b["region"]) != "hanoi" {
		return nil, fail("Khu vực này cần liên hệ để báo phí giao hàng.")
	}
	input := list(b["items"])
	if len(input) == 0 || len(input) > 30 {
		return nil, fail("Giỏ hàng chưa hợp lệ.")
	}
	counts := map[string]int{}
	items := []Object{}
	subtotal := float64(0)
	for _, i := range input {
		n := num(i["quantity"])
		key := str(i["id"])
		if key == "" || n != math.Trunc(n) || n < 1 || n > 99 {
			return nil, fail("Số lượng chưa hợp lệ.")
		}
		counts[key] += int(n)
		p := find(s, "products", "id", key)
		if p == nil || !yes(p["active"]) || str(p["mode"]) == "quote" {
			return nil, fail("Sản phẩm cần báo giá hoặc không còn mở bán.")
		}
		if counts[key] > 99 || float64(counts[key]) > num(p["stock"]) {
			return nil, fail(str(p["name"]) + ": không đủ số lượng trong kho.")
		}
		selected, note, price, err := priceOptions(p, i)
		if err != nil {
			return nil, err
		}
		item := Object{"id": key, "name": p["name"], "unit": p["unit"], "price": price, "quantity": n}
		if len(selected) > 0 {
			item["options"] = selected
		}
		if note != "" {
			item["note"] = note
		}
		items = append(items, item)
		subtotal += n * price
	}
	shipping := num(cfg["fee"])
	if subtotal >= num(cfg["freeFrom"]) {
		shipping = 0
	}
	discount := float64(0)
	code := strings.ToUpper(strings.TrimSpace(str(b["coupon"])))
	if code != "" {
		c := find(s, "coupons", "code", code)
		end, _ := time.Parse(time.RFC3339, str(c["endsAt"])+"T23:59:59+07:00")
		if c == nil || !yes(c["active"]) || end.Before(timeNow()) || num(c["used"]) >= num(c["limit"]) || subtotal < num(c["minimum"]) {
			return nil, fail("Mã ưu đãi không hợp lệ, đã hết hạn hoặc chưa đạt giá trị tối thiểu.")
		}
		discount = math.Min(math.Floor(subtotal*num(c["percent"])/100), math.Min(num(c["maxDiscount"]), subtotal))
	}
	result := Object{"items": items, "subtotal": subtotal, "shipping": shipping, "discount": discount, "total": subtotal + shipping - discount, "coupon": code}
	sum := sha256.Sum256(encoded(result))
	result["quoteRevision"] = hex.EncodeToString(sum[:])
	return result, nil
}

// priceOptions treats the catalog as authoritative; callers never supply prices.
func priceOptions(p, input Object) ([]Object, string, float64, error) {
	bad := func() ([]Object, string, float64, error) {
		return nil, "", 0, fail("Lựa chọn sản phẩm không hợp lệ hoặc đã thay đổi. Vui lòng chọn lại.")
	}
	selected := map[string]bool{}
	if raw, ok := input["optionIds"]; ok && raw != nil {
		ids, ok := raw.([]any)
		if !ok {
			return bad()
		}
		if len(ids) > 100 {
			return bad()
		}
		for _, value := range ids {
			id, ok := value.(string)
			if !ok || id == "" || selected[id] {
				return bad()
			}
			selected[id] = true
		}
	}
	note, ok := input["note"].(string)
	if input["note"] != nil && !ok {
		return bad()
	}
	note = strings.TrimSpace(note)
	if os.Getenv("PRODUCT_OPTIONS_ENABLED") != "1" {
		if yes(p["noteEnabled"]) || len(selected) > 0 || note != "" {
			return bad()
		}
		for _, group := range list(p["optionGroups"]) {
			if yes(group["active"]) {
				return bad()
			}
		}
	}
	if len([]rune(note)) > 500 || (note != "" && !yes(p["noteEnabled"])) {
		return bad()
	}
	price := num(p["price"])
	snapshot := []Object{}
	for _, group := range list(p["optionGroups"]) {
		count := 0
		for _, choice := range list(group["choices"]) {
			key := str(choice["id"])
			if !selected[key] {
				continue
			}
			if !yes(group["active"]) || !yes(choice["active"]) {
				return bad()
			}
			delete(selected, key)
			count++
			delta := num(choice["priceDelta"])
			price += delta
			snapshot = append(snapshot, Object{"groupId": group["id"], "groupName": group["name"], "id": key, "name": choice["name"], "priceDelta": delta})
		}
		if yes(group["active"]) && (count < int(num(group["min"])) || count > int(num(group["max"]))) {
			return bad()
		}
	}
	if len(selected) != 0 || price < 0 || price > 100000000 {
		return bad()
	}
	sort.Slice(snapshot, func(i, j int) bool { return str(snapshot[i]["id"]) < str(snapshot[j]["id"]) })
	return snapshot, note, price, nil
}
func deliveryOptions(s State, now time.Time) []Object {
	result := []Object{}
	c := obj(s["shipping"])
	if !yes(c["scheduleEnabled"]) {
		return result
	}
	zone := time.FixedZone("VN", 7*3600)
	today := now.In(zone).Format("2006-01-02")
	midnight, _ := time.ParseInLocation("2006-01-02", today, zone)
	days := int(num(c["maxDays"]))
	if days == 0 {
		days = 7
	}
	lead := num(c["leadHours"])
	if lead == 0 {
		lead = 4
	}
	for d := 0; d < days; d++ {
		date := midnight.AddDate(0, 0, d).Format("2006-01-02")
		for _, slot := range list(c["slots"]) {
			at, _ := time.Parse(time.RFC3339, date+"T"+str(slot["start"])+":00+07:00")
			if at.Before(now.Add(time.Duration(lead) * time.Hour)) {
				continue
			}
			used := 0
			for _, o := range list(s["orders"]) {
				v := obj(o["delivery"])
				if str(o["status"]) != "cancelled" && v["date"] == date && v["slot"] == slot["label"] {
					used++
				}
			}
			if float64(used) < num(slot["capacity"]) {
				result = append(result, Object{"date": date, "slot": slot["label"], "remaining": num(slot["capacity"]) - float64(used)})
			}
		}
	}
	return result
}
func placeOrder(s State, b Object) (Object, error) {
	c := obj(b["customer"])
	if len([]rune(strings.TrimSpace(str(c["name"])))) < 2 || len([]rune(str(c["name"]))) > 100 || !match(`^0[0-9]{9}$`, str(c["phone"])) || len([]rune(strings.TrimSpace(str(c["address"])))) < 8 || len([]rune(str(c["address"]))) > 300 || len([]rune(str(c["note"]))) > 1000 {
		return nil, fail("Vui lòng kiểm tra họ tên, số điện thoại và địa chỉ nhận hàng.")
	}
	payment := str(b["payment"])
	key := str(b["key"])
	if !contains([]string{"cod", "bank"}, payment) || len(key) < 16 || len(key) > 100 {
		return nil, fail("Phương thức thanh toán hoặc mã yêu cầu không hợp lệ.")
	}
	hash := sha256.Sum256(encoded(Object{"items": b["items"], "customer": c, "payment": payment, "coupon": str(b["coupon"]), "delivery": b["delivery"]}))
	fingerprint := hex.EncodeToString(hash[:])
	if old := find(s, "orders", "key", key); old != nil {
		oldFingerprint := str(old["fingerprint"])
		if strings.HasPrefix(oldFingerprint, "{") {
			var original Object
			if json.Unmarshal([]byte(oldFingerprint), &original) == nil {
				if _, ok := original["delivery"]; !ok {
					original["delivery"] = nil
				}
				oldSum := sha256.Sum256(encoded(original))
				oldFingerprint = hex.EncodeToString(oldSum[:])
			}
		}
		if oldFingerprint != fingerprint {
			return nil, fail("Yêu cầu đã thay đổi. Vui lòng tải lại trang thanh toán.")
		}
		return old, nil
	}
	brand := obj(s["brand"])
	if payment == "bank" && (str(brand["bankAccount"]) == "" || str(brand["bankName"]) == "" || str(brand["bankHolder"]) == "") {
		return nil, fail("Cửa hàng chưa bật chuyển khoản. Vui lòng chọn COD.")
	}
	var delivery any
	if yes(obj(s["shipping"])["scheduleEnabled"]) {
		for _, v := range deliveryOptions(s, timeNow()) {
			if v["date"] == obj(b["delivery"])["date"] && v["slot"] == obj(b["delivery"])["slot"] {
				delivery = Object{"date": v["date"], "slot": v["slot"]}
				break
			}
		}
		if delivery == nil {
			return nil, fail("Khung giao hàng đã đầy hoặc hết giờ đặt. Vui lòng chọn lại.")
		}
	}
	qb := clean(b)
	qb["region"] = c["region"]
	q, e := quote(s, qb)
	if e != nil {
		return nil, e
	}
	// All carts must confirm the exact server quote. Replays returned above need no new reservation.
	if str(b["quoteRevision"]) != str(q["quoteRevision"]) {
		return nil, errQuoteChanged
	}
	delete(q, "quoteRevision")
	for _, i := range list(q["items"]) {
		p := find(s, "products", "id", str(i["id"]))
		p["stock"] = num(p["stock"]) - num(i["quantity"])
	}
	if code := str(q["coupon"]); code != "" {
		c := find(s, "coupons", "code", code)
		c["used"] = num(c["used"]) + 1
	}
	oid := id()
	q["id"] = oid
	q["number"] = "MV-" + strings.ToUpper(oid[:8])
	q["key"] = key
	q["fingerprint"] = fingerprint
	q["createdAt"] = nowISO()
	q["customer"] = Object{"name": strings.TrimSpace(str(c["name"])), "phone": c["phone"], "address": strings.TrimSpace(str(c["address"])), "region": c["region"], "note": str(c["note"])}
	q["payment"] = payment
	q["status"] = "new"
	q["paymentStatus"] = "unpaid"
	q["note"] = ""
	q["utm"] = truncate(str(b["utm"]), 200)
	q["brand"] = Object{}
	for _, k := range []string{"name", "phone", "bankName", "bankAccount", "bankHolder", "bankBin"} {
		if v, ok := brand[k]; ok {
			obj(q["brand"])[k] = v
		}
	}
	if delivery != nil {
		q["delivery"] = delivery
	}
	if payment == "bank" {
		code := "MV" + strings.ToUpper(strings.ReplaceAll(id(), "-", "")[:12])
		for find(s, "orders", "paymentCode", code) != nil {
			code = "MV" + strings.ToUpper(strings.ReplaceAll(id(), "-", "")[:12])
		}
		q["paymentCode"] = code
		minutes := num(obj(s["shipping"])["paymentMinutes"])
		if minutes == 0 {
			minutes = 60
		}
		q["paymentExpiresAt"] = timeNow().Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339Nano)
	}
	prepend(s, "orders", q, 0)
	return q, nil
}

var transitions = map[string][]string{"new": {"confirmed", "cancelled"}, "confirmed": {"preparing", "cancelled"}, "preparing": {"shipping", "cancelled"}, "shipping": {"completed"}, "completed": {}, "cancelled": {}}

func changeOrder(s State, b Object) error {
	o := find(s, "orders", "id", str(b["id"]))
	if o == nil {
		return fail("Không tìm thấy đơn.")
	}
	status, payment := str(b["status"]), str(b["paymentStatus"])
	if status != str(o["status"]) && !contains(transitions[str(o["status"])], status) {
		return fail("Không thể chuyển trạng thái này.")
	}
	if !contains([]string{"unpaid", "paid", "refunded"}, payment) {
		return fail("Trạng thái thanh toán không hợp lệ.")
	}
	if str(o["sepayTransactionId"]) != "" && payment == "unpaid" && str(o["paymentStatus"]) != "unpaid" {
		return fail("Thanh toán SePay không thể đặt lại chưa thanh toán.")
	}
	previousStatus, previousPayment := str(o["status"]), str(o["paymentStatus"])
	if previousPayment == "refunded" && payment != "refunded" {
		return fail("Không thể đổi trạng thái thanh toán sau khi hoàn tiền.")
	}
	if payment == "refunded" && status != previousStatus && status != "cancelled" {
		return fail("Không thể tiếp tục xử lý giao hàng khi đã hoàn tiền.")
	}
	refund := payment == "refunded" && previousPayment != "refunded"
	reason, reference := strings.TrimSpace(str(b["refundReason"])), strings.TrimSpace(str(b["refundReference"]))
	if refund {
		if previousPayment != "paid" {
			return fail("Chỉ hoàn tiền đơn đã thanh toán.")
		}
		if status != "cancelled" && status != "completed" {
			return fail("Chỉ ghi nhận hoàn tiền khi hủy đơn, sau khi hủy hoặc sau khi hoàn tất.")
		}
		if reason == "" || reference == "" || len([]rune(reason)) > 500 || len([]rune(reference)) > 100 {
			return fail("Cần lý do hoàn tiền và mã tham chiếu của chứng từ hoàn.")
		}
	}
	if str(o["payment"]) == "bank" && payment == "unpaid" && contains([]string{"preparing", "shipping", "completed"}, status) {
		return fail("Đối soát thanh toán trước khi chuẩn bị đơn chuyển khoản.")
	}
	if previousStatus == "cancelled" && payment != previousPayment && !refund {
		return fail("Đơn đã hủy: cần đối soát riêng.")
	}
	if status == "cancelled" && str(o["status"]) != "cancelled" {
		for _, i := range list(o["items"]) {
			p := find(s, "products", "id", str(i["id"]))
			if p != nil {
				p["stock"] = num(p["stock"]) + num(i["quantity"])
			}
		}
		if c := find(s, "coupons", "code", str(o["coupon"])); c != nil {
			c["used"] = math.Max(0, num(c["used"])-1)
		}
	}
	if refund {
		o["refundedAt"] = nowISO()
		o["refundReason"] = reason
		o["refundReference"] = reference
	}
	o["status"] = status
	o["paymentStatus"] = payment
	o["note"] = truncate(str(b["note"]), 1000)
	return nil
}
func expireOrders(s State, now time.Time) {
	for _, o := range list(s["orders"]) {
		if str(o["payment"]) == "bank" && str(o["paymentStatus"]) == "unpaid" && contains([]string{"new", "confirmed"}, str(o["status"])) && !parseTime(o["paymentExpiresAt"]).IsZero() && !parseTime(o["paymentExpiresAt"]).After(now) {
			_ = changeOrder(s, Object{"id": o["id"], "status": "cancelled", "paymentStatus": "unpaid", "note": "Tự hủy do quá hạn thanh toán. Nếu đã chuyển tiền, liên hệ cửa hàng để đối soát."})
		}
	}
}
func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
func orderMessage(o Object, site string) string {
	c := obj(o["customer"])
	lines := []string{fmt.Sprintf("Đơn mới %s · %s", str(o["number"]), str(obj(o["brand"])["name"])), str(c["name"]) + " · " + str(c["phone"]), str(c["address"]), fmt.Sprintf("Tổng: %.0f VND · %s", num(o["total"]), str(o["payment"]))}
	for _, item := range list(o["items"]) {
		lines = append(lines, fmt.Sprintf("%.0f × %s", num(item["quantity"]), str(item["name"])))
		for _, option := range list(item["options"]) {
			lines = append(lines, "  "+str(option["groupName"])+": "+str(option["name"]))
		}
		if note := str(item["note"]); note != "" {
			lines = append(lines, "  Ghi chú món: "+truncate(note, 200))
		}
	}
	if d := obj(o["delivery"]); len(d) > 0 {
		lines = append(lines, "Giao: "+str(d["date"])+" "+str(d["slot"]))
	}
	if str(c["note"]) != "" {
		lines = append(lines, "Ghi chú: "+str(c["note"]))
	}
	lines = append(lines, "Quản trị: "+site+"/quan-tri")
	return truncate(strings.Join(lines, "\n"), 1900)
}

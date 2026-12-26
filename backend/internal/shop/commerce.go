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
	return quoteCart(s, b, false)
}

func quoteCart(s State, b Object, pos bool) (Object, error) {
	if !pos && s["salesMode"] == "paused" {
		return nil, fail("Cửa hàng đang tạm dừng nhận đơn trực tuyến.")
	}
	cfg := obj(s["shipping"])
	collect := !pos && b["region"] == "pickup"
	if collect && (!yes(cfg["enabled"]) || !yes(obj(cfg["pickup"])["enabled"])) {
		return nil, fail("Chưa mở nhận tại quầy.")
	}
	if !pos && !collect && (!yes(cfg["enabled"]) || str(b["region"]) != "hanoi") {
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
	if collect {
		shipping = 0
	}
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
	if pos {
		if !contains([]string{"counter", "facebook", "zalo", "phone", "web"}, str(b["channel"])) || !validAmount(b["fee"], 10000000) || !validAmount(b["manualDiscount"], subtotal-discount) || (b["channel"] == "counter" && num(b["fee"]) != 0) {
			return nil, fail("Kiểm tra kênh bán, phí giao và số tiền giảm giá.")
		}
		shipping = num(b["fee"])
		discount += num(b["manualDiscount"])
		if b["payment"] == "bank" && subtotal+shipping <= discount {
			return nil, fail("Đơn chuyển khoản cần có số tiền phải thu lớn hơn 0.")
		}
	}
	result := Object{"items": items, "subtotal": subtotal, "shipping": shipping, "discount": discount, "total": subtotal + shipping - discount, "coupon": code}
	if collect {
		result["pickupAddress"] = obj(cfg["pickup"])["address"]
	}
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
	return scheduleRows(s, obj(s["shipping"]), now, false)
}
func scheduleRows(s State, c Object, now time.Time, preview bool) []Object {
	result := []Object{}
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
	counts := reservations(s)
	limit := days
	if preview {
		limit = 7
	}
	for d := 0; d < limit; d++ {
		date := midnight.AddDate(0, 0, d).Format("2006-01-02")
		for _, base := range list(c["slots"]) {
			slot, closed := effectiveSlot(c, date, base)
			if closed && !preview {
				continue
			}
			at, _ := time.Parse(time.RFC3339, date+"T"+str(slot["start"])+":00+07:00")
			late := at.Before(now.Add(time.Duration(lead) * time.Hour))
			if late && !preview {
				continue
			}
			n := counts[shiftKey{date, str(slot["label"])}]
			used, boxes := n.orders, n.boxes
			row := Object{"date": date, "slot": slot["label"], "remaining": max(0, num(slot["capacity"])-float64(used))}
			if cap := num(slot["boxLimit"]); cap > 0 {
				row["boxesLeft"] = max(0, cap-boxes)
			}
			if preview {
				row["boxesUsed"] = boxes
				left := max(0, num(slot["capacity"])-float64(used))
				status := "Còn chỗ"
				switch {
				case closed:
					status = "Nghỉ"
					row["remaining"] = 0
					row["boxesLeft"] = 0
				case d >= days:
					status = "Chưa mở"
				case late:
					status = "Quá giờ chốt"
				case left == 0:
					status = "Đã đầy"
				}
				row["start"] = slot["start"]
				row["used"] = used
				row["status"] = status
				result = append(result, row)
			} else if float64(used) < num(slot["capacity"]) {
				result = append(result, row)
			}
		}
	}
	return result
}
func placeOrder(s State, b Object) (Object, error) {
	return placeCart(s, b, "")
}

func requestKey(b Object, pos bool) string {
	if pos {
		return "pos:" + str(b["key"])
	}
	return str(b["key"])
}

// Only authenticated POS handlers may supply an operator.
func placeCart(s State, b Object, operator string) (Object, error) {
	pos := operator != ""
	counter := pos && b["channel"] == "counter"
	c := clean(obj(b["customer"]))
	collect := !pos && c["region"] == "pickup"
	if collect {
		c["address"] = "Nhận tại quầy · " + str(obj(obj(s["shipping"])["pickup"])["address"])
		if !contains([]string{"cash", "bank"}, str(b["payment"])) {
			return nil, fail("Chọn thanh toán tại quầy hoặc chuyển khoản.")
		}
	}
	if pos {
		c["region"] = "hanoi"
	}
	if counter {
		c["address"] = "Nhận tại quầy"
		c["region"] = "counter"
	}
	if len([]rune(strings.TrimSpace(str(c["name"])))) < 2 || len([]rune(str(c["name"]))) > 100 || !match(`^0[0-9]{9}$`, str(c["phone"])) || len([]rune(strings.TrimSpace(str(c["address"])))) < 8 || len([]rune(str(c["address"]))) > 300 || len([]rune(str(c["note"]))) > 1000 {
		return nil, fail("Vui lòng kiểm tra họ tên, số điện thoại và địa chỉ nhận hàng.")
	}
	payment := str(b["payment"])
	key := requestKey(b, pos)
	if !pos && strings.HasPrefix(key, "pos:") {
		return nil, fail("Mã yêu cầu không hợp lệ.")
	}
	if counter && payment != "cash" && payment != "bank" {
		return nil, fail("Chọn tiền mặt hoặc chuyển khoản.")
	}
	if (!contains([]string{"cod", "bank"}, payment) && !((counter || collect) && payment == "cash")) || len(str(b["key"])) < 16 || len(key) > 100 {
		return nil, fail("Phương thức thanh toán hoặc mã yêu cầu không hợp lệ.")
	}
	payload := Object{"items": b["items"], "customer": c, "payment": payment, "coupon": str(b["coupon"]), "delivery": b["delivery"]}
	if collect {
		payload["customer"] = clean(c, "address")
	}
	if pos {
		for _, k := range []string{"channel", "manualDiscount", "fee"} {
			payload[k] = b[k]
		}
		payload["operator"] = operator
	}
	hash := sha256.Sum256(encoded(payload))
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
	cfg := obj(s["shipping"])
	if collect {
		cfg = pickupConfig(cfg)
	}
	if !counter && !collect && !yes(cfg["scheduleEnabled"]) && b["delivery"] != nil {
		return nil, fail("Lịch đã tắt. Vui lòng kiểm tra lại.")
	}
	if collect || !counter && yes(cfg["scheduleEnabled"]) {
		for _, v := range scheduleRows(s, cfg, timeNow(), false) {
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
	q, e := quoteCart(s, qb, pos)
	if e != nil {
		return nil, e
	}
	// All carts must confirm the exact server quote. Replays returned above need no new reservation.
	if str(b["quoteRevision"]) != str(q["quoteRevision"]) {
		return nil, errQuoteChanged
	}
	delete(q, "quoteRevision")
	date := millDay()
	if d := str(obj(delivery)["date"]); d > date {
		date = d
	}
	allocations := []Object{}
	lotCost := 0.
	for _, i := range list(q["items"]) {
		key := str(i["id"])
		if tracked(s, key) {
			refs, c, err := consume(obj(s["mill"]), "product", key, num(i["quantity"]), date)
			if err != nil {
				return nil, err
			}
			allocations = append(allocations, refs...)
			lotCost += c
		}
	}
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
	ops := Object{"channel": "web"}
	if pos {
		ops["operator"] = operator
		ops["channel"] = b["channel"]
		ops["manualDiscount"] = b["manualDiscount"]
		q["utm"] = ""
	}
	if counter {
		ops["actualFee"] = 0
	}
	if collect {
		ops["channel"] = "pickup"
		ops["actualFee"] = 0
	}
	if counter && payment == "cash" {
		q["paymentStatus"] = "paid"
		q["status"] = "completed"
		q["paidAt"] = nowISO()
	}
	costs := obj(s["costs"])
	totalCost := math.Round(lotCost)
	if len(allocations) > 0 {
		ops["lots"] = allocations
	}
	complete := true
	for _, i := range list(q["items"]) {
		if tracked(s, str(i["id"])) {
			continue
		}
		cost, ok := costs[str(i["id"])]
		if !ok {
			complete = false
			break
		}
		totalCost += num(cost) * num(i["quantity"])
	}
	if complete {
		ops["cost"] = totalCost
	}
	q["ops"] = ops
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

var transitions = map[string][]string{"new": {"confirmed", "cancelled"}, "confirmed": {"preparing", "cancelled"}, "preparing": {"shipping", "cancelled"}, "shipping": {"completed", "delivery_failed"}, "delivery_failed": {"shipping", "cancelled"}, "completed": {}, "cancelled": {}}

func changeOrder(s State, b Object) error {
	o := find(s, "orders", "id", str(b["id"]))
	if o == nil {
		return fail("Không tìm thấy đơn.")
	}
	status, payment := str(b["status"]), str(b["paymentStatus"])
	counter := obj(o["ops"])["channel"] == "counter"
	collect := obj(o["ops"])["channel"] == "pickup"
	if collect {
		if num(b["actualFee"]) != 0 || status == "shipping" || status == "delivery_failed" {
			return fail("Đơn nhận tại quầy không giao tận nơi.")
		}
		if o["payment"] == "cash" && payment == "paid" && status != "completed" {
			return fail("Chỉ thu tiền khi bàn giao.")
		}
		if status == "completed" && o["status"] != "completed" && (!yes(b["handover"]) || o["status"] != "preparing" || payment != "paid" || o["payment"] == "bank" && o["paymentStatus"] != "paid") {
			return fail("Cần chuẩn bị, kiểm tra thanh toán và xác nhận bàn giao.")
		}
	}
	pickup := (counter || collect) && status == "completed" && payment == "paid" && contains([]string{"new", "confirmed", "preparing"}, str(o["status"]))
	if counter && contains([]string{"shipping", "delivery_failed"}, status) {
		return fail("Đơn tại quầy không chuyển sang giao hàng.")
	}
	if !pickup && status != str(o["status"]) && !contains(transitions[str(o["status"])], status) {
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
	ops := obj(o["ops"])
	if previousPayment == "paid" && payment == "unpaid" && (previousStatus == "delivery_failed" || status == "delivery_failed" || o["payment"] == "cash" || counter) {
		return fail("Đơn đã thu tiền, cần ghi nhận hoàn tiền.")
	}
	if v, ok := b["actualFee"]; ok {
		if !validAmount(v, 10000000) {
			return fail("Phí giao thực tế không hợp lệ.")
		}
		ops["actualFee"] = v
	}
	if status == "delivery_failed" && previousStatus != status {
		reason := strings.TrimSpace(str(b["failureReason"]))
		if reason == "" || len([]rune(reason)) > 500 {
			return fail("Cần ghi lý do giao thất bại.")
		}
		tracking := o["tracking"]
		if b["tracking"] != nil {
			tracking = truncate(strings.TrimSpace(str(b["tracking"])), 100)
		}
		ops["failures"] = append(list(ops["failures"]), Object{"at": nowISO(), "reason": reason, "tracking": tracking})
	}
	if tracking, ok := b["tracking"]; ok {
		o["tracking"] = truncate(strings.TrimSpace(str(tracking)), 100)
	}
	if carrier, ok := b["carrier"]; ok {
		o["carrier"] = truncate(strings.TrimSpace(str(carrier)), 100)
	}
	if status == "cancelled" && previousStatus != "cancelled" {
		restock := true
		if previousStatus == "delivery_failed" || collect && previousStatus == "preparing" {
			v, ok := b["restock"].(bool)
			if !ok {
				return fail("Cần xác nhận hàng hoàn có thể nhập lại kho hay không.")
			}
			restock = v
			ops["restocked"] = v
		}
		if restock {
			for _, ref := range list(ops["lots"]) {
				l := find(obj(s["mill"]), "lots", "code", str(ref["code"]))
				if l != nil && str(l["expiry"]) >= millDay() {
					moveLot(l, "returned", num(ref["qty"]))
					l["issued"] = num(l["issued"]) - num(ref["qty"])
				}
			}
			for _, i := range list(o["items"]) {
				p := find(s, "products", "id", str(i["id"]))
				if p != nil {
					p["stock"] = num(p["stock"]) + num(i["quantity"])
				}
			}
		}
		syncLots(s)
		if c := find(s, "coupons", "code", str(o["coupon"])); c != nil {
			c["used"] = math.Max(0, num(c["used"])-1)
		}
	}
	if refund {
		o["refundedAt"] = nowISO()
		o["refundReason"] = reason
		o["refundReference"] = reference
	}
	if payment == "paid" && previousPayment != "paid" {
		o["paidAt"] = nowISO()
	}
	o["ops"] = ops
	o["status"] = status
	if previousPayment != payment {
		delete(ops, "codCheck")
	}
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

package shop

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var digestZone = time.FixedZone("VN", 7*3600)

const digestHistory = 100

func digestConfig(s State) Object {
	c := obj(s["zaloDigest"])
	if len(c) == 0 {
		return Object{"phone": "", "time": "21:00", "daily": false, "alerts": false, "revision": "initial"}
	}
	return c
}

func digestLocal(now time.Time) time.Time { return now.In(digestZone) }
func digestStamp(now time.Time) string    { return now.UTC().Format(time.RFC3339Nano) }

func amountText(n float64) string {
	if n < 0 {
		return "-" + amountText(-n)
	}
	v := fmt.Sprintf("%.0f", n)
	for i := len(v) - 3; i > 0; i -= 3 {
		v = v[:i] + "." + v[i:]
	}
	return v + " đ"
}

type digestAlert struct{ Key, Text string }

// Only aggregate numbers and fixed labels leave the shop. Dates for sales
// follow the business dashboard. Cash movements use the closing ledger.
func digestSummary(s State, now time.Time) (string, []digestAlert) {
	local := digestLocal(now)
	day := local.Format("2006-01-02")
	start, base := local.AddDate(0, 0, -7).Format("2006-01-02"), local.AddDate(0, 0, -14).Format("2006-01-02")
	var revenue, profit, previous, recent, cash, bank, cod, refund, pending float64
	var count, baseline, missing, losses, failed, returns, variance, open, pickups int
	for _, o := range list(s["orders"]) {
		date := closeDayOf(o["createdAt"])
		if date == day {
			if o["status"] == "delivery_failed" {
				failed++
			}
			if o["paymentStatus"] == "refunded" {
				returns++
			}
		}
		if o["status"] != "completed" || o["paymentStatus"] != "paid" {
			continue
		}
		total := num(o["total"])
		switch {
		case date == day:
			count++
			revenue += total
			ops := obj(o["ops"])
			if ops["cost"] == nil || ops["actualFee"] == nil {
				missing++
				continue
			}
			net := total - num(ops["cost"]) - num(ops["actualFee"])
			profit += net
			if net < 0 {
				losses++
			}
		case date >= start && date < day:
			recent += total
		case date >= base && date < start:
			previous += total
			baseline++
		}
	}
	for _, r := range closingRows(s, day) {
		cash += num(r["cash"])
		bank += num(r["bank"])
		cod += num(r["cod"])
		refund += num(r["refund"])
		pending += num(r["pending"])
		if r["issue"] == "Lệch kiểm kho" && !yes(obj(r["follow"])["done"]) {
			variance++
		}
		if r["issue"] == "Chờ khách lấy" {
			pickups++
		}
		if r["issue"] == "Đơn chưa xong" {
			open++
		}
	}
	alerts := []digestAlert{}
	add := func(key, text string) { alerts = append(alerts, digestAlert{key, text}) }
	if baseline >= 5 && previous > 0 && recent*10 <= previous*7 {
		add("decline", fmt.Sprintf("Doanh thu 7 ngày trọn vẹn giảm %.1f%% so với 7 ngày trước.", 100*(previous-recent)/previous))
	}
	if losses > 0 {
		add("loss", fmt.Sprintf("%d đơn lỗ sau giá vốn và phí giao.", losses))
	}
	if missing > 0 {
		add("gap", fmt.Sprintf("%d đơn thiếu giá vốn hoặc phí giao.", missing))
	}
	if failed > 0 {
		add("failed", fmt.Sprintf("%d đơn tạo hôm nay giao thất bại.", failed))
	}
	if returns > 0 {
		add("refund", fmt.Sprintf("%d đơn tạo hôm nay đã hoàn tiền.", returns))
	}
	if pending > 0 {
		add("cod", "COD còn treo đến hôm nay: "+amountText(pending))
	}
	if variance > 0 {
		add("stock", fmt.Sprintf("%d dòng kiểm kho lệch chưa xử lý.", variance))
	}
	net := amountText(profit)
	if missing > 0 {
		net = "chưa đủ dữ liệu"
	}
	lines := []string{"CỐM MỘC VỊ · BÁO CÁO " + local.Format("02/01/2006 15:04") + " (VN)",
		fmt.Sprintf("Đơn tạo hôm nay, hoàn tất đã thu: %d", count),
		"Doanh thu: " + amountText(revenue),
		"Lãi sau giá vốn và phí giao: " + net,
		"Thu trong ngày · Tiền mặt " + amountText(cash) + " · Chuyển khoản " + amountText(bank) + " · COD " + amountText(cod),
		"Hoàn " + amountText(refund) + " · Thu ròng " + amountText(cash+bank+cod-refund),
		fmt.Sprintf("Đến hạn: %d đơn chưa xong · %d đơn chờ lấy.", open, pickups)}
	for _, v := range alerts {
		lines = append(lines, "• "+v.Text)
	}
	return strings.Join(lines, "\n"), alerts
}

func digestView(s State, now time.Time) Object {
	c := digestConfig(s)
	history := []Object{}
	for _, entry := range list(s["digestLog"]) {
		v := clean(entry, "revision", "keys", "attemptID")
		v["retryable"] = entry["state"] == "uncertain" && entry["revision"] == c["revision"] && entry["day"] == digestLocal(now).Format("2006-01-02")
		history = append(history, v)
		if len(history) == 15 {
			break
		}
	}
	return Object{"config": c, "history": history, "connected": obj(s["zaloStatus"])["state"] == "connected"}
}

func stopDigest(s State) {
	if c := obj(s["zaloDigest"]); len(c) > 0 {
		c["daily"] = false
		c["alerts"] = false
		c["revision"] = id()
		for _, row := range list(s["digestLog"]) {
			if row["state"] == "queued" {
				row["state"] = "cancelled"
			}
		}
	}
}

func digestAction(s State, b Object, user string, now time.Time) (any, error) {
	if e := requireRole(s, user, "owner"); e != nil {
		return nil, e
	}
	old := digestConfig(s)
	if old["revision"] != b["revision"] {
		return nil, fail("Cấu hình đã đổi. Tải lại trước khi lưu.")
	}
	local := digestLocal(now)
	day := local.Format("2006-01-02")
	if b["action"] == "retry" {
		row := find(s, "digestLog", "id", str(b["id"]))
		if row == nil || row["day"] != day || row["revision"] != old["revision"] || row["state"] != "uncertain" || !yes(b["confirmed"]) || num(b["attempts"]) != num(row["attempts"]) {
			return nil, fail("Kiểm tra lại lịch sử và xác nhận chưa nhận tin.")
		}
		row["state"] = "queued"
		row["updatedAt"] = digestStamp(now)
		audit(s, actor(s, user), "Yêu cầu gửi lại báo cáo Zalo "+str(row["id"]))
		return digestView(s, now), nil
	}
	if b["action"] != "save" {
		return nil, fail("Thao tác không hợp lệ.")
	}
	daily, ok := b["daily"].(bool)
	alerts, ok2 := b["alerts"].(bool)
	phone, clock := strings.TrimSpace(str(b["phone"])), str(b["time"])
	if !ok || !ok2 || !match("^([01][0-9]|2[0-3]):[0-5][0-9]$", clock) || ((daily || alerts || phone != "") && !match("^0[0-9]{9}$", phone)) {
		return nil, fail("Kiểm tra giờ gửi và số Zalo quản lý 10 chữ số.")
	}
	if (daily || alerts) && !yes(b["confirmed"]) {
		return nil, fail("Cần xác nhận số quản lý nhận dữ liệu kinh doanh.")
	}
	first := day
	if local.Format("15:04") > clock {
		first = local.AddDate(0, 0, 1).Format("2006-01-02")
	}
	if daily && yes(old["daily"]) && old["phone"] == phone && old["time"] == clock {
		first = str(old["firstDay"])
	}
	stopDigest(s)
	s["zaloDigest"] = Object{"daily": daily, "alerts": alerts, "phone": phone, "time": clock, "firstDay": first, "revision": id()}
	s["digestScan"] = ""
	audit(s, actor(s, user), fmt.Sprintf("Zalo quản lý · báo cáo %t · cảnh báo %t · %s", daily, alerts, clock))
	return digestView(s, now), nil
}

// Reserve before calling the external bridge. A timeout cannot tell us if
// the recipient got the message, so only the owner can authorize a resend.
func claimDigest(s State, now time.Time) Object {
	c := digestConfig(s)
	phone := str(c["phone"])
	if (!yes(c["daily"]) && !yes(c["alerts"])) || !match("^0[0-9]{9}$", phone) || obj(s["notifications"])["command"] != nil {
		return nil
	}
	local := digestLocal(now)
	day, clock := local.Format("2006-01-02"), local.Format("15:04")
	used := map[string]bool{}
	var row Object
	for _, entry := range list(s["digestLog"]) {
		if entry["state"] == "sending" && now.Sub(parseTime(entry["updatedAt"])) > 2*time.Minute {
			entry["state"] = "uncertain"
		}
		if entry["day"] != day || entry["revision"] != c["revision"] {
			if entry["state"] == "queued" {
				entry["state"] = "cancelled"
			}
		}
		if entry["day"] != day {
			continue
		}
		for k := range obj(entry["keys"]) {
			used[k] = true
		}
		if entry["state"] == "queued" {
			row = entry
		}
	}
	if row == nil {
		daily := yes(c["daily"]) && !used["daily"] && day >= str(c["firstDay"]) && clock >= str(c["time"])
		alerts := yes(c["alerts"]) && clock >= "08:00" && clock < "22:00" && s["digestScan"] != day+clock
		if !daily && !alerts {
			return nil
		}
		s["digestScan"] = day + clock
		message, checks := digestSummary(s, now)
		keys := Object{}
		kind := "alerts"
		if daily {
			kind = "daily"
			keys["daily"] = true
		}
		lines := []string{}
		if yes(c["alerts"]) {
			for _, check := range checks {
				if !used[check.Key] {
					keys[check.Key] = true
					lines = append(lines, "• "+check.Text)
				}
			}
		}
		if !daily {
			if len(lines) == 0 {
				return nil
			}
			message = "CỐM MỘC VỊ · CẢNH BÁO " + local.Format("02/01/2006 15:04") + " (VN)\n" + strings.Join(lines, "\n")
		}
		row = Object{"id": id(), "kind": kind, "day": day, "keys": keys, "message": message, "revision": c["revision"], "suffix": phone[6:], "createdAt": digestStamp(now)}
		prepend(s, "digestLog", row, digestHistory)
	}
	row["state"] = "sending"
	row["updatedAt"] = digestStamp(now)
	row["attemptID"] = id()
	row["attempts"] = num(row["attempts"]) + 1
	return clean(row)
}

func (a *App) sendDigest(ctx context.Context) error {
	var phone string
	result, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		phone = str(digestConfig(s)["phone"])
		return claimDigest(s, timeNow()), nil
	})
	row := obj(result)
	if e != nil || len(row) == 0 {
		return e
	}
	reply, sendErr := a.bridge(ctx, "/send", Object{"phone": phone, "message": row["message"], "eventId": "digest:" + str(row["id"])})
	_, e = a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		r := find(s, "digestLog", "id", str(row["id"]))
		if r != nil && r["attemptID"] == row["attemptID"] {
			r["state"] = "uncertain"
			if sendErr == nil && yes(reply["ok"]) {
				r["state"] = "sent"
			}
			r["updatedAt"] = digestStamp(timeNow())
		}
		return nil, nil
	})
	return e
}

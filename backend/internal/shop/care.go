package shop

import (
	"strings"
	"time"
)

func careOwners(s State) []Object {
	var rows []Object
	for _, a := range list(s["admins"]) {
		if a["role"] == "owner" {
			rows = append(rows, Object{"id": a["id"], "name": "Chủ cửa hàng"})
		}
	}
	for _, m := range list(s["team"]) {
		if yes(m["active"]) && contains([]string{"staff", "manager"}, str(m["role"])) {
			rows = append(rows, kitchenFields(m, "id", "name"))
		}
	}
	return rows
}

func withdrawCare(s State, phone string) {
	for _, task := range list(s["care"]) {
		if task["phone"] == phone && task["closedAt"] == nil {
			task["closedAt"] = nowISO()
			task["result"] = "withdrawn"
		}
	}
}

func careChange(s State, b Object, user string) (any, error) {
	if e := requireRole(s, user, "owner", "manager", "staff"); e != nil {
		return nil, e
	}
	phone := str(b["phone"])
	profile := obj(obj(s["crm"])[phone])
	if !yes(profile["consent"]) || b["revision"] != profile["revision"] {
		return nil, fail("Hồ sơ đã đổi hoặc khách chưa đồng ý liên hệ. Tải lại hồ sơ.")
	}
	task := find(s, "care", "id", str(b["id"]))
	who := actor(s, user)
	switch b["action"] {
	case "save":
		due := str(b["due"])
		title := strings.TrimSpace(str(b["title"]))
		if _, e := time.Parse("2006-01-02", due); e != nil || due < millDay() || len([]rune(title)) < 2 || len([]rune(title)) > 250 {
			return nil, fail("Kiểm tra nội dung và ngày hẹn từ hôm nay.")
		}
		owner := find(Object{"rows": careOwners(s)}, "rows", "id", str(b["owner"]))
		if owner == nil {
			return nil, fail("Người phụ trách không còn hoạt động.")
		}
		for _, t := range list(s["care"]) {
			if t["id"] != b["id"] && t["phone"] == phone && t["closedAt"] == nil && t["due"] == due && t["title"] == title {
				return nil, fail("Việc này đã có trong lịch.")
			}
		}
		if str(b["id"]) == "" {
			task = Object{"id": id(), "phone": phone, "createdAt": nowISO(), "by": who}
			prepend(s, "care", task, 0)
		} else if task == nil || task["phone"] != phone || task["closedAt"] != nil || task["version"] != b["version"] {
			return nil, fail("Việc đã thay đổi. Hãy tải lại.")
		}
		task["title"] = title
		task["owner"] = owner["id"]
		task["ownerName"] = owner["name"]
		task["due"] = due
	case "finish":
		if task == nil || task["phone"] != phone || task["closedAt"] != nil || task["version"] != b["version"] {
			return nil, fail("Việc đã thay đổi hoặc đã kết thúc.")
		}
		if !contains([]string{"reached", "missed", "cancelled"}, str(b["result"])) || len([]rune(str(b["note"]))) > 500 {
			return nil, fail("Kiểm tra kết quả và ghi chú.")
		}
		task["result"] = b["result"]
		task["note"] = str(b["note"])
		task["closedAt"] = nowISO()
		task["closedBy"] = who
	default:
		return nil, fail("Thao tác chưa hợp lệ.")
	}
	task["version"] = id()
	audit(s, who, "Chăm sóc "+str(task["id"])+" · "+str(b["action"]))
	return Object{"ok": true}, nil
}

func quoteReason(s State, b Object, user string) (any, error) {
	if e := requireRole(s, user, "owner", "manager", "staff"); e != nil {
		return nil, e
	}
	i := find(s, "inquiries", "id", str(b["inquiry"]))
	versions := list(i["gifts"])
	if len(versions) == 0 || versions[0]["number"] != nil || versions[0]["id"] != b["gift"] || str(obj(i["blocker"])["id"]) != str(b["previous"]) {
		return nil, fail("Báo giá đã thay đổi. Tải lại trước khi ghi lý do.")
	}
	reason := str(b["reason"])
	if !contains([]string{"multi", "limit", "price", "schedule", "waiting", "other", "clear"}, reason) {
		return nil, fail("Chọn lý do chưa chốt.")
	}
	if reason == "clear" {
		delete(i, "blocker")
	} else {
		i["blocker"] = Object{"id": id(), "reason": reason, "at": nowISO(), "by": actor(s, user)}
	}
	audit(s, actor(s, user), "Báo giá "+str(b["gift"])+" · "+reason)
	return Object{"ok": true}, nil
}

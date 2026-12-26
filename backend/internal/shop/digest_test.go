package shop

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestDigestDay(t *testing.T) {
	s := closeFixture()
	now := parseTime("2026-01-01T14:00:00Z")
	if claimDigest(s, now) != nil {
		t.Fatal("default enabled")
	}
	list(s["orders"])[0]["phone"] = "0901234567"
	msg, _ := digestSummary(s, now)
	if strings.Contains(msg, "0901234567") || !strings.Contains(msg, "Doanh thu: 100 đ") || !strings.Contains(msg, "chưa đủ dữ liệu") || !strings.Contains(msg, "COD còn treo") {
		t.Fatal(msg)
	}
	b := Object{"action": "save", "daily": true, "alerts": false, "time": "21:00", "phone": "0900000000", "revision": "initial", "confirmed": true}
	if _, e := digestAction(s, b, "boss", now); e != nil {
		t.Fatal(e)
	}
	if claimDigest(s, now.Add(-time.Minute)) != nil || claimDigest(s, now)["kind"] != "daily" || claimDigest(s, now.Add(time.Minute)) != nil {
		t.Fatal("schedule")
	}
	if claimDigest(s, now.Add(3*time.Minute)) != nil || list(s["digestLog"])[0]["state"] != "uncertain" {
		t.Fatal("stale reservation")
	}
	stopDigest(s)
	if claimDigest(s, now.AddDate(0, 0, 1)) != nil {
		t.Fatal("disconnect")
	}
	b["revision"] = digestConfig(s)["revision"]
	if _, e := digestAction(s, b, "boss", now.Add(time.Hour)); e != nil || digestConfig(s)["firstDay"] != "2026-01-02" {
		t.Fatal(e)
	}
}
func TestDigestAlerts(t *testing.T) {
	s := closeFixture()
	for i := 0; i < 5; i++ {
		appendRow(s, "orders", Object{"createdAt": "2025-12-22T14:00:00Z", "status": "completed", "paymentStatus": "paid", "total": 100})
	}
	now := parseTime("2026-01-01T01:00:00Z")
	s["zaloDigest"] = Object{"alerts": true, "phone": "0900000000", "revision": "x"}
	if claimDigest(s, now.Add(-time.Minute)) != nil {
		t.Fatal("early")
	}
	row := claimDigest(s, now)
	if !yes(obj(row["keys"])["decline"]) || !yes(obj(row["keys"])["gap"]) || claimDigest(s, now.Add(time.Minute)) != nil {
		t.Fatal(row)
	}
	list(s["orders"])[0]["ops"] = Object{"cost": 101, "actualFee": 0}
	if !yes(obj(claimDigest(s, now.Add(2*time.Minute))["keys"])["loss"]) {
		t.Fatal("new category")
	}
}
func TestDigestBridge(t *testing.T) {
	a := testDB(t)
	ctx := context.Background()
	var count atomic.Int32
	var connected atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/status" {
			if connected.Load() {
				w.Write([]byte(`{"state":"connected"}`))
			} else {
				w.Write([]byte(`{"state":"disconnected"}`))
			}
			return
		}
		var b Object
		if json.NewDecoder(r.Body).Decode(&b) != nil || b["phone"] != "0900000000" || !strings.HasPrefix(str(b["eventId"]), "digest:") {
			t.Error("wrong payload")
		}
		if count.Add(1) == 1 {
			w.WriteHeader(503)
			return
		}
		w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()
	a.BridgeURL = srv.URL
	a.BridgeSecret = "qa-bridge-secret"
	_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		s["zaloDigest"] = Object{"phone": "0900000000", "daily": true, "time": "00:00", "revision": "x"}
		return nil, nil
	})
	if e != nil {
		t.Fatal(e)
	}
	if e = a.Tick(ctx); e != nil || count.Load() != 0 {
		t.Fatal(e)
	}
	connected.Store(true)
	ticks := func() {
		ch := make(chan error, 2)
		for range 2 {
			go func() { ch <- a.Tick(ctx) }()
		}
		for range 2 {
			if err := <-ch; err != nil {
				t.Fatal(err)
			}
		}
	}
	ticks()
	if count.Load() != 1 {
		t.Fatal(count.Load())
	}
	_, e = a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		row := list(s["digestLog"])[0]
		b := Object{"action": "retry", "revision": "x", "attempts": 1, "id": row["id"]}
		if _, err := digestAction(s, b, a.AdminUser, timeNow()); err == nil {
			t.Error("unconfirmed retry")
		}
		b["confirmed"] = true
		return digestAction(s, b, a.AdminUser, timeNow())
	})
	if e != nil {
		t.Fatal(e)
	}
	ticks()
	s, e := a.DB.Read(ctx)
	if e != nil || count.Load() != 2 || list(s["digestLog"])[0]["state"] != "sent" {
		t.Fatal(e, count.Load())
	}
}

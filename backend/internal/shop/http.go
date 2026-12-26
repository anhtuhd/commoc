package shop

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type App struct {
	DB                                                                                                                     *Store
	Site, AdminUser, AdminEmail, PasswordHash, SessionSecret, SePaySecret, Mode, BridgeURL, BridgeSecret, MediaDir, WebURL string
	AutoMatch                                                                                                              bool
}

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		if e := a.DB.Pool.Ping(r.Context()); e != nil {
			http.Error(w, "unavailable", 503)
			return
		}
		jsonReply(w, Object{"ok": true, "backend": "go", "database": "postgresql"}, 200)
	})
	mux.HandleFunc("/api/auth/", a.auth)
	mux.HandleFunc("/api/store/", a.store)
	mux.HandleFunc("/api/admin/payments", a.payments)
	mux.HandleFunc("/api/webhooks/sepay", a.webhook)
	mux.HandleFunc("/api/diagnostics", a.diagnostics)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		recorder := &statusWriter{ResponseWriter: w, status: 200}
		w = recorder
		requestID := id()
		w.Header().Set("X-Request-ID", requestID)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("Cache-Control", "no-store")
		defer func() {
			if v := recover(); v != nil {
				slog.Error("request_panic", "requestId", requestID)
				http.Error(w, "Internal error", 500)
			}
			slog.Info("http_request", "requestId", requestID, "method", r.Method, "path", r.URL.Path, "durationMs", time.Since(start).Milliseconds(), "status", recorder.status)
		}()
		mux.ServeHTTP(w, r)
	})
}
func jsonReply(w http.ResponseWriter, v any, status int) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func errorReply(w http.ResponseWriter, e error) {
	if errors.Is(e, errQuoteChanged) {
		jsonReply(w, Object{"error": e.Error(), "code": "quote_changed"}, http.StatusConflict)
		return
	}
	var pgerr *pgconn.PgError
	if errors.As(e, &pgerr) || errors.Is(e, context.DeadlineExceeded) {
		jsonReply(w, Object{"error": "Không thể lưu dữ liệu. Vui lòng thử lại."}, 503)
		return
	}
	jsonReply(w, Object{"error": e.Error()}, 400)
}
func body(w http.ResponseWriter, r *http.Request, limit int64) (Object, error) {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	raw, e := io.ReadAll(r.Body)
	if e != nil {
		return nil, e
	}
	var b Object
	e = json.Unmarshal(raw, &b)
	if b == nil && e == nil {
		e = fail("Thông tin không hợp lệ.")
	}
	return b, e
}
func publicData(s State) Object {
	v := Object{"salesMode": s["salesMode"], "brand": clean(obj(s["brand"]), "draft"), "shipping": s["shipping"], "collections": list(s["collections"])}
	if !yes(obj(obj(s["shipping"])["pickup"])["enabled"]) {
		v["shipping"] = clean(obj(s["shipping"]), "pickup")
	}
	for _, key := range []string{"products", "campaigns", "articles", "reviews"} {
		rows := []Object{}
		for _, r := range list(s[key]) {
			show := yes(r["active"])
			switch key {
			case "articles":
				show = yes(r["published"])
			case "campaigns":
				start, _ := time.Parse(time.RFC3339, str(r["startsAt"])+"T00:00:00+07:00")
				end, _ := time.Parse(time.RFC3339, str(r["endsAt"])+"T23:59:59+07:00")
				show = show && !timeNow().Before(start) && !timeNow().After(end)
			case "reviews":
				show = str(r["status"]) == "approved" && yes(find(s, "products", "id", str(r["productId"]))["active"])
				r = clean(r, "orderId", "status", "reason", "moderatedAt", "moderatedBy")
			}
			if show {
				rows = append(rows, r)
			}
		}
		v[key] = rows
	}
	collections := list(v["collections"])
	sort.SliceStable(collections, func(i, j int) bool { return num(collections[i]["sortOrder"]) < num(collections[j]["sortOrder"]) })
	return v
}
func (a *App) store(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/store/")
	if strings.HasPrefix(path, "media/") {
		a.media(w, r, strings.TrimPrefix(path, "media/"))
		return
	}
	if r.Method == "GET" {
		a.storeGet(w, r, path)
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", 405)
		return
	}
	if r.Header.Get("Origin") != a.Site {
		http.Error(w, "Forbidden", 403)
		return
	}
	if path == "upload" {
		a.upload(w, r)
		return
	}
	b, e := body(w, r, 1000000)
	if e != nil {
		errorReply(w, fail("Dữ liệu quá lớn hoặc không hợp lệ."))
		return
	}
	if limit := map[string]int{"orders": 20, "inquiries": 8, "track-order": 15, "reviews": 8, "event": 100}[path]; limit > 0 {
		if e = a.rate(r.Context(), path+":"+clientKey(r), limit); e != nil {
			jsonReply(w, Object{"error": e.Error()}, 429)
			return
		}
	}
	user := a.user(r)
	if path == "digest-preview" {
		s, e := a.DB.Read(r.Context())
		if e == nil {
			e = requireRole(s, user, "owner")
		}
		if e != nil {
			errorReply(w, e)
			return
		}
		now := timeNow()
		v := digestView(s, now)
		message, _ := digestSummary(s, now)
		v["preview"] = message
		jsonReply(w, v, 200)
		return
	}
	if path == "digest-config" {
		v, e := a.DB.Update(r.Context(), false, func(s State, _ pgx.Tx) (any, error) { return digestAction(s, b, user, timeNow()) })
		if e != nil {
			errorReply(w, e)
			return
		}
		jsonReply(w, v, 200)
		return
	}
	if path == "closing" {
		v, e := a.DB.updateDay(r.Context(), str(b["day"]), false, func(s State, _ pgx.Tx) (any, error) { return saveClosing(s, b, user) })
		if e != nil {
			errorReply(w, e)
			return
		}
		jsonReply(w, v, 200)
		return
	}
	if path == "closing-preview" {
		s, e := a.DB.readDay(r.Context(), str(b["day"]))
		if e != nil {
			errorReply(w, e)
			return
		}
		report, e := closeReport(s, str(b["day"]), user)
		if e != nil {
			errorReply(w, e)
			return
		}
		jsonReply(w, report, 200)
		return
	}
	// Preview must never expire pending orders or save a draft.
	if path == "shipping-preview" || path == "shipping-impact" {
		s, err := a.DB.Read(r.Context())
		if err != nil {
			errorReply(w, err)
			return
		}
		if err = requireRole(s, user, "owner", "manager"); err != nil {
			errorReply(w, err)
			return
		}
		cfg, err := validate("shipping", b)
		if err != nil {
			errorReply(w, err)
			return
		}
		if path == "shipping-impact" {
			jsonReply(w, scheduleImpact(s, cfg, timeNow()), 200)
			return
		}
		now := timeNow()
		rows := scheduleRows(s, cfg, now, true)
		if yes(obj(cfg["pickup"])["enabled"]) {
			rows = append(rows, scheduleRows(s, pickupConfig(cfg), now, true)...)
		}
		jsonReply(w, rows, 200)
		return
	}
	expire := path != "care" && path != "quote-reason" && path != "crm" && path != "pack" && path != "lot-count" && path != "cod-check"
	v, e := a.DB.Update(r.Context(), expire, func(s State, tx pgx.Tx) (any, error) {
		switch path {
		case "notification-retry":
			if e := requireRole(s, user, "owner"); e != nil {
				return nil, e
			}
			tag, e := tx.Exec(r.Context(), "UPDATE notification_outbox SET status='pending',attempts=0,retry_at=now(),lease=NULL WHERE id=$1 AND (status='failed' OR (status='sending' AND lease_until<now()))", str(b["id"]))
			if e != nil {
				return nil, e
			}
			if tag.RowsAffected() != 1 {
				return nil, fail("Không có thông báo lỗi để thử lại.")
			}
			audit(s, user, "Thử lại thông báo "+str(b["id"]))
			return Object{"ok": true}, nil
		case "quote":
			return quote(s, b)
		case "pos-quote":
			if e := requireRole(s, user, "owner", "staff", "manager"); e != nil {
				return nil, e
			}
			return quoteCart(s, b, true)
		case "orders", "pos-order":
			pos := path == "pos-order"
			by := ""
			if pos {
				if e := requireRole(s, user, "owner", "staff", "manager"); e != nil {
					return nil, e
				}
				by = actor(s, user)
			}
			var gift Object
			if pos && b["gift"] != nil {
				g, err := approvedGift(s, b)
				if err != nil {
					return nil, err
				}
				gift = g
				b = clean(obj(g["cart"]))
				b["key"] = "gift-" + str(g["id"])
				if g["number"] != nil {
					old := find(s, "orders", "number", str(g["number"]))
					if old == nil {
						return nil, fail("Không tìm thấy đơn đã tạo.")
					}
					return clean(old, "key", "fingerprint", "ops", "refundReference", "refundReason"), nil
				}
			}
			existing := find(s, "orders", "key", requestKey(b, pos))
			o, e := placeCart(s, b, by)
			if e != nil {
				return nil, e
			}
			if gift != nil {
				gift["number"] = o["number"]
				obj(o["ops"])["gift"] = kitchenFields(gift, "id", "boxes", "pack", "card", "version")
			}
			if existing == nil {
				if !pos {
					by = "customer"
				}
				audit(s, by, "Tạo đơn "+str(o["number"]))
				appendEvent(s, "order_created", str(o["utm"]))
				if str(obj(s["notifications"])["enabledAt"]) != "" {
					if e = a.enqueue(r.Context(), tx, "order:"+str(o["id"]), "", "order.created", orderMessage(o, a.Site)); e != nil {
						return nil, e
					}
				}
			}
			if pos {
				return clean(o, "key", "fingerprint", "ops", "refundReference", "refundReason"), nil
			}
			return clean(o, "key", "fingerprint", "ops", "customer", "note", "refundReason", "refundReference", "refundedBy"), nil
		case "track-order":
			o := find(s, "orders", "number", strings.ToUpper(strings.TrimSpace(str(b["number"]))))
			if o == nil || str(obj(o["customer"])["phone"]) != str(b["phone"]) {
				return nil, fail("Không tìm thấy đơn phù hợp.")
			}
			v := Object{}
			for _, k := range []string{"number", "tracking", "carrier", "status", "paymentStatus", "total", "createdAt", "items", "delivery", "pickupAddress", "paymentExpiresAt", "payment", "paymentCode", "paidAt", "brand"} {
				if x, ok := o[k]; ok {
					v[k] = x
				}
			}
			reviewed := []string{}
			for _, rv := range list(s["reviews"]) {
				if rv["orderId"] == o["id"] {
					reviewed = append(reviewed, str(rv["productId"]))
				}
			}
			v["reviewedProductIds"] = reviewed
			return v, nil
		case "event":
			name := str(b["name"])
			if !contains([]string{"view_product", "add_to_cart", "begin_checkout"}, name) {
				return nil, fail("Sự kiện không hợp lệ.")
			}
			appendEvent(s, name, truncate(str(b["source"]), 100))
			return Object{"ok": true}, nil
		case "inquiries":
			return inquiry(s, b)
		case "reviews":
			return submitReview(s, b)
		default:
			if user == "" {
				return nil, fail("Vui lòng đăng nhập.")
			}
			return a.adminAction(s, path, b, user)
		}
	})
	if e != nil {
		errorReply(w, e)
		return
	}
	status := 200
	if contains([]string{"orders", "inquiries", "reviews"}, path) {
		status = 201
	}
	jsonReply(w, v, status)
}
func appendEvent(s State, name, source string) {
	appendRow(s, "events", Object{"name": name, "source": source, "at": nowISO()})
	a := list(s["events"])
	if len(a) > 2000 {
		s["events"] = a[len(a)-2000:]
	}
}

// Report configuration separately from salesMode. Inspecting a channel must never open the shop.
func (a *App) readiness(s State) Object {
	brand, config := obj(s["brand"]), obj(s["payments"])
	bank := str(brand["bankName"]) != "" && str(brand["bankAccount"]) != "" && str(brand["bankHolder"]) != ""
	qr := bank && match("^[0-9]{6}$", str(brand["bankBin"])) && match("^[0-9]{4,30}$", str(brand["bankAccount"]))
	matched := qr && config["accountNumber"] == brand["bankAccount"] && config["bankBin"] == brand["bankBin"] && strings.TrimSpace(str(config["gateway"])) != ""
	return Object{
		"cod": yes(obj(s["shipping"])["enabled"]), "bank": bank, "qr": qr,
		"webhook": len(a.SePaySecret) >= 32, "live": a.Mode == "live", "auto": a.AutoMatch,
		"sepay": matched && yes(config["enabled"]), "matched": matched,
		"zalo": obj(s["zaloStatus"])["state"], "notifications": yes(obj(s["notifications"])["enabled"]),
	}
}

func (a *App) storeGet(w http.ResponseWriter, r *http.Request, path string) {
	if path == "pickup-options" {
		s, e := a.DB.Update(r.Context(), true, func(s State, _ pgx.Tx) (any, error) {
			return scheduleRows(s, pickupConfig(obj(s["shipping"])), timeNow(), false), nil
		})
		if e != nil {
			errorReply(w, e)
			return
		}
		jsonReply(w, s, 200)
		return
	}
	if path == "delivery-options" {
		v, e := a.DB.Update(r.Context(), true, func(s State, _ pgx.Tx) (any, error) { return deliveryOptions(s, timeNow()), nil })
		if e != nil {
			errorReply(w, e)
			return
		}
		jsonReply(w, v, 200)
		return
	}
	s, e := a.DB.Read(r.Context())
	if e != nil {
		http.Error(w, "Database unavailable", 503)
		return
	}
	user := a.user(r)
	if path == "public" {
		jsonReply(w, publicData(s), 200)
		return
	}
	if path == "session" {
		var u any
		var roleValue any
		if role(s, user) != "" {
			u = Object{"id": user, "name": "Chủ cửa hàng", "email": a.AdminEmail}
			roleValue = role(s, user)
			if m := find(s, "team", "id", user); m != nil {
				u = Object{"id": m["login"], "name": m["name"], "email": ""}
			}
		}
		jsonReply(w, Object{"user": u, "role": roleValue, "setup": false}, 200)
		return
	}
	if user == "" {
		http.Error(w, "Unauthorized", 401)
		return
	}
	if role(s, user) == "" {
		http.Error(w, "Forbidden", 403)
		return
	}
	switch path {
	case "simulation-slots":
		if requireRole(s, user, "owner", "staff", "manager") != nil {
			http.Error(w, "Forbidden", 403)
			return
		}
		jsonReply(w, deliveryOptions(s, timeNow()), 200)
	case "admin":
		v := adminView(s, role(s, user))
		if requireRole(s, user, "owner", "staff", "manager") == nil {
			v["careOwners"] = careOwners(s)
			v["careToday"] = millDay()
		}
		if role(s, user) == "owner" {
			v["readiness"] = a.readiness(s)
		}
		jsonReply(w, v, 200)
	case "notifications":
		if role(s, user) != "owner" {
			http.Error(w, "Forbidden", 403)
			return
		}
		rows, e := a.outboxRows(r.Context(), true)
		if e != nil {
			http.Error(w, "Unavailable", 503)
			return
		}
		config := obj(s["notifications"])
		if len(config) == 0 {
			config = Object{"enabled": false, "phone": ""}
		}
		status := obj(s["zaloStatus"])
		if len(status) == 0 {
			status = Object{"state": "disconnected"}
		}
		jsonReply(w, Object{"config": config, "status": status, "failed": rows, "digest": digestView(s, timeNow())}, 200)
	case "backup":
		if role(s, user) != "owner" {
			http.Error(w, "Forbidden", 403)
			return
		}
		jsonReply(w, Object{"version": 1, "exportedAt": nowISO(), "state": clean(s, "team", "zaloStatus", "zaloDigest", "digestLog", "digestScan")}, 200)
	default:
		http.NotFound(w, r)
	}
}
func (a *App) media(w http.ResponseWriter, r *http.Request, key string) {
	if r.Method != "GET" || !match(`^[a-f0-9-]+\.(png|jpg|webp)$`, key) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, filepath.Join(a.MediaDir, key))
}
func (a *App) upload(w http.ResponseWriter, r *http.Request) {
	s, e := a.DB.Read(r.Context())
	if e != nil || requireRole(s, a.user(r), "owner", "editor", "manager", "marketing") != nil {
		http.Error(w, "Forbidden", 403)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 5500000)
	if e = r.ParseMultipartForm(5500000); e != nil {
		errorReply(w, fail("Ảnh tối đa 5MB."))
		return
	}
	defer r.MultipartForm.RemoveAll()
	f, _, e := r.FormFile("file")
	if e != nil {
		errorReply(w, e)
		return
	}
	defer f.Close()
	b, e := io.ReadAll(io.LimitReader(f, 5000001))
	if e != nil || len(b) > 5000000 {
		errorReply(w, fail("Ảnh tối đa 5MB."))
		return
	}
	ext := map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[http.DetectContentType(b)]
	if ext == "" {
		errorReply(w, fail("Chỉ nhận ảnh PNG, JPEG hoặc WebP."))
		return
	}
	key := id() + "." + ext
	if e = os.MkdirAll(a.MediaDir, 0700); e == nil {
		e = os.WriteFile(filepath.Join(a.MediaDir, key), b, 0600)
	}
	if e != nil {
		http.Error(w, "Upload failed", 503)
		return
	}
	jsonReply(w, Object{"url": "/api/store/media/" + key}, 200)
}
func (a *App) Initialize(ctx context.Context) error {
	_, e := a.DB.Update(ctx, false, func(s State, _ pgx.Tx) (any, error) {
		if s["brand"] != nil {
			return nil, nil
		}
		var seed State
		if e := json.Unmarshal(Seed, &seed); e != nil {
			return nil, e
		}
		for k, v := range seed {
			s[k] = v
		}
		s["admins"] = []Object{{"id": a.AdminUser, "email": a.AdminEmail, "role": "owner"}}
		s["notifications"] = Object{"enabled": false, "phone": ""}
		s["zaloStatus"] = Object{"state": "disconnected", "updatedAt": nowISO()}
		s["reviews"] = []Object{}
		return nil, nil
	})
	return e
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(status int) {
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}

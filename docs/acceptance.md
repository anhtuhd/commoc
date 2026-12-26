# Kiểm thử bản đầu — 23/10/2026

Đã kiểm tra trên dữ liệu local, không đặt đơn lên website Metri và không sử dụng tài khoản/ngân hàng thật.

- 8 unit tests pass: giá máy chủ; giỏ gộp SKU; vùng giao; sản phẩm báo giá; hạn/ngưỡng voucher; khóa chống trùng; hoàn tồn một lần; ngân hàng cần cấu hình; snapshot thương hiệu; ranh giới vai trò (một số assertion cùng một test).
- API integration pass: quản trị ẩn với khách; nháp/xuất bản/quay lại thương hiệu; hai request tranh tồn cuối; idempotency; giá không theo client; hủy sai luồng; tra cứu không lộ khách; giới hạn cả tra cứu thất bại; CSRF; file giả PNG bị chặn; hai request tranh lượt voucher cuối; khôi phục cấu hình giữ đơn.
- Upload WebP thực vào R2 local và đọc lại đúng số byte/content-type; trang sản phẩm không tồn tại trả HTTP 404.
- Chrome: mua ngay → checkout → gửi COD → trang mã đơn → đơn xuất hiện trong quản trị. Chỉ đơn local, không giao hàng. Admin hiển thị các trường thương hiệu, quyền chủ và đơn chờ.
- Trang chủ đo ở 360/390/768/1440px không tràn ngang, không ảnh hỏng. Ảnh chụp kiểm tra desktop, checkout mobile390 và admin mobile360. Chưa kiểm tra trên thiết bị iOS/Android vật lý hoặc mọi trình duyệt.
- TypeScript và git diff --check pass; production build pass với các thư viện đã cập nhật. npm audit sau vá báo 0 vulnerabilities tại thời điểm kiểm tra; đây không phải kiểm toán an ninh toàn diện.
- 5 ảnh WebP tổng dưới 1 MB; ảnh PNG gốc giữ ngoài thư mục deploy tại `../assets-originals`.

Giới hạn: tích hợp email/SMS/Zalo/GA4/Pixel, online payment gateway, danh sách địa giới/API vận chuyển chưa cấu hình. Kênh nhận đơn hiện là bảng quản trị tự cập nhật; chuyển khoản thủ công. Kiểm tra ngân hàng có cấu hình qua unit test, chưa giao dịch ngân hàng thật. Backup UI chỉ khôi phục cấu hình/danh mục, không rollback giao dịch hay ảnh R2.

## Nghiệm thu ngoại lệ và nhận tại quầy

Dữ liệu mô phỏng riêng cho một điểm tại 12 QA Hà Nội, một ca 10h–13h, một lượt mỗi ngày. Đây là địa chỉ giả, không dùng làm cấu hình thật.

- Thêm ngoại lệ 4 đơn và 11 hộp, đóng toàn cửa hàng hôm sau. So lịch web, POS, báo giá và mô phỏng. Xóa ngoại lệ khi số đơn vượt mức chuẩn phải bị chặn. Đóng ca không xóa đơn cũ.
- Thử đơn nhận tại quầy không phí, bảo toàn suất giao. Kiểm tồn gói cuối, lô hết hạn, tiền đến muộn, hai lần bàn giao, hủy trước và sau chuẩn bị, hàng hỏng. Đối chiếu tiền mặt và chuyển khoản riêng.
- Trước khi mở thật, xác nhận địa chỉ công khai, người trực, giờ trực, hạn mức và nhu cầu thực tế. Thử một ca tại cửa hàng, so mã đơn và điện thoại với người nhận, kiểm tiền và tồn cuối ca. Giữ tắt nếu chưa đạt. Xem hướng dẫn chi tiết trong [quy trình bán hàng](retail.md).

## V1.12 · Kiểm tra cuối ngày

- Kiểm hai mặt hàng qua ba ca. Đếm lại cùng ca, kiểm cả số dư và chênh lệch. So từng mã trong Excel với lần kiểm cuối, giữ riêng hàng thử và hao hụt.
- Kiểm khoản COD lệch, đơn giao thất bại, khách chưa nhận và đơn hoàn sau chốt. Xác minh theo ngày Việt Nam trước và sau 00 giờ. Chứng từ đổi ngày phải xuất hiện ở ca mới, bản chốt cũ phải giữ nguyên.
- Mở hai phiên cùng dữ liệu, chỉ một lần ghi được chấp nhận. Thử giao người ngoài quyền, thiếu bằng chứng và quyền kho, bếp, bán hàng. So đơn, tồn và thanh toán trước và sau.
- Xuất theo ca và người phụ trách. Mở lại tệp, kiểm mã, thời điểm, số thực thu, tổng và chuỗi giống công thức. Kho và kế toán ký xác nhận tại cửa hàng sau khi thử dữ liệu thực tế.

## V1.12.1 và V1.13 · Kiểm tra quản trị và điều hành

- Nhập số thực thu và ghi chú, lọc đến khi không còn dòng, kiểm tra không thể chốt thiếu dữ liệu. Bỏ lọc và kiểm tra lại nội dung. Khi lưu bị từ chối do dữ liệu cũ, tải lại đối chiếu và kiểm lại số tiền trước khi lưu. Xuất Excel theo ca, người phụ trách và loại việc.
- So doanh thu, số đơn, lãi với Báo cáo cùng kỳ. Thử mốc 00 giờ Việt Nam, giao năm, năm nhuận, đơn hoàn, đơn thiếu giá vốn, phí giao bằng 0 và COD cũ. Đối chiếu doanh thu theo từng ngày và theo kênh với tổng kỳ.
- Kiểm ngưỡng giảm 30% với 4 và 5 đơn kỳ trước, loại ngày chưa kết thúc. Thử màn hình 390 px, mở lại đơn từ cảnh báo và xác minh nhân viên kho không có bảng điều hành.

## V1.14

Chạy kiểm thử Go với TEST_DATABASE_URL trỏ tới PostgreSQL dùng một lần. TestDigestBridge dùng máy chủ HTTP giả, kiểm tra mất kết nối, hai tiến trình đồng thời, lỗi 503 và xác nhận gửi lại. TestDigestDay và TestDigestAlerts kiểm tra mốc giờ Việt Nam, dữ liệu thiếu, giới hạn số tin và nhóm mới. Chạy tests/retail-api.mjs trong môi trường QA không nối Zalo thật để kiểm tra phân quyền, xem trước và từ chối cấu hình cũ. Kiểm tra trên màn hình 390 px bằng tài khoản chủ, bật và tắt báo cáo, kiểm tra số nhận đơn không đổi.

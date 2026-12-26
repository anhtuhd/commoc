# Cốm Mộc Vị · V1.1 và V1.2 trên Oracle

## Trước khi nhận đơn

1. Trong **Quản trị → Tổng quan → Sẵn sàng mở bán**, kiểm tra thương hiệu, số liên hệ, ngân hàng và phí giao. Lưu nháp thương hiệu xong cần xuất bản.
2. Chọn chế độ nhận đơn. **Thử nghiệm** giữ thông báo và vẫn nhận đơn như bản cũ. **Tạm dừng** chặn báo giá và đơn web mới, giữ tra cứu, quản trị, đơn tại quầy và yêu cầu đã thành công gửi lại. **Mở bán chính thức** gỡ thông báo. Kiểm tra riêng tùy chọn cho phép giao hàng.
3. Khi cần SePay, người quản trị máy chủ chạy `sudo /opt/commoc/source/deploy/set-sepay-key.sh` trong terminal Oracle. Nhập khóa trực tiếp, tối thiểu 32 ký tự. Script lưu cấu hình cũ trong thư mục secrets và tạo lại riêng API, có thể gián đoạn ngắn. Trong **Thanh toán SePay**, kiểm tra trạng thái khóa, tài khoản, gateway và BIN khớp thương hiệu. Tạo webhook tiền vào trên SePay theo địa chỉ, kiểu xác thực và quy tắc mã hiển thị trong trang này. Chỉ bật tự xác nhận sau khi đối chiếu cấu hình hai bên.
4. Trong **Nhân sự & dữ liệu**, kết nối Zalo bằng QR, kiểm tra số nhận và hàng chờ trước khi bật gửi. Kiểm tra thủ công một giao dịch do chủ cửa hàng chủ động thực hiện trước khi dựa vào thông báo thật.

## Bán hàng và giao hàng

Trong **Bán tại quầy**, chọn khách theo tên hoặc số điện thoại 10 số, kênh bán, món và lựa chọn. Điền phí thu khách cho đơn giao, chọn lịch nếu bật. Quy tắc miễn phí web không tự thay thế phí nhập tay. Mã ưu đãi áp dụng trước khoản giảm thêm. Kiểm tra tổng tiền rồi xác nhận một lần. Tiền mặt tại quầy tạo đơn hoàn tất đã thu tiền. Chuyển khoản tạo đơn chờ đối soát. COD áp dụng khi giao. In phiếu tại màn hình kết quả hoặc mở lại trong **Đơn hàng**.

**Sản xuất** nhận đơn đã xác nhận, bắt đầu chuẩn bị rồi báo đã xong. Bán hàng chuyển sang đang giao. Nhập đơn vị và mã vận đơn để khách có thể tra cứu. Khi giao thất bại, lưu lý do, sau đó chọn giao lại hoặc hủy và xác nhận có nhập lại kho. Chỉ nhập lại khi đã nhận và hàng bán lại được. Khách không thấy lý do nội bộ. Hoàn tiền cần chủ cửa hàng ghi nhận lý do và chứng từ sau khi đã hoàn bên ngoài.

## Khách hàng và số liệu

**Khách hàng** gộp đơn theo số điện thoại. Khách mới có một lần mua, quay lại từ hai lần. VIP từ năm lần hoặc tổng mua 2 triệu đồng. Lâu chưa mua từ 60 ngày. Ghi nhận đồng ý nhận ưu đãi khi khách thực sự cho phép. Hệ thống không tự gửi quảng cáo.

**Báo cáo** lọc theo ngày tạo đơn ở Việt Nam. Tuần bắt đầu thứ Hai. Chỉ tính đơn hoàn tất đã thu tiền, loại đơn hủy và đã hoàn. Khách quay lại trong báo cáo có giao dịch đủ điều kiện trước kỳ. Kênh website dùng utm_source nếu có. Một đơn có thể vừa hủy vừa hoàn tiền.

- Lãi gộp tiền hàng bằng tiền hàng sau giảm giá trừ giá vốn.
- Lãi sau giao cộng phí thu khách rồi trừ phí giao thực tế. Hai chỉ số chưa tính chi phí vận hành và tổn thất của các đơn bị loại.
- Nhập giá vốn theo đơn vị tại **Báo cáo** trước khi bán. Giá vốn cơ sở dùng chung cho các tùy chọn, được chốt khi tạo đơn. Phí thực tế nhập trong **Đơn hàng**, tại quầy mặc định bằng 0. Dữ liệu thiếu được để trống trong Excel. Không điền giá vốn hiện tại vào đơn lịch sử.

## Tài khoản

Chủ cửa hàng tạo và khóa tài khoản, đặt lại mật khẩu hoặc đổi vai trò ở **Nhân sự & dữ liệu**. Mỗi lần lưu làm mất hiệu lực các phiên cũ của nhân viên. Dùng tài khoản riêng để lịch sử ghi đúng người.

| Vai trò | Phạm vi |
|---|---|
| Chủ cửa hàng | Tất cả chức năng, cấu hình, phân quyền, ghi nhận hoàn tiền, xuất và khôi phục |
| Quản lý | Bán hàng, đơn, kho, sản xuất, danh mục, nội dung, đánh giá, phí giao và báo cáo |
| Bán hàng | Tạo đơn, xử lý giao hàng, khách hàng và tư vấn |
| Kho | Kiểm kê số lượng, có kiểm tra phiên bản sản phẩm |
| Sản xuất | Xem món, tùy chọn, ghi chú món, lịch và cập nhật tiến độ chuẩn bị |
| Kế toán | Báo cáo, giá vốn, phí thực tế và xác nhận thu tiền |
| Marketing | Bộ sưu tập, chiến dịch, bài viết và mã ưu đãi |

## Sao lưu và phục hồi

Oracle giữ PostgreSQL và media theo timer của máy chủ. Khi chủ dữ liệu đã duyệt lưu ngoài máy chủ, trên Mac có age và hồ sơ SSH oracle-vps, chạy `bash deploy/pull-backup-macos.sh` để lấy một bản hoặc `bash deploy/install-backup-macos.sh` để cài LaunchAgent lúc đăng nhập và 04:15 theo giờ Mac. Cần máy có mạng. Tác vụ chỉ lấy bản hoàn thành gần nhất, không tự xóa bản cũ. Xem log tại `~/.local/share/commoc/backup.log` và `backup.err`.

Tệp mã hóa nằm trong `~/.local/share/commoc/backups`, khóa giải mã ở `~/.config/commoc/backup.agekey`. Bảo vệ khóa riêng và lưu bản dự phòng ở nơi an toàn tách khỏi thiết bị. Khi phục hồi, dùng age -d với khóa, giải nén trong thư mục riêng có quyền hạn chế, kiểm SHA256SUMS rồi thử pg_restore vào PostgreSQL 18 trống, kiểm tra ảnh và dữ liệu trước khi chuyển dịch vụ. Tệp gồm database.dump và media.tar.gz. Cấu hình máy chủ, khóa webhook và phiên Zalo cần quản lý riêng. Bản JSON tải từ quản trị không chứa thông tin xác thực nhân viên và chỉ phục hồi danh mục, nội dung, thương hiệu, giao hàng.

## Kiểm thử trên dữ liệu riêng

- `node --test tests/*.test.ts`, `npm run lint -- --max-warnings=0`, `npx tsc --noEmit` và build Next.js cấu hình VPS.
- `go vet ./...` và `go test -race ./...` trong backend với TEST_DATABASE_URL chỉ tới PostgreSQL thử nghiệm có thể xóa.
- Sau khi dựng môi trường QA cục bộ với dữ liệu mẫu, tài khoản chủ QA, ngân hàng giả, QA_URL=http://127.0.0.1:3401 và ADMIN_USER theo fixture, chạy tests/go-api.mjs rồi tests/retail-api.mjs bằng Node. Các kịch bản tạo dữ liệu và thay đổi cấu hình, bắt buộc dùng DB tạm.
- `bash tests/backup-macos.sh` kiểm tra mã hóa và phát hiện hỏng bằng dữ liệu giả trên Mac, không cần SSH.

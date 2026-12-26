# Cốm Mộc Vị · Vận hành đến V1.9 trên Oracle

## Trước khi nhận đơn

1. Trong **Quản trị → Tổng quan → Sẵn sàng mở bán**, kiểm tra thương hiệu, số liên hệ, ngân hàng và phí giao. Lưu nháp thương hiệu xong cần xuất bản.
2. Chọn chế độ nhận đơn. **Thử nghiệm** giữ thông báo và vẫn nhận đơn như bản cũ. **Tạm dừng** chặn báo giá và đơn web mới, giữ tra cứu, quản trị, đơn tại quầy và yêu cầu đã thành công gửi lại. **Mở bán chính thức** gỡ thông báo. Kiểm tra riêng tùy chọn cho phép giao hàng.
3. Khi cần SePay, người quản trị máy chủ chạy `sudo /opt/commoc/source/deploy/set-sepay-key.sh` trong terminal Oracle. Nhập khóa trực tiếp, tối thiểu 32 ký tự. Script lưu cấu hình cũ trong thư mục secrets và tạo lại riêng API, có thể gián đoạn ngắn. Trong **Thanh toán SePay**, kiểm tra trạng thái khóa, tài khoản, gateway và BIN khớp thương hiệu. Tạo webhook tiền vào trên SePay theo địa chỉ, kiểu xác thực và quy tắc mã hiển thị trong trang này. Chỉ bật tự xác nhận sau khi đối chiếu cấu hình hai bên.
4. Trong **Nhân sự & dữ liệu**, kết nối Zalo bằng QR, kiểm tra số nhận và hàng chờ trước khi bật gửi. Kiểm tra thủ công một giao dịch do chủ cửa hàng chủ động thực hiện trước khi dựa vào thông báo thật.

### Kiểm tra theo kênh trong V1.2.1

Chủ cửa hàng mở **Tổng quan → Sẵn sàng mở bán**. Dòng đầu cho biết chế độ hiện tại và phương thức nhận đơn web. Các nhóm bên dưới tách riêng giao hàng và COD, chuyển khoản thủ công, VietQR, webhook, đối soát tự động và thông báo Zalo. Chọn từng dòng để đến mục cấu hình. Thay đổi thông tin ngân hàng không đổi chế độ mở bán. Trạng thái đã cấu hình không chứng minh có giao dịch hay tin nhắn thật.

## Bán hàng và giao hàng

Trong **Bán tại quầy**, chọn khách theo tên hoặc số điện thoại 10 số, kênh bán, món và lựa chọn. Điền phí thu khách cho đơn giao, chọn lịch nếu bật. Quy tắc miễn phí web không tự thay thế phí nhập tay. Mã ưu đãi áp dụng trước khoản giảm thêm. Kiểm tra tổng tiền rồi xác nhận một lần. Tiền mặt tại quầy tạo đơn hoàn tất đã thu tiền. Chuyển khoản tạo đơn chờ đối soát. COD áp dụng khi giao. In phiếu tại màn hình kết quả hoặc mở lại trong **Đơn hàng**.

**Sản xuất** nhận đơn đã xác nhận, bắt đầu chuẩn bị rồi báo đã xong. Bán hàng chuyển sang đang giao. Nhập đơn vị và mã vận đơn để khách có thể tra cứu. Khi giao thất bại, lưu lý do, sau đó chọn giao lại hoặc hủy và xác nhận có nhập lại kho. Chỉ nhập lại khi đã nhận và hàng bán lại được. Khách không thấy lý do nội bộ. Hoàn tiền cần chủ cửa hàng ghi nhận lý do và chứng từ sau khi đã hoàn bên ngoài.

## Phiếu bếp theo ca trong V1.3A

1. Chủ cửa hàng, quản lý hoặc nhân viên bếp mở **Sản xuất**. Chọn ngày giao và ca. Bộ lọc dựa trên các đơn hiện có. Đơn thiếu lịch nằm ở **Chưa xếp ca**. Khi không lọc, mỗi ca vẫn có một bảng riêng. Ca có giờ bắt đầu được xếp theo giờ đã cấu hình.
2. Bảng chỉ tổng hợp đơn đã xác nhận hoặc đang chuẩn bị. Đơn chuyển khoản phải đã thu tiền. Mỗi dòng gộp các món cùng mã, tên, đơn vị, lựa chọn và ghi chú. **Chưa xong** bằng chưa làm cộng đang làm. Không cộng cột này lần nữa khi tính tổng.
3. Chọn mã đơn dưới món để tìm phiếu chi tiết. **Bắt đầu chuẩn bị** và **Báo đã chuẩn bị xong** áp dụng cho cả đơn. Đơn đã xong chuyển sang cột **Chờ giao**, rời bảng khi chuyển sang đang giao. Trang tự cập nhật mỗi 30 giây, có nút **Làm mới**.
4. Chọn **In phiếu bếp** để in các nhóm đang xem. Bản in có ngày, ca, giờ in Việt Nam, mã đơn và hướng dẫn chế biến. Mỗi ca bắt đầu trang mới. Không nhập dữ liệu liên hệ vào ghi chú món vì nội dung này được in nguyên văn.
5. Xem và in phiếu không thay đổi kho, thanh toán hay hàng đợi gửi tin. V1.3A chưa quản lý lô hoặc định mức nguyên liệu.

## Khách hàng và số liệu

**Khách hàng** gộp đơn theo số điện thoại. Khách mới có một lần mua, quay lại từ hai lần. VIP từ năm lần hoặc tổng mua 2 triệu đồng. Lâu chưa mua từ 60 ngày. Ghi nhận đồng ý nhận ưu đãi khi khách thực sự cho phép. Hệ thống không tự gửi quảng cáo.

**Báo cáo** lọc theo ngày tạo đơn ở Việt Nam. Tuần bắt đầu thứ Hai. Chỉ tính đơn hoàn tất đã thu tiền, loại đơn hủy và đã hoàn. Khách quay lại trong báo cáo có giao dịch đủ điều kiện trước kỳ. Kênh website dùng utm_source nếu có. Một đơn có thể vừa hủy vừa hoàn tiền.

- Lãi gộp tiền hàng bằng tiền hàng sau giảm giá trừ giá vốn.
- Lãi sau giao cộng phí thu khách rồi trừ phí giao thực tế. Hai chỉ số chưa tính chi phí vận hành và tổn thất của các đơn bị loại.
- Nhập giá vốn theo đơn vị tại **Báo cáo** trước khi bán. Giá vốn cơ sở dùng chung cho các tùy chọn, được chốt khi tạo đơn. Phí thực tế nhập trong **Đơn hàng**, tại quầy mặc định bằng 0. Dữ liệu thiếu được để trống trong Excel. Không điền giá vốn hiện tại vào đơn lịch sử.

### Đối chiếu chi phí trong V1.2.1

Chọn kỳ trong **Báo cáo**. Dưới các chỉ số, danh sách thiếu chi phí hiển thị từng đơn đủ điều kiện doanh thu nhưng chưa có giá vốn hoặc phí giao thực tế. **Xem đơn** chuyển đến danh sách đã lọc theo mã để bổ sung phí. Giá vốn chốt theo thời điểm tạo đơn. Dữ liệu lịch sử thiếu giá vốn không được tự điền. Phí thực tế 0 đồng được tính bình thường. Excel giữ ô chưa có dữ liệu trống, không ghi lãi khi chưa đủ chi phí.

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
- `bash tests/backup-macos.sh` cần Docker, age và Python 3 trên Mac. Bài thử dùng PostgreSQL 18 riêng không nối mạng và ảnh giả, tạo bản mã hóa rồi khôi phục sang DB trống. Kiểm tra 4 đơn có tổng 100.000 đồng, mã băm ảnh và thời gian khôi phục. Tệp bị cắt ngắn hoặc sai checksum phải bị từ chối. Bài thử không dùng SSH, không đọc dữ liệu thật và tự dọn thư mục tạm.
- Khi thử phiếu bếp, so sánh tài khoản chủ, quản lý và bếp với 3 đơn trong cùng ca gồm 3 gói chưa làm, 2 gói đang làm, 1 gói đã xong. Thêm một đơn chuyển khoản chưa thu và một đơn hủy. Kỳ vọng 5 gói chưa xong và 1 gói chờ giao. Sau khi báo xong đơn 2 gói, hai cột lần lượt là 3 và 3. Thử thêm ca khác, ngày khác, đơn chưa có lịch và bản in nhiều trang.

## V1.3B và V1.3C trên VPS

Vào Quản trị → Nguyên liệu & mẻ. Sổ dùng khóa mill trong settings PostgreSQL, cùng giao dịch với đơn và sản phẩm. Không cần khởi tạo số tồn hoặc chạy migration mới. Mỗi phiếu có một mã duy nhất toàn sổ. Nếu mất kết nối, kiểm tra lịch sử trước khi gửi lại cùng mã và nội dung.

1. Kho tạo nguyên liệu theo g, ml hoặc chiếc. Nhập một phiếu cho mỗi lô, ghi tổng vốn bằng đồng và hạn dùng. Ngày ghi nhận là ngày nhập trên hệ thống. Có thể nhập kg hoặc l, lượng quy đổi phải nguyên theo đơn vị gốc.
2. Quản lý tạo mã công thức mới mỗi khi đổi định mức hoặc tùy chọn. Chọn đúng phiên bản và số mẻ ở Dự tính, lưu để mở lại từ lịch sử. Nhu cầu cộng theo sản phẩm, bếp đối chiếu tùy chọn trên phiếu ca. Lượng còn và thiếu tính lại theo kho hiện tại. Dự tính không giữ hàng.
3. Bếp chốt lượng thực dùng, sản lượng đạt, loại bỏ và lý do. Mẻ thử cũng trừ nguyên liệu nhưng không tăng tồn bán. Tổng vốn gồm nguyên liệu và bao bì, chưa gồm nhân công và chi phí chung. Khi không có hàng đạt, toàn bộ vốn được tính vào hao hụt. Quản lý điều chỉnh lượng còn theo mã lô, ghi lý do, không sửa giá vốn đơn cũ.
4. Trước khi bật từng món, đối chiếu ba ca thử với kho. Xử lý hết đơn giữ hàng, tạm dừng nhận đơn khi kiểm kê. Chủ cửa hàng ghi các lô đầu kỳ còn hạn đúng số vật lý rồi xác nhận bật. Lô thử không chuyển tự động. Sau khi bật, web và POS dùng chung lô theo hạn giao. Hủy chỉ hoàn hàng đủ hạn, giao thất bại phải xác nhận tình trạng hàng.
5. Xem mã lô từ đơn hoặc báo cáo Excel, mở lô để xem đơn liên quan. Kho và bếp không xem giá vốn. Khi có chênh lệch sau kích hoạt, dừng bán, sao lưu, đối chiếu đơn và từng lô. Giữ phiên bản hỗ trợ sổ lô khi sửa lỗi. Không hạ về phiên bản cũ hoặc phục hồi bản sao trước các đơn mới nếu chưa đối soát.

## V1.4 · Báo giá quà tặng

1. Bật lịch giao và cấu hình sức nhận theo ca trước khi trình duyệt báo giá. Trong Tư vấn & hỗ trợ, chọn yêu cầu tư vấn hoặc báo giá rồi nhấn Lập báo giá quà tặng. Với sản phẩm chỉ nhận tư vấn, chọn các món niêm yết cấu thành hộp. Giá tính theo số lượng từng món và tùy chọn, số hộp dùng để đóng gói. Giới hạn hiện tại của POS là 99 đơn vị mỗi sản phẩm.
2. Điền quy cách, thiệp, ngày hết hiệu lực theo giờ Việt Nam, người nhận, một địa chỉ tại Hà Nội, ca giao, phí, ưu đãi và COD hoặc chuyển khoản. Kiểm tra tổng tiền rồi lưu nháp. Không giữ hàng hoặc giữ ca. Bản mới thay quyền chuyển đơn của bản trước, vẫn xem được lịch sử.
3. Chủ cửa hàng hoặc quản lý duyệt. Sau khi khách đồng ý, nhân viên xác nhận Chuyển thành đơn. Hệ thống kiểm tra lại phiên bản, hạn, giá, tồn và ca trong giao dịch đặt hàng. Nếu thay đổi, lập lại báo giá. Xem mã đơn tại báo giá và xử lý thanh toán như đơn giao thông thường. Không nhận cọc hay chia nhiều địa chỉ.
4. Tỷ lệ chuyển đổi tính theo số yêu cầu đã tạo đơn trên tổng yêu cầu có báo giá, mỗi yêu cầu tính một lần kể cả khi có nhiều phiên bản. Đây là chỉ số tạo đơn, không phải doanh thu. Các phiên bản lưu trong yêu cầu tư vấn trên PostgreSQL.

## V1.5 · Khách quay lại

Trong Khách hàng, mở lịch sử rồi chọn Đặt lại. POS sao chép món còn bán, cảnh báo giá và quy cách thay đổi, bỏ lựa chọn không còn hợp lệ. Đối chiếu cảnh báo và địa chỉ, chọn lại ca giao, ưu đãi và phương thức thanh toán. Kiểm tra tổng tiền và xác nhận trước khi tạo đơn mới. Không kế thừa trạng thái thanh toán cũ.

Tỷ lệ mua lại nhóm theo điện thoại, dùng ngày tạo của đơn hoàn tất đã thanh toán, loại đơn hoàn tiền. Chỉ tính khách đã đủ 30 ngày kể từ đơn đầu, đếm lần thứ hai trong 30 ngày đó. Danh sách chăm sóc chỉ hiển thị hồ sơ đã đồng ý liên hệ. Bỏ chọn đồng ý và lưu hồ sơ để rút khỏi danh sách. Không tự gửi tin.

## V1.5.1 · Xem thử lịch giao

Chủ cửa hàng và quản lý vào Giao hàng, thêm hoặc chỉnh ca, chọn Xem thử lịch giao. Bảng mô phỏng 7 ngày theo giờ Việt Nam, kể cả khi lịch đang tắt. Ngày ngoài khoảng nhận đơn có nhãn Chưa mở. Các đơn chưa hủy được tính theo ngày và tên ca. Đổi tên ca có thể khiến đơn cũ không khớp, cần đối chiếu trước khi lưu. Chỉ Lưu cấu hình mới áp dụng thay đổi cho khách web. Xem thử không giữ chỗ.

## V1.6A · Báo giá khi chưa có lịch

Trong Tư vấn & hỗ trợ, lập báo giá như V1.4. Để trống ca nếu chưa chốt ngày, nhập người nhận và địa chỉ dự kiến, kiểm tra tổng rồi lưu ước tính sơ bộ. Giá dựa trên món đang bán và tồn hiện tại. Không duyệt hay tạo đơn từ ước tính. Khi đã có ca, chọn Sao chép phiên bản, kiểm lại người nhận, tùy chọn, phí, ưu đãi, hạn và giá mới. Chọn ca rồi lưu nháp để duyệt. Lưu phiên bản mới sẽ thay quyền chuyển đơn của phiên bản cũ. Không thể sửa báo giá đã tạo đơn.

Chọn In / Lưu PDF trên từng phiên bản để mở bản dành cho khách. Cho phép cửa sổ in nếu trình duyệt chặn. Chọn khổ A4, đích Lưu dưới dạng PDF, kiểm tra phiên bản, nhãn sơ bộ hoặc hết hạn và tổng tiền. Bản in gồm người nhận, địa chỉ, điện thoại và thiệp. Chỉ chia sẻ với đúng người nhận. Ghi chú nội bộ và giá vốn không đưa vào bản in.

## V1.6B · Đóng gói theo ca

Trong Giao hàng, nhập giới hạn hộp quà cho từng ca nếu cần, từ 1 đến 10.000. Để trống để giữ hành vi cũ. Xem thử lịch trước khi lưu. Đơn thường chiếm một chỗ giao, đơn quà chiếm thêm số hộp đã khai báo. Báo giá chưa chuyển thành đơn không giữ chỗ. Một đơn đã hủy không chiếm sức nhận. Đơn chưa xếp ca xuất hiện riêng khi bàn giao. Không đổi tên ca đang có đơn trước khi đối chiếu.

Trong báo giá, nhập số hộp trước khi chọn ca. Nếu thiếu chỗ, chọn ca khác theo gợi ý hoặc lưu sơ bộ. Máy chủ kiểm lại khi duyệt và chuyển đơn. Nếu ca vừa đầy, lập phiên bản mới. Số hộp không nhân lại số lượng món.

Trong Đơn hàng → Đóng gói và bàn giao, chủ cửa hàng, quản lý hoặc bán hàng chọn ca và in phiếu nội bộ. Kiểm thiệp, quy cách, số món trước khi xác nhận. Xác nhận áp dụng cho đơn đã xác nhận hoặc đang chuẩn bị, chuyển khoản phải đã thanh toán. Thao tác này không chuyển trạng thái giao hàng, thanh toán hoặc trừ kho. Bếp thấy số hộp và quy cách, không thấy thiệp. Không nhập thông tin liên hệ trong quy cách hoặc ghi chú bếp.

## V1.7 · Kiểm kho và COD

- Tại Nguyên liệu & mẻ → Sổ lô, lọc nguyên liệu, lô thử, đầu kỳ hoặc chính thức và ngày hết hạn theo giờ Việt Nam. Tải lại nếu qua nửa đêm. Lô hết hạn hôm nay còn dùng trong ngày. Tách hàng quá hạn khỏi hàng được bán.
- Mở lô để xem đầu kỳ, nhập, xuất, hoàn đủ điều kiện, điều chỉnh và cuối kỳ. Mỗi kỳ nằm giữa hai lần ghi kiểm của lô đó. Lô cũ dùng số dư trước biến động đầu tiên kể từ V1.7, không dựng lại các ca trước đó. Hàng giữ cho đơn đã trừ khỏi số còn. Kiểm phần chưa giữ riêng từng lô, nhập tên ca và số lượng. Chủ, quản lý và kho được ghi kiểm. Lệch bằng số kiểm trừ số sổ. Lịch sử giữ nguyên chênh lệch, không tự điều chỉnh. Muốn sửa tồn cần phiếu điều chỉnh có lý do.
- Tại Báo cáo → Đối soát COD, chọn khoảng ngày và ca, tải bảng COD riêng. Lọc theo ngày giao dự kiến hiện tại, dùng ngày tạo theo giờ Việt Nam nếu không xếp ca. Báo cáo doanh thu cũ vẫn theo ngày tạo. Phải thu loại trừ đơn hủy, thất bại và đã hoàn tiền. Đã thu bao gồm phần chưa đối soát. Cột giao thất bại theo trạng thái hiện tại có thể trùng khoản đã thu. Không cộng chéo các cột.
- Chủ, quản lý hoặc kế toán đối chiếu từng đơn hoàn tất đã thu COD với chứng từ. Chỉ đánh dấu khớp khi tiền thực nhận bằng tổng đơn. Chênh lệch vẫn nằm trong danh sách chưa đối soát. Thao tác không cập nhật thanh toán. Đổi trạng thái thanh toán sẽ bỏ dấu khớp cũ. Chưa hỗ trợ thu một phần.
- Nếu cần quay lui sau khi bật giới hạn hộp, dừng chuyển báo giá thành đơn trước. Phiên bản cũ không kiểm hạn mức hộp hoặc ghi lịch sử biến động mới. Sao lưu và đối chiếu các giao dịch phát sinh trước khi tiếp tục sử dụng sổ.

## V1.8 · Lịch chăm sóc thủ công

Chủ cửa hàng, quản lý và bán hàng vào Khách hàng. Chỉ đánh dấu đồng ý nhận ưu đãi khi khách thực sự đồng ý. Mở hồ sơ → Thêm lịch hẹn, ghi nội dung, chọn người phụ trách còn hoạt động và ngày hẹn theo giờ Việt Nam. Lịch xếp ngày gần trước, có thể lọc theo người. Nếu nhân viên nghỉ, chọn Đổi lịch hoặc giao lại cho các việc đang mở.

Khi bấm việc trên lịch, hệ thống tải lại hồ sơ và kiểm tra đồng ý. Sau khi liên hệ thủ công, ghi kết quả đã liên hệ được, không liên hệ được hoặc hủy. Nếu cần gọi lại, tạo việc mới. Không có tin nhắn, cuộc gọi hoặc thông báo tự động. Khi khách rút đồng ý, bỏ dấu đồng ý và lưu. Máy chủ đóng việc chưa xong và ẩn lịch của khách. Phiên khác cập nhật khi tải lại hoặc trong chu kỳ làm mới 30 giây. Việc đã đóng do rút đồng ý không tự mở lại. Số liệu đơn hàng vẫn giữ nguyên.

Chỉ số mua lại sau chăm sóc dùng số điện thoại duy nhất của khách còn đồng ý, đã có đơn hoàn tất và thanh toán trước lần liên hệ thành công đầu tiên, đủ 30 ngày quan sát sau mốc đó. Tử số là số khách có đơn tạo sau mốc và trong 30 ngày tiếp theo, hiện hoàn tất và đã thanh toán. Đơn hoàn tiền không tính. Mốc liên hệ là lúc ghi kết quả. Đây là quan sát theo thời gian, không gán doanh thu cho người chăm sóc. Tỷ lệ mua lần hai chung vẫn dùng định nghĩa V1.5.

## V1.9 · Nhu cầu giao nhiều điểm

Trong Tư vấn & hỗ trợ, chọn lý do chưa chốt cho yêu cầu đã có báo giá. Bảng 30 ngày đếm theo thời điểm ghi lý do mới nhất. Một yêu cầu chỉ được tính một lần dù có nhiều phiên bản. Có thể xóa lý do. Khi tạo đơn, yêu cầu được loại khỏi thống kê này.

Mở Mô phỏng giao nhiều điểm của phiên bản mới nhất chưa tạo đơn. Tải lịch hiện tại hoặc thử ca mẫu, nhập tên gợi nhớ, số hộp, phí ước tính và ca từng điểm. Không nhập địa chỉ thật. Với 30 hộp, thử A 12 hộp phí 20.000 đồng và B 18 hộp phí 30.000 đồng. Ca mẫu sáng giới hạn 20 hộp, chuyển B sang chiều để thấy tổng phí 50.000 đồng. Hai điểm chung ca tiêu thụ hai lượt giao trong phép tính. Tổng dự kiến thay phí cũ bằng tổng phí từng điểm, giữ nguyên tiền hàng và ưu đãi của phiên bản đang xem.

Dữ liệu mô phỏng chỉ ở trình duyệt, có thể mất khi đổi tab quản trị. Lịch là ảnh chụp tại lần tải, không giữ chỗ. Chưa hỗ trợ chuyển mô phỏng thành đơn nhiều địa chỉ, chia thanh toán, thu cọc hay hoàn từng phần. Luồng chính vẫn một địa chỉ và một lần thanh toán.

## V1.9.1 · Bảo vệ lịch giao

Trong Giao hàng, chọn Xem thử lịch giao để xem số lượt và hộp còn lại theo ngày, ca và tác động của bản nháp. Đơn chưa xếp ca không chiếm chỗ. Đơn hủy trả chỗ một lần. Đơn giao thất bại vẫn giữ ca kể cả khi đã qua ngày. Không xóa, đổi tên, đổi giờ hoặc hạ hạn mức dưới lượng đã nhận khi còn đơn mở. Đơn hoàn tất vẫn tính trong ngày giao. Có thể tắt nhận lịch mới mà giữ nguyên các ca cũ.

Chủ cửa hàng và quản lý kiểm tra báo giá bị ảnh hưởng trước khi xác nhận. Báo giá không giữ chỗ. Máy chủ kiểm tra lại trong giao dịch khi lưu và khi chủ cửa hàng phục hồi danh mục. Nếu người khác đã lưu trước, ghi lại phần cần giữ rồi chọn Tải lại cấu hình để bỏ bản nháp cũ. Khi phục hồi, tải lại trang và kiểm tra bản sao trước khi thử lại.

## V1.10A · Việc trong ngày

Chủ cửa hàng và quản lý xem Tổng quan. Bán hàng xem Đơn hàng, bếp xem Sản xuất, kho xem Tồn kho, kế toán xem Báo cáo. Mở nhóm rồi chọn một dòng để kiểm tra lại dữ liệu và đi tới màn hình xử lý. Chọn Xem tất cả để bỏ bộ lọc. Giao diện làm mới dữ liệu mỗi 30 giây.

- Theo ngày Việt Nam, chỉ lấy phiên bản báo giá mới nhất chưa chuyển đơn. Một báo giá có thể vừa hết hạn hôm nay vừa chờ duyệt. Bản sơ bộ không chờ duyệt. Hẹn chỉ hiện khi còn đồng ý liên hệ.
- Bếp xem ca chưa xong đến hôm nay và đơn chưa xếp ca. Kho xem lô còn hàng đã quá hạn hoặc hết hạn hôm nay, ngày mai. Lô thử tách khỏi lô chính thức.
- COD đã thu chưa khớp dùng ngày giao hiện hành, thiếu ngày giao mới dùng ngày tạo. Không tự ghi nhận tiền, gửi nhắc hay tạo việc mới khi mở danh sách.

## V1.10B · Ngày nghỉ và hạn mức theo ca

Trong Giao hàng → Thêm ngoại lệ, chọn ngày theo giờ Việt Nam. Toàn cửa hàng đóng cả giao hàng và nhận tại quầy. Chọn riêng một ca để đóng ca hoặc bỏ chọn Đóng ca và nhập hạn mức đơn, hộp hoặc cả hai. Để trống một hạn mức để giữ mức chuẩn. Ngày nghỉ toàn cửa hàng luôn ưu tiên. Không tạo hai ngoại lệ trùng ngày và ca. Có thể lưu tối đa 120 ngoại lệ, cần dọn các ngày cũ khi không còn đơn liên quan.

Xem thử hiển thị 7 ngày kể cả ca nghỉ. Ngoại lệ không tự mở ngày nằm ngoài thời gian mở lịch hoặc bỏ qua giờ chốt. Khi đóng, cửa hàng vẫn cần xử lý các đơn đã nhận. Khi mở lại hoặc xóa ngoại lệ, máy chủ kiểm tra hạn mức mới với các đơn hiện có. Báo giá và mô phỏng không giữ chỗ.

## V1.11 · Thử một điểm nhận tại quầy

Mặc định tắt. Chủ cửa hàng hoặc quản lý vào Giao hàng → Thiết lập điểm nhận, nhập địa chỉ, giờ bắt đầu và kết thúc trong cùng ngày, số lượt mỗi ngày. Điểm nhận có một ca mỗi ngày, dùng thời gian chuẩn bị và số ngày mở lịch chung. Chỉ bật sau khi xác nhận người trực và chạy thử. Muốn tạm dừng thì bỏ chọn Mở nhận tại quầy, giữ nguyên điểm nhận cho các đơn cũ.

1. Khách chọn Nhận tại quầy, ngày và giờ. Không tính phí giao. Tồn và hạn sử dụng kiểm theo ngày lấy. Đơn không dùng lượt giao tận nơi. Bán trực tiếp POS vẫn là quy trình riêng.
2. Nhân viên xác nhận đơn. Chỉ chuẩn bị đơn chuyển khoản sau khi xác minh đã thu. Nếu tiền đến muộn, kiểm tra đối soát và tồn trước khi xử lý, không tự khôi phục đơn hủy.
3. Đối chiếu mã đơn, số điện thoại và hàng thực tế. Với tiền mặt, thu đủ tiền trước khi chọn Xác nhận bàn giao và Cập nhật đơn. Đã chuyển khoản thì không thu thêm. Hệ thống lưu người và giờ bàn giao. Báo cáo → Nhận tại quầy tổng hợp theo ngày bàn giao, tách tiền mặt và chuyển khoản khỏi COD.
4. Khách không đến lấy thì liên hệ, ghi lý do vào ghi chú và xử lý hủy thủ công nếu cần. Trước chuẩn bị, hệ thống trả tồn. Sau chuẩn bị, bắt buộc chọn có thể nhập lại hay không. Hàng hỏng không nhập lại. Chủ cửa hàng xử lý hoàn tiền thực tế rồi ghi chứng từ theo quy trình hiện có.

## V1.12 · Đối chiếu cuối ngày và bàn giao ca

Chủ cửa hàng, quản lý và kế toán vào **Báo cáo → Đối chiếu cuối ngày và bàn giao ca**. Chọn ngày theo giờ Việt Nam rồi bấm Tải lại đối chiếu. Bảng này có bộ lọc ngày riêng. Dữ liệu là ảnh chụp khi mở hoặc tải lại. Để tránh ghi đè, máy chủ tính lại từ chứng từ khi lưu. Nếu có thay đổi, giữ lại ghi chú cần dùng, tải lại và kiểm tra lần nữa.

### Cách đọc

- Ca là tên khung giao, khung nhận tại quầy hoặc tên ca nhập khi kiểm lô. Nên ghi thống nhất. Giao dịch POS không có khung giờ nằm trong Chưa xếp ca. Không suy đoán ca từ giờ bán.
- Doanh thu là giá trị đơn hoàn tất đã thanh toán theo ngày giao hiện hành, thiếu lịch thì dùng ngày tạo. Tiền mặt, chuyển khoản và COD theo ngày thu, nếu chứng từ cũ thiếu thời điểm thu thì dùng ngày tạo. Thu ròng bằng tổng ba nguồn thu trừ hoàn tiền theo ngày hoàn. Ngày thu và ngày giao có thể khác nhau.
- COD chưa khớp theo ngày giao đến hết ngày chọn, gồm cả khoản còn treo từ trước. Không cộng khoản này vào tổng thu lần nữa. Một đơn chỉ có một dòng, kể cả khi giao thất bại và có tiền cần kiểm. Mở đơn để xem nguồn, đối soát COD tại chức năng gốc.
- Kiểm kho lấy lần kiểm cuối của từng lô trong mỗi ngày và ca. Lệch bằng kiểm thực tế trừ số sổ lúc kiểm. Lô thử được ghi riêng. Hao hụt là lượng loại bỏ khi ghi mẻ. Không cộng số lượng khác đơn vị với nhau. Mở lô để xem lịch sử kiểm và phiếu gốc.
- Các đơn còn mở, giao thất bại, chờ khách lấy, COD chưa khớp và lần kiểm lệch cũ chưa ghi xử lý vẫn hiện. Đây là trạng thái hiện hành. Xem bản chốt để biết tình trạng tại thời điểm đã bàn giao.

### Quy trình cuối ca

1. Chọn ca hoặc cả ngày. Mở từng dòng cần kiểm, chọn Theo dõi, giao người phụ trách và ghi lý do. Khi đánh dấu đã xử lý phải nhập mã chứng từ hoặc bằng chứng dạng văn bản. Thao tác này không sửa tồn, thanh toán hay trạng thái đơn. Khoản COD vẫn hiện khi chưa khớp ở nguồn.
2. Chọn ca và người theo dõi để tải Excel theo phạm vi. Bỏ bộ lọc người trước khi chốt. Nhập riêng tiền thực thu trước hoàn theo ba phương thức, kể cả khi bằng 0. Chọn người nhận và ghi nội dung bàn giao.
3. Chọn Chốt và bàn giao. Lịch sử giữ từng phiên bản cùng người ghi, người nhận, thời điểm, số thực thu và chênh lệch. Bản chốt là biên bản, không khóa việc bán hàng. Không cộng chồng bản ngày, bản ca hoặc nhiều phiên bản của cùng ca.
4. Vào Lịch sử bàn giao để tải Excel gốc. Nếu đơn đổi lịch hoặc hoàn sau chốt, kiểm tra chứng từ hiện tại rồi lập bản bổ sung có lý do nếu cần. Xem Lịch sử xử lý để truy lại từng lần phân công.

Sao lưu PostgreSQL bao gồm các bản chốt. Phục hồi danh mục từ JSON không thay thế lịch sử đối chiếu.

## V1.12.1 · Tìm chứng từ và giữ bản nháp

Trong Báo cáo → Đối chiếu cuối ngày và bàn giao ca, chọn ngày, ca, người theo dõi và loại việc. Ô tìm kiếm hỗ trợ mã đơn, mã lô, mã hàng, tên người theo dõi và bằng chứng. Tệp Excel xuất theo tập đang hiển thị. Chọn Bỏ lọc trong ca trước khi chốt để thấy toàn bộ chứng từ của ca.

Khi nhập thực thu, nhìn số sổ và mức chênh lệch ngay dưới từng phương thức. Nếu đổi bộ lọc, hệ thống giữ riêng nội dung nhập theo ngày, ca và việc trong bộ nhớ của màn hình. Chọn lại cùng phạm vi để tiếp tục. Nếu phiên khác vừa ghi, bấm Tải lại đối chiếu, kiểm tra lại chứng từ và số sổ mới trước khi lưu. Việc đã biến mất do thay đổi ở nguồn sẽ không thể lưu tiếp. Chọn Bỏ bản nháp này để xóa nội dung đang nhập. Rời màn hình, tải lại trang hoặc đăng xuất sẽ mất các bản nháp chưa lưu. Không lưu nháp vào trình duyệt lâu dài.

## V1.13 · Điều hành kinh doanh

Chủ cửa hàng và quản lý mở Tổng quan → Điều hành kinh doanh. Mặc định hiển thị 7 ngày, có thể chuyển sang hôm nay hoặc 30 ngày. Các kỳ đều gồm hôm nay theo giờ Việt Nam. Bấm cột ngày hoặc kênh để xem các mã đơn, chọn một mã để mở Đơn hàng. Mở báo cáo cùng kỳ chuyển đúng khoảng ngày sang Báo cáo. Dữ liệu cập nhật theo chu kỳ làm mới quản trị hiện có.

- Dashboard dùng ngày tạo đơn và trạng thái hiện tại như Báo cáo bán hàng. Doanh thu là tổng tiền đơn hoàn tất đã thanh toán, đã tính giảm giá và phí giao khách trả. Giá trị trung bình bằng doanh thu chia số đơn này. Đơn đã hoàn tiền không đóng góp vào doanh thu.
- Lãi bằng doanh thu trừ giá vốn và phí giao thực tế của các đơn đó. Chưa trừ tiền thuê, lương và chi phí vận hành khác. Thiếu một trong hai khoản chi phí thì lãi của phạm vi liên quan hiện chưa đủ dữ liệu. Chi phí bằng 0 được tính là đã ghi.
- Tỷ lệ thay đổi so với số ngày liền trước chỉ tính khi mốc trước dương. Kỳ hiện tại đang chạy nên có thể chưa đủ một ngày cuối. Báo cáo chốt ca dùng ngày giao và thời điểm thu, hoàn thực tế nên có thể khác dashboard.
- Cảnh báo giảm doanh thu dùng 7 ngày đã kết thúc so với 7 ngày liền trước, độc lập với kỳ đang chọn. Ngưỡng ban đầu là giảm từ 30% và kỳ trước có ít nhất 5 đơn hoàn tất đã thu. Đây là tín hiệu kiểm tra, không phải kết luận nguyên nhân.
- Đơn lỗ, thiếu chi phí, hoàn tiền và giao thất bại lọc theo nhóm đơn tạo trong kỳ. COD chưa đối soát tính đến hôm nay theo ngày giao hoặc ngày tạo khi thiếu lịch. Một đơn có thể xuất hiện trong nhiều nhóm. Cảnh báo chỉ hiển thị tại chỗ, không gửi tin và không sửa chứng từ.

## V1.14 · Báo cáo Zalo cho quản lý

Chủ cửa hàng mở **Nhân sự & dữ liệu → Báo cáo Zalo cho quản lý**. Kiểm tra phiên Zalo, xem trước, nhập số quản lý riêng rồi chọn lịch và xác nhận. Cả hai lịch mặc định tắt. Ngắt phiên bằng nút Ngắt kết nối cũng tắt hai lịch. Số nhận đơn và công tắc gửi đơn độc lập.

- Giờ Việt Nam, mặc định 21:00. Bật sau giờ hẹn bắt đầu ngày mai. Nếu mất kết nối, tiến trình chờ kết nối lại trong ngày. Không gửi bù ngày cũ. Đổi số không gửi lại báo cáo đã xử lý hôm nay.
- Báo cáo lấy đơn tạo hôm nay đã hoàn tất và đã thu, trừ giá vốn và phí giao thực tế nếu đủ dữ liệu. Dòng tiền dùng sổ chốt ca theo thời điểm thu và hoàn. Hai tổng có thể khác nhau. Xem trước và gửi không chốt ca, không sửa đơn, không gửi thông tin khách.
- Từ 08:00 đến trước 22:00, gom cảnh báo theo nhóm, mỗi nhóm tối đa một lần tự động mỗi ngày. Gồm lỗ, thiếu chi phí, giao thất bại, hoàn tiền, COD chưa khớp, lệch kiểm kho chưa xử lý và doanh thu giảm ít nhất 30% giữa hai kỳ 7 ngày trọn vẹn (kỳ trước tối thiểu 5 đơn hợp lệ). Báo cáo ngày vẫn tổng hợp các vấn đề đang tồn tại.
- Lưu 100 bản ghi trong PostgreSQL, hiển thị 15 gần nhất. Trạng thái tiếp nhận không xác nhận đã đọc. Nếu mất phản hồi, kiểm tra với người nhận trước khi gửi lại trong ngày với cùng cấu hình. Đổi cấu hình hủy yêu cầu đang chờ, không thu hồi tin đã chuyển cho Zalo. Bản xuất JSON không chứa lịch và nhật ký quản lý.

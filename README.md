# Lịch gia đình

Web app (PWA) chạy trên iPhone và Android, không qua App Store hay CH Play. Người nhà không phải tạo tài khoản.

## Tính năng

- Lịch dương kèm âm lịch Việt Nam, ngày lễ
- Sự kiện lặp lại theo tuần, tháng, năm, cả theo âm lịch (ngày giỗ, mùng 1, rằm)
- Sự kiện mặc định **cả nhà cùng thấy**; bỏ chọn thì chỉ lưu trên máy người tạo
- Mở được khi mất mạng
- Nhắc lịch khi app đang mở; nút **Thêm vào lịch điện thoại** (file `.ics`) để được nhắc cả khi đã đóng app

## Cài đặt (người quản lý làm một lần)

### 1. Đưa app lên mạng bằng GitHub Pages

Với gói GitHub Free, Pages chỉ dùng được cho repo **public**. Khi đó ai cũng xem được mã nguồn, nhưng không xem được lịch của gia đình vì dữ liệu không nằm trong repo. Đừng đưa mã gia đình, đường dẫn Apps Script hay link mời vào repo.

1. Settings → General → Danger Zone → Change visibility → Public (bỏ qua nếu bạn có GitHub Pro).
2. Settings → Pages → Source: *Deploy from a branch* → `main`, thư mục `/ (root)` → Save.
3. Đợi vài phút, app ở địa chỉ `https://<tên-tài-khoản>.github.io/family-calendar/`.

### 2. Tạo nơi lưu lịch chung bằng Google Sheet (dùng tài khoản Google đang có)

1. Tạo một Google Sheet mới. **Không chia sẻ** Sheet này cho ai.
2. Extensions → Apps Script. Xóa nội dung có sẵn, dán toàn bộ [`server/Code.gs`](server/Code.gs), rồi Save.
3. Project Settings → Script Properties → thêm `FAMILY_CODE`, giá trị là một chuỗi dài khó đoán (từ 16 ký tự).
4. Deploy → New deployment → loại **Web app** → *Execute as*: **Me**, *Who has access*: **Anyone** → Deploy.
5. Google sẽ hỏi cấp quyền cho script của chính bạn. Nếu hiện cảnh báo "unverified app", chọn Advanced để tiếp tục.
6. Sao chép đường dẫn Web app (kết thúc bằng `/exec`).

"Anyone" nghĩa là app gọi được đường dẫn mà không cần đăng nhập Google. Script vẫn từ chối mọi yêu cầu không đúng mã gia đình.

### 3. Mời người nhà

1. Mở app → Cài đặt → **Thiết lập lần đầu** → nhập đường dẫn và mã → **Lưu và đồng bộ**.
2. Bấm **Sao chép link mời**, gửi riêng cho người trong nhà.

## Cài trên điện thoại

1. iPhone: mở địa chỉ app bằng **Safari** → Chia sẻ → Thêm vào MH chính. Android: mở bằng **Chrome** → ⋮ → Thêm vào màn hình chính.
2. Mở app từ màn hình chính → Cài đặt → nhập tên, dán link mời → **Tham gia**.

## Giới hạn và quyền riêng tư

- Không có tài khoản, nên **ai có link mời đều xem, sửa, xóa được** sự kiện chung. Nếu lộ link, đổi `FAMILY_CODE` rồi gửi link mới.
- Sự kiện riêng tư không được gửi đi và không được sao lưu: xóa app hoặc xóa dữ liệu trình duyệt là mất.
- Đổi một sự kiện từ chung sang riêng thì nó biến mất khỏi máy người khác sau lần đồng bộ kế tiếp. Lịch sử phiên bản của Google Sheet vẫn có thể còn bản cũ.
- Hai người sửa cùng một sự kiện thì bản sửa sau cùng được giữ.
- File `.ics` đã thêm vào lịch điện thoại không tự cập nhật khi sự kiện đổi.

## Phát triển

```bash
npm test    # kiểm tra âm lịch, lặp lại, đồng bộ
npm start   # chạy thử ở http://localhost:8080
```

Không có thư viện ngoài, không cần bước build. Âm lịch tính theo thuật toán công bố của Hồ Ngọc Đức.

# ANHDEPZAI GETKEY VIP

Bộ khung dự án gồm giao diện Galaxy và backend Cloudflare Worker. KEY có thời hạn 7 ngày. KEY chỉ được cấp sau khi webhook xác thực có chữ ký hợp lệ được gửi đến backend.

## Tệp
- `index.html`: giao diện Galaxy, tương thích điện thoại.
- `worker.js`: API bắt đầu xác thực, nhận webhook, cấp KEY một lần và kiểm tra KEY.
- `wrangler.toml`: cấu hình Cloudflare Worker.

## 1. Chuẩn bị Cloudflare
Cần tài khoản Cloudflare và Node.js/npm.

```bash
npm install -g wrangler
wrangler login
wrangler kv namespace create KEYS
```

Sao chép ID namespace được trả về vào `wrangler.toml`, thay `YOUR_KV_NAMESPACE_ID`.

Đặt URL xác thực (link do nhà cung cấp cấp):
```bash
wrangler secret put VERIFY_URL
```
Đặt bí mật webhook:
```bash
wrangler secret put VERIFY_SECRET
```
`VERIFY_SECRET` phải là chuỗi ngẫu nhiên dài và chỉ lưu ở backend/provider, không đưa vào HTML hoặc GitHub.

Triển khai:
```bash
wrangler deploy
```

## 2. Kết nối nhà cung cấp xác thực link
Nhà cung cấp phải hỗ trợ quy trình tương đương:
1. Nhận tham số `flow` trên URL xác thực và lưu mã phiên này.
2. Khi xác thực thành công, gửi POST đến `https://YOUR-WORKER.workers.dev/api/provider-callback`.
3. Body JSON phải gồm `flowId`, `verified: true`, `timestamp` (Unix milliseconds).
4. Header `X-Verify-Signature` là HMAC-SHA256 của **nguyên văn body gửi đi**, dùng `VERIFY_SECRET`.
5. Sau khi webhook thành công, chuyển người dùng về URL `return` đã nhận, thêm `?flow=FLOW_ID`.

Ví dụ body:
```json
{"flowId":"FLOW_ID","verified":true,"timestamp":1790000000000}
```

**Quan trọng:** không phải mọi dịch vụ rút gọn link đều có webhook/chữ ký. Nếu nhà cung cấp bạn chọn không hỗ trợ callback đáng tin cậy (hoặc API xác minh chính thức tương đương), chưa thể dùng dịch vụ đó để xác minh tự động an toàn. Cần viết adapter theo tài liệu API chính thức của nhà cung cấp; không được đánh dấu xác thực chỉ dựa vào việc người dùng quay lại website.

## 3. Kết nối frontend với Worker
Trong `index.html`, thay:
```js
const API_URL = "https://YOUR-WORKER.workers.dev/api";
```
bằng URL Worker thật + `/api`.

Đưa `index.html` lên GitHub Pages. Worker và Pages khác domain thì nên thay CORS `*` trong `worker.js` bằng đúng domain Pages của bạn.

## 4. API
- `GET /api/health`: kiểm tra dịch vụ.
- `GET /api/start`: tạo phiên xác thực 15 phút và trả về URL xác thực.
- `POST /api/provider-callback`: webhook có chữ ký từ nhà cung cấp.
- `POST /api/claim` với `{"flowId":"..."}`: nhận KEY sau xác thực; mỗi phiên chỉ nhận một lần.
- `POST /api/check` với `{"key":"ADZ-VIP-..."}`: kiểm tra KEY còn hạn.

KEY được lưu dưới dạng SHA-256, không lưu KEY thô trong KV. KEY tự hết hạn sau 7 ngày. Đây là bộ khung tích hợp: cần hoàn thành cấu hình Cloudflare và adapter của nhà cung cấp xác thực trước khi vận hành công khai.

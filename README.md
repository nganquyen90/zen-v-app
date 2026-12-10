# Zen-V

Ứng dụng giúp học sinh 10–17 tuổi giảm căng thẳng, điều hoà cảm xúc, lấy lại năng lượng và cân bằng cuộc sống. Mỗi ngày chỉ cần 2 phút: check-in cảm xúc → bài thư giãn ngắn → (tuỳ chọn) nhật ký → khu vườn lớn lên.

- **App**: React + Vite, đóng gói mobile bằng Capacitor (`android/`, `ios/`).
- **Backend**: Firebase Auth, Firestore, Cloud Functions (`functions/`), Hosting (trang phụ huynh đồng ý).
- **Tài liệu sản phẩm**: PRD v2.0 (`docs/PRD_ZenV_20261210.docx`).

## Tính năng

| Tab | Nội dung |
|---|---|
| Trang chủ | Check-in cảm xúc → gợi ý bài phù hợp; thở 30 giây (4-4-4-4); học 25/nghỉ 5; góc trước giờ ngủ (thở 4-7-8, âm thanh tự tắt); âm thanh thiên nhiên tạo ngay trong app (chạy offline) |
| Trợ lý | Trò chuyện với AI (20 tin/ngày), dòng "Mình là AI", nhắc nghỉ sau 15 phút |
| Nhật ký | Viết + phản hồi AI, biểu đồ cảm xúc 7 ngày, khoá mã PIN |
| Thư giãn | Khu vườn thói quen (không bao giờ héo) + trò chơi "Góc nhỏ ngăn nắp" 3 màn, không tính giờ |
| Cộng đồng | Đom đóm ẩn danh, AI kiểm duyệt, báo cáo (3 báo cáo → tự ẩn) |
| Phụ huynh | Xu hướng cảm xúc 7 ngày của con (không bao giờ có nội dung con viết), bật/tắt cảnh báo |
| Admin | Thống kê, người dùng (chia trang), hàng đợi bị báo cáo, nhật ký thao tác |

## An toàn

- **Phát hiện nguy cơ 2 lớp** (`functions/src/safety.js`, `functions/src/ai.js`): cụm từ tiếng Việt (có/không dấu) và tiếng Anh, cộng với đánh giá của model. Chạy **trước** khi trừ lượt, nên hết lượt vẫn được hỗ trợ. Phát hiện → app tự mở thẻ gọi người thân / 111 / 115.
- **Phụ huynh đồng ý**: dưới 16 tuổi (hằng `CONSENT_AGE`, chờ pháp chế xác nhận) cần bố/mẹ đồng ý qua email trước khi dùng AI và cộng đồng. Server kiểm tra lại ở mọi hàm AI.
- Gemini **chỉ** được gọi trong Cloud Functions; app không chứa API key. Giới hạn lượt dùng đếm ở server (`usage/{uid}`).
- Quyền admin là custom claim `admin: true`. Mọi thao tác admin được ghi vào `adminLogs`.
- Quy tắc truy cập dữ liệu: `firestore.rules`.

## Chạy local

```bash
npm install
npm run dev
```

## Triển khai (lần đầu)

```bash
npm install -g firebase-tools
firebase login
cd functions && npm install && cd ..

# 1. Gemini API key (chỉ nằm ở server)
firebase functions:secrets:set GEMINI_API_KEY

# 2. Gửi email cho phụ huynh: cài extension "Trigger Email from Firestore",
#    chọn collection "mail" và cấu hình SMTP (ví dụ Gmail/SendGrid).
firebase ext:install firebase/firestore-send-email

# 3. Build trang web (trang phụ huynh bấm đồng ý) và deploy toàn bộ
npm run build
firebase deploy --only functions,firestore,hosting
```

Địa chỉ web mặc định trong email là `https://zen-v-project.web.app`. Nếu dùng tên miền khác, đặt tham số `APP_URL` khi deploy functions.

Cấp quyền admin cho một tài khoản (chạy trên máy bạn):

```bash
gcloud auth application-default login
cd functions && npm run set-admin -- email@cua-ban.com
```

Người được cấp quyền cần đăng xuất rồi đăng nhập lại.

## Build mobile

```bash
npm run build
npx cap sync
```

Thư mục web đã build (`android/app/src/main/assets/public`, `ios/App/App/public`) được tạo khi chạy `cap sync` và không commit vào git.

- **Nhắc nhở hằng ngày** dùng `@capacitor/local-notifications`, chỉ có trên app điện thoại.
- **Đăng nhập Google** hiện chỉ có trên bản web. Bản Android/iOS cần thêm plugin đăng nhập native (ví dụ `@capacitor-firebase/authentication`).

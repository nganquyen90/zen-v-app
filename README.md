# Zen-V

Ứng dụng chăm sóc sức khoẻ tinh thần cho học sinh, sinh viên: trò chuyện với AI, nhật ký cảm xúc, trò chơi thư giãn và "Khu vườn đom đóm" cộng đồng.

- **App**: React + Vite, đóng gói mobile bằng Capacitor (`android/`, `ios/`).
- **Backend**: Firebase Auth, Firestore, Cloud Functions (`functions/`).

## Kiến trúc bảo mật

- Gemini **chỉ** được gọi trong Cloud Functions (`functions/index.js`). App không chứa API key.
- Giới hạn lượt dùng mỗi ngày (chat 20, đom đóm 3, nhật ký 20) được đếm ở server, trong `usage/{uid}`.
- Bài đăng đom đóm được AI kiểm duyệt rồi mới được server ghi vào Firestore. Client không ghi trực tiếp.
- Quyền admin là custom claim `admin: true`, không phải một field người dùng sửa được.
- Quy tắc truy cập dữ liệu nằm trong `firestore.rules`.

## Chạy local

```bash
npm install
npm run dev
```

## Triển khai backend (lần đầu)

```bash
npm install -g firebase-tools
firebase login
cd functions && npm install && cd ..
firebase functions:secrets:set GEMINI_API_KEY      # dán Gemini API key
firebase deploy --only functions,firestore
```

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

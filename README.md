# Tủ Gia Đình (PWA + Google Sheets / Drive Backup)

Web app / PWA nhẹ, giao diện **sky blue blend light pink (kiểu marble)**, tối ưu cho cả máy cũ **Vivo 1906 (Android 9)** và máy mới **Vivo V2507 (Android 15)**.

## Tính năng chính
- **7 tủ khởi tạo sẵn** (tự thêm/sửa/xóa/đổi thứ tự và đổi icon nhiều emoji trong tab **Cấu hình**):
  - 🧊 Tủ lạnh (ngăn đá)
  - 🥬 🍎 🥛 Tủ lạnh (ngăn mát)
  - 🧂 Tủ bếp
  - 🧴 Tủ mỹ phẩm
  - 💊 Tủ thuốc
  - 📦 Tủ hồ sơ lưu
  - 📝 Tủ tài liệu đang dùng
- **Khóa 3 chữ số** riêng cho từng tủ (bật/tắt & đặt mã trong tab **Cấu hình**).
- **Quản lý món đồ & lô hàng**: Tên, hình ảnh (tự nén nhẹ trước khi lưu), emoji, số lượng, đơn giá, hạn sử dụng (tùy chọn cho tủ hồ sơ/tài liệu), **Ngày mở nắp + hạn PAO** cho mỹ phẩm & thuốc.
- **Cảnh báo thông minh**: Số nhỏ (badge) hiện trực tiếp trên từng tủ + tab **Cảnh báo** tổng hợp.
- **Cùng món khác HSD (FEFO)**: Nhắc ngay khi nhập thêm lô khác ngày hết hạn và tự xếp lô cận date lên đầu để dùng trước.
- **Dùng hết tự biến mất**: Bấm `−` về `0` sẽ cất khỏi tủ, ghi vào Lịch sử, kèm nút **Hoàn tác** nếu bấm nhầm.
- **Đọc chữ bao bì & HSD thông minh (dùng chung 2 chế độ)**:
  - **Dùng ngay (chưa cần thao tác Google):** Chụp bằng Google Lens / Camera Vivo → copy chữ → dán vào nút **🔎 Đọc HSD** → app tự đề xuất **Tên vật phẩm**, **Tủ bếp**, **Nhóm con (`Đồ ăn nhanh`)** và **Hạn sử dụng**.
  - **Drive OCR tự động (Phương án 2 qua `Code.gs`):** Bật dịch vụ **Drive API** trong Apps Script để chụp ảnh trực tiếp trong app (miễn phí, nhẹ máy cho Vivo 1906, file Doc tạm tự xóa sau khi đọc xong).
- **Nhóm con (Submenu) tùy biến** trong tab **Cấu hình** (có sẵn `Đồ ăn nhanh`, `Gia vị & Nước chấm`, `Chăm sóc da`, `Thuốc thông dụng`...).
- **Sao lưu & Đồng bộ Hybrid**:
  - Dùng ngay **Local (`IndexedDB`)** không cần cấu hình + nhắc sao lưu cuối ngày (Chia sẻ thẳng lên Google Drive hoặc tải JSON).
  - Gắn **`gas/Code.gs`** để **đồng bộ 2 máy Vivo** qua Google Sheets + **tự động backup Drive lúc 23:00 mỗi tối** ngay trên máy chủ Google.

## Cấu trúc dự án
```text
tu-gia-dinh/
├── index.html          # Khung giao diện PWA
├── manifest.json       # Thông tin cài đặt PWA trên Android
├── sw.js               # Service Worker cache offline
├── css/styles.css      # Giao diện marble xanh da trời pha hồng phấn
├── js/
│   ├── utils.js        # Xử lý ngày, HSD, PAO, nén ảnh
│   ├── defaults.js     # 7 tủ mặc định, danh mục, nhóm con & dữ liệu mẫu
│   ├── ocr-parser.js   # Bộ phân tích chữ bao bì / HSD & gợi ý Tủ/Nhóm con
│   ├── storage-idb.js  # Tầng lưu trữ IndexedDB (offline-first)
│   ├── storage-gas.js  # Tầng đồng bộ Google Apps Script (API)
│   └── app.js          # Toàn bộ logic ứng dụng
├── icons/              # Icon PWA (SVG + PNG 192/512)
└── gas/Code.gs         # Mã nguồn Google Apps Script & auto backup Drive
```

## Cách cài lên điện thoại Vivo 1906 & Vivo V2507
1. Đưa thư mục `tu-gia-dinh` lên **GitHub Pages**, **Cloudflare Pages** hoặc **Netlify** (miễn phí, có HTTPS để PWA hoạt động đầy đủ).
2. Trên **Vivo 1906** và **Vivo V2507**, mở link bằng **Google Chrome** *(không dùng trình duyệt mặc định cũ của máy)*.
3. Bấm menu **⋮** → **Thêm vào màn hình chính / Cài đặt ứng dụng**.

## Cách gắn Google Sheets + Tự động backup Drive cuối ngày (5 phút)
1. Tạo 1 file **Google Sheets** mới.
2. Vào **Tiện ích mở rộng → Apps Script**.
3. Dán toàn bộ nội dung file `gas/Code.gs` vào `Code.gs` (có thể đặt `SECRET_TOKEN` nếu muốn thêm mật khẩu gia đình) → **Lưu**.
4. *(Tùy chọn bật OCR chụp ảnh — Phương án 2)* Ở cột trái Apps Script bấm **Dịch vụ (+)** → chọn **Drive API** → **Thêm (Add)**.
5. Chọn **Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web**:
   - Thực thi dưới dạng: **Tôi**
   - Ai có quyền truy cập: **Bất kỳ ai**
   - Sao chép URL `https://script.google.com/macros/s/.../exec`.
6. Trong Apps Script, chọn hàm `setupDailyBackupTrigger` và bấm **Chạy (Run)** 1 lần (cấp quyền Drive/Sheets) để Google tự tạo bản sao lưu JSON trong thư mục `TuGiaDinh_Backup` trên Drive mỗi tối ~23:00 (tự giữ 30 bản gần nhất).
7. Mở app **Tủ Gia Đình → tab Cấu hình → dán URL Web App** → bấm **Lưu & Kiểm tra** → **Đẩy lên Sheets** lần đầu, sau đó bật **Tự đồng bộ ngầm**.

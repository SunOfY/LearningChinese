# LearningChinese Studio — giao diện và TOCFL (2026-11-29)

## Cài đặt
- Giải nén ZIP, sao lưu repository đang chạy, rồi chép nội dung thư mục LearningChinese-main vào repository (giữ nguyên thư mục .git nếu có). Commit và push lên GitHub Pages như trước.
- Chạy thử trên máy bằng `python -m http.server 8000` tại thư mục chứa index.html; mở http://localhost:8000. Không mở trực tiếp bằng file:// vì app tải JSON.
- Nếu PWA hiển thị bản cũ, đóng rồi mở lại hoặc tải lại trang; cache đã được đổi tên. Không cần xóa localStorage (sẽ mất tiến độ).

## Thay đổi
- Dashboard mặc định, sidebar desktop, menu responsive tablet/điện thoại, hệ màu navy/jade/gold, thẻ học, SVG icon và theme chung áp dụng vào các màn hình cũ. Thiết kế riêng, không sao chép DragonTest.
- Giữ các tệp dữ liệu cũ, cấu hình Supabase, logic học tập, lưu tiến độ và các module đọc, bộ thủ, ôn giữa kỳ, English, TOEIC, quiz. Thay đổi app.js chỉ để thêm bản dịch dashboard/menu, thương hiệu, sự kiện điều hướng; thêm premium.css, premium.js, tocfl-exam.js, data/tocfl-practice.json; cập nhật index.html, manifest và service worker.
- TOCFL: Novice / Band A / Band B / Band C, tổng cộng 48 câu tự biên soạn (24 đọc, 24 nghe); đáp án, giải thích tiếng Việt, ôn lại câu sai, thống kê theo kết quả mới nhất từng câu. Dữ liệu câu hỏi có ID ổn định, mức độ chỉ mang tính ước lượng. Đây không phải đề thi chuẩn hóa, CAT hay dự đoán điểm chứng chỉ. TTS phụ thuộc giọng tiếng Trung cài sẵn trên thiết bị; ưu tiên zh-TW, không có giọng sẽ hiện hướng dẫn. Mục TOCFL mới hiện dùng giao diện tiếng Việt; thống kê mới lưu localStorage độc lập, chưa đồng bộ cloud hoặc backup cũ.
- 10 liên kết chính thức SC-TOP gồm ngân hàng đề, đề theo bộ, mô phỏng trực tuyến, từ vựng, tài liệu học, sách đề xuất, nói, CAT, hướng dẫn thao tác và lịch thi. Đề mẫu thuộc quyền SC-TOP và chỉ dùng học tập, không dùng thương mại: https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1?pressBtn=%28%E9%A1%8C%E5%BA%AB%29 (2.460 câu, cập nhật tháng 9/2026). Không đóng gói lại tài liệu có bản quyền chưa xác minh quyền phân phối. Các liên kết cần mạng.

## Kiểm thử
- Node syntax check: app.js, premium.js, tocfl-exam.js, sw.js.
- Chromium headless, DOM/CSS thật, dữ liệu JSON local được giả lập qua fetch, storage giả lập (môi trường chặn điều hướng localhost): dashboard, điều hướng 10 tab còn lại, Band A đọc 6 câu (5 đúng/1 sai), xem kết quả, ôn câu sai, thư viện 10 link, đổi tiếng Việt/Anh của dashboard, kiểm tra tràn ngang tại 390 px. Không có pageerror trong luồng kiểm thử này.
- Chưa kiểm thử end-to-end trên web triển khai thật, Supabase/auth, service worker thật, thiết bị iOS/iPadOS vật lý, dịch vụ AI, giọng nghe thực tế hoặc toàn bộ chức năng cũ. Hình xem trước được chụp từ Chromium với dữ liệu local giả lập.
- Trang DragonTest /home không truy cập được bằng công cụ web ở thời điểm thực hiện; thiết kế dùng cảm hứng chung từ sản phẩm EdTech hiện đại, không tuyên bố đối chiếu từng chi tiết giao diện.

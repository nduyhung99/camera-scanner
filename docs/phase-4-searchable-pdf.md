# Giai đoạn 4 · PDF có thể tìm kiếm

## Kế hoạch

1. **Chọn cách xuất PDF.** Trong luồng xuất PDF Android, thêm tuỳ chọn **PDF có thể tìm kiếm**. Người dùng chọn trang và sắp xếp thứ tự trước khi lưu hoặc chia sẻ. Mặc định xuất PDF ảnh.
2. **Chuẩn bị lớp chữ.** Dùng kết quả OCR đã lưu của từng trang. Trang chưa được nhận dạng chạy OCR trên thiết bị khi xuất. Kết quả mới được dùng lại trong phiên xuất. Nếu OCR gặp lỗi, màn hình chỉ rõ trang để người dùng thử lại, bỏ trang khỏi danh sách hoặc chọn xuất PDF ảnh.
3. **Ghi PDF và kiểm tra.** Giữ ảnh JPEG trên mỗi trang và thêm lớp chữ ẩn bằng phông Noto Sans nhúng, có hỗ trợ tiếng Việt. Lớp chữ dùng thứ tự dòng của OCR để tìm và sao chép. Vị trí bôi chọn chữ chỉ xấp xỉ vì thư viện OCR hiện lưu văn bản theo trang. Trang trắng vẫn được giữ trong PDF nhiều trang.

## Nghiệm thu

- Tạo tài liệu có ít nhất hai ảnh với từ khoá tiếng Việt khác nhau. Nhận dạng sẵn một trang rồi vào **Xuất → PDF**. Đổi thứ tự và bỏ chọn một trang. Bật **PDF có thể tìm kiếm**, lưu hoặc chia sẻ rồi kiểm tra bằng trình đọc PDF.
- Tìm một cụm từ có dấu, sao chép và dán để kiểm tra Unicode. Kiểm tra cả ảnh ngang, ảnh dọc, trang trắng và trang có văn bản xuống dòng.
- So sánh với bản PDF ảnh xuất từ cùng danh sách. Hình ảnh, số trang và thứ tự phải giống nhau. Bản tìm kiếm có lớp chữ cho các trang nhận dạng được.
- Nếu OCR một trang gặp lỗi, bản PDF chờ người dùng xử lý trang đó. Khi không tìm thấy chữ ở bất kỳ trang đã chọn nào, có thể tắt tùy chọn tìm kiếm để tạo PDF ảnh.

## Phạm vi

Giai đoạn này áp dụng cho luồng PDF hiện có trên Android. Căn vùng chọn chữ theo vị trí từng từ cần dữ liệu toạ độ từ OCR. Hỗ trợ PDF trên iOS cần luồng xuất và lưu PDF riêng.

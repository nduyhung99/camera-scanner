# Giai đoạn 4 · PDF có thể tìm kiếm

## Kế hoạch

1. **Chọn cách xuất PDF.** Trong luồng xuất PDF Android, thêm tuỳ chọn **PDF có thể tìm kiếm**. Người dùng chọn trang và sắp xếp thứ tự trước khi lưu hoặc chia sẻ. Mặc định xuất PDF ảnh.
2. **Chuẩn bị lớp chữ.** Chạy OCR trên ảnh được đưa vào PDF để lấy tọa độ từng từ. Kết quả lưu trong thư viện chỉ có văn bản. Với trang đã dùng Tesseract, luồng xuất lấy tọa độ bằng Tesseract. Các trang còn lại ưu tiên ML Kit. Tọa độ được dùng lại trong phiên xuất. Nếu OCR gặp lỗi, màn hình chỉ rõ trang để người dùng thử lại, bỏ trang khỏi danh sách hoặc chọn xuất PDF ảnh.
3. **Ghi PDF và kiểm tra.** Giữ ảnh JPEG trên mỗi trang và thêm lớp chữ ẩn bằng phông Noto Sans nhúng, có hỗ trợ tiếng Việt. Chuyển tọa độ từng từ từ ảnh đã chỉnh hướng theo EXIF sang vị trí trên trang PDF. Trang trắng vẫn được giữ trong PDF nhiều trang.

## Nghiệm thu

- Tạo tài liệu có ít nhất hai ảnh với từ khoá tiếng Việt khác nhau. Nhận dạng sẵn một trang rồi vào **Xuất → PDF**. Đổi thứ tự và bỏ chọn một trang. Bật **PDF có thể tìm kiếm**, lưu hoặc chia sẻ rồi kiểm tra bằng trình đọc PDF.
- Tìm một cụm từ có dấu, sao chép và dán để kiểm tra Unicode. Tìm từ nằm ở góc dưới bên phải để kiểm tra vùng tô sáng khớp với ảnh. Kiểm tra cả ảnh xoay, ảnh lật theo EXIF và trang trắng.
- So sánh với bản PDF ảnh xuất từ cùng danh sách. Hình ảnh, số trang và thứ tự phải giống nhau. Bản tìm kiếm có lớp chữ cho các trang nhận dạng được.
- Nếu OCR một trang gặp lỗi, bản PDF chờ người dùng xử lý trang đó. Khi không tìm thấy chữ ở bất kỳ trang đã chọn nào, có thể tắt tùy chọn tìm kiếm để tạo PDF ảnh.

## Phạm vi

Giai đoạn này áp dụng cho luồng PDF hiện có trên Android. Có thể xuất lại từ tài liệu đã lưu để cập nhật lớp chữ trong PDF cũ. Vùng chọn chữ phụ thuộc vào tọa độ do OCR và cách hiển thị của trình đọc PDF.

[Giai đoạn 5 mở rộng luồng PDF sang iOS](phase-5-ios-pdf.md).

# Giai đoạn 3 · Nhận dạng chữ ngoại tuyến

## Kế hoạch

1. **Nhận dạng trên thiết bị.** Trên Android, nhận dạng một trang cho chọn Google ML Kit hoặc Tesseract. Khi nhận dạng hàng loạt, ứng dụng dùng mô hình Latin đóng gói của ML Kit và chuyển sang Tesseract ngoại tuyến nếu ML Kit gặp lỗi. Trên iOS dùng Vision ở chế độ chính xác và ưu tiên tiếng Việt khi hệ điều hành có hỗ trợ.
2. **Xem, sao chép và lưu.** Nhận dạng một trang hoặc toàn bộ các trang chưa xử lý. Hiển thị văn bản theo từng trang để đọc hoặc sao chép. Lưu kết quả trong SQLite theo mã trang để đổi thứ tự trang vẫn giữ đúng văn bản, và xóa trang sẽ xóa kết quả tương ứng.
3. **Tìm theo nội dung.** Tìm từ tab **Tài liệu** theo tên hoặc văn bản đã nhận dạng. Hỗ trợ truy vấn tiếng Việt có dấu và không dấu, kể cả cụm từ qua chỗ xuống dòng trong một trang.

## Nghiệm thu

- Mở một tài liệu có chữ Việt in rõ, bật chế độ máy bay và chọn **Nhận dạng chữ**. Thử nhận dạng một trang, sao chép kết quả rồi nhận dạng các trang còn lại.
- Trên Android, chọn **Nhận dạng trang** rồi chọn **Google ML Kit**. Kiểm tra dòng **Nhận dạng bằng Google ML Kit**, sau đó chọn **Nhận dạng lại trang → Tesseract** và kiểm tra tên bộ nhận dạng đã đổi. Kết quả đã lưu của trang vẫn có thể đọc được nếu lần nhận dạng lại thất bại.
- Dùng một trang trắng và một trang tay viết để kiểm tra trạng thái không tìm thấy chữ hoặc độ chính xác thấp. Thử nhận dạng lại một trang.
- Thoát ứng dụng và mở lại. Tìm bằng cụm từ chỉ xuất hiện trong nội dung, thử tìm có dấu và không dấu.
- Đổi thứ tự trang và xác nhận văn bản vẫn đi theo đúng ảnh. Xóa một trang rồi kiểm tra nội dung của trang đó không còn xuất hiện khi tìm kiếm.
- Cài bản cập nhật đè lên phiên bản 0.4 có tài liệu đã lưu. Kiểm tra tài liệu cũ vẫn mở được, sau đó nhận dạng thêm.

Giai đoạn này lưu kết quả OCR trong thư viện của ứng dụng. [Giai đoạn 4 bổ sung PDF có thể tìm kiếm](phase-4-searchable-pdf.md).

Nếu nhận dạng thất bại, kiểm tra mã hiện ở trang lỗi. `OCR-IMAGE` là lỗi đọc ảnh. `OCR-MLKIT-BRIDGE`, `OCR-MLKIT-INIT` và `OCR-MLKIT-PROCESS` lần lượt cho biết lỗi khi gọi mô-đun Android, khi lấy bộ nhận dạng và khi xử lý ảnh. Mã cũng có thể kèm trạng thái do ML Kit trả về. `OCR-SAVE` là đã có văn bản nhưng lưu chưa thành công. Với lỗi lưu, có thể sao chép văn bản hoặc bấm **Thử lưu văn bản** khi vẫn ở màn nhận dạng.

Bộ dự phòng Android dùng Tesseract4Android 4.9.0 và mô hình tiếng Việt, tiếng Anh từ [tessdata_fast 4.1.0](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0). Giấy phép của mô hình được đóng gói cùng tài sản. Mã `OCR-FALLBACK` hoặc `OCR-FALLBACK-LINKAGE` nghĩa là bộ dự phòng cũng gặp lỗi.

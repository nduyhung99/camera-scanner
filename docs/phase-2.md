# Giai đoạn 2 · Thư viện tài liệu trên thiết bị

1. **Lưu bản quét.** Sao chép ảnh JPEG đã xử lý vào vùng lưu trữ riêng của ứng dụng. Lưu tên, danh sách trang có thứ tự và thời điểm cập nhật bằng SQLite. Một lần lưu thành công chỉ hiển thị tài liệu khi tất cả ảnh đã được sao chép.
2. **Tìm và mở lại.** Thêm tab **Tài liệu** với ảnh bìa, tên, số trang và ngày cập nhật. Tìm theo tên, có thể nhập tiếng Việt có dấu hoặc không dấu. Sắp xếp tài liệu theo lần cập nhật gần nhất.
3. **Chỉnh sửa và xuất lại.** Đổi tên tài liệu, quét thêm trang, đưa trang lên hoặc xuống, xóa trang và xóa cả tài liệu. Dùng thứ tự hiện tại để xuất JPG hoặc PDF trên nền tảng đã hỗ trợ.
4. **Kiểm tra ngoại tuyến và khôi phục.** Kiểm tra mở lại tài liệu sau khi đóng ứng dụng. Thử hủy thao tác quét, sao chép bị lỗi, lưu lại và xóa. Khi khởi động lại, ứng dụng dọn các ảnh không còn bản ghi sau lần lưu gián đoạn.

## Tiêu chí nghiệm thu

- Quét ba trang, đặt tên và lưu. Thoát hẳn ứng dụng, mở lại và tìm tên trong tab **Tài liệu** khi đang ngoại tuyến.
- Đổi thứ tự trang, thoát và mở lại. Bản PDF trên Android và danh sách chọn ảnh JPG phải dùng đúng thứ tự đã lưu.
- Thêm một trang bằng trình quét, đổi tên rồi xóa một trang. Không thể xóa trang cuối bằng thao tác xóa trang. Dùng **Xóa tài liệu** khi muốn xóa cả bản.
- Hủy quét hoặc gặp lỗi khi lưu thêm trang cần giữ nguyên các trang đã lưu. Lỗi khi lưu lần đầu cần giữ bản quét đang xem để thử lại.

Tài liệu nằm trong bộ nhớ riêng của ứng dụng. Chức năng xuất JPG/PDF tạo bản sao để lưu hoặc chia sẻ bên ngoài ứng dụng. Đồng bộ đám mây và OCR nằm sau giai đoạn này.

# Giai đoạn 9 · Đồng bộ Google Drive trên Android

Trong **Cài đặt → Đồng bộ Google Drive**, chọn **Kết nối Google Drive**, cấp quyền rồi chọn **Đồng bộ ngay**. Trên thiết bị thứ hai, dùng cùng tài khoản và chạy đồng bộ. Ngắt kết nối trong ứng dụng sẽ tạm dừng việc sử dụng liên kết. Camera Scanner dùng một tài khoản tại mỗi lần đồng bộ.

## Đổi tài khoản Google

- Mở **Cài đặt → Đồng bộ Google Drive**. Nút **Kết nối Google Drive** dùng luồng cấp quyền của Google. Google có thể dùng lại tài khoản và quyền đã cấp. Để mở danh sách tài khoản trên thiết bị theo yêu cầu, bấm **Chọn tài khoản Google** khi chưa kết nối hoặc **Đổi tài khoản Google** khi đang kết nối.
- Kiểm tra email hiển thị rồi bấm **Đồng bộ ngay**. Mỗi tài khoản có vùng dữ liệu Drive và thời điểm đồng bộ gần nhất riêng. Thư viện trên điện thoại dùng chung giữa các tài khoản. Lần đầu đồng bộ với một tài khoản khác sẽ gửi các tài liệu đã lưu trên máy sang tài khoản đó.
- Đổi tài khoản giữ nguyên tài liệu trên điện thoại. Nếu hủy chọn tài khoản hoặc cấp quyền thất bại, kết nối trước đó vẫn được giữ.

## Cấu hình OAuth cho bản APK

1. Trong Google Cloud Console, chọn một dự án dùng chung cho các thiết bị và bật **Google Drive API**.
2. Cấu hình Google Auth Platform và thêm phạm vi `https://www.googleapis.com/auth/drive.appdata`. Nếu ứng dụng ở chế độ thử nghiệm, thêm tài khoản sẽ đăng nhập ở mục **Test users**.
3. Tạo OAuth client loại **Android**, điền package `com.nduyhung99.camerascanner` và SHA-1 của chứng chỉ ký APK thực tế. Có thể lấy dấu vân tay bằng `apksigner verify --print-certs camera-scanner.apk`. Nếu dùng cả APK debug và APK ký để phát hành, tạo một Android OAuth client cho mỗi dấu vân tay trong cùng dự án Google Cloud.
4. Cài bản APK tương ứng trên thiết bị Android có Google Play Services. Google Play Services cấp access token sau khi người dùng đồng ý. Ứng dụng chỉ giữ token trong bộ nhớ cho thao tác đang chạy.

## Kết nối dừng sau khi chọn tài khoản

Từ phiên bản 0.11.1, màn hình đồng bộ hiển thị mã khi Google ngừng cấp quyền hoặc Drive trả lỗi.

- **DRIVE-AUTH-NO-RESULT**, **DRIVE-AUTH-16**, **DRIVE-AUTH-12501**. Thử lại và hoàn tất hộp thoại cấp quyền. Nếu chỉ chọn tài khoản rồi hộp thoại tự đóng, kiểm tra lại OAuth client Android, chứng chỉ ký APK và danh sách **Test users** theo hướng dẫn ở trên.
- **DRIVE-AUTH-10**, **DRIVE-AUTH-12500**. Đối chiếu chính xác SHA-1 của tệp APK đang cài với OAuth client Android. Bản APK thử nghiệm và bản APK ký để phát hành có thể dùng chữ ký khác nhau.
- **DRIVE-API-403**. Bật Google Drive API trong cùng dự án đã tạo OAuth client.
- **DRIVE-SCOPE-403** hoặc **DRIVE-AUTH-NO-TOKEN**. Kiểm tra phạm vi `drive.appdata` trong Google Auth Platform và hoàn tất cấp quyền cho đúng tài khoản.

## Dữ liệu và xung đột

- Drive lưu phiên bản tài liệu và thư mục trong vùng riêng `appDataFolder`. Ảnh, thứ tự trang, OCR, nhãn, yêu thích và cả thư mục trống được đồng bộ. Ứng dụng vẫn dùng được ngoại tuyến.
- Một tài liệu thay đổi được gửi dưới dạng một phiên bản đầy đủ của tài liệu đó. Tài liệu giữ nguyên được bỏ qua. Lịch sử phiên bản hiện vẫn chiếm dung lượng Drive.
- Hai bản sửa cùng nguồn được giữ thành hai tài liệu. Khi hai máy đổi tên cùng một thư mục, một tên được chọn nhất quán từ các phiên bản trên Drive. Hai thư mục được tạo độc lập có tên trùng nhau sẽ có hậu tố phân biệt trên máy nhận.
- **Gỡ khỏi thiết bị này** ẩn tài liệu trên thiết bị đang dùng và giữ ảnh trên máy để khôi phục ngay. Trạng thái này chỉ có hiệu lực trên thiết bị. Sau lần đồng bộ đầu tiên với phiên bản 0.13.0, tài liệu từng xóa cục bộ trên bản cũ vẫn còn trên Drive sẽ xuất hiện trong **Đã gỡ khỏi thiết bị**.
- **Xóa trên mọi thiết bị** chuyển tài liệu đã đồng bộ vào Thùng rác của tài khoản đang hiển thị. Khi từng thiết bị chạy đồng bộ, nó sẽ nhận trạng thái Thùng rác. Với tài liệu chưa từng đồng bộ, thao tác chuyển tài liệu vào Thùng rác trên máy.
- Trong **Tài liệu → Thùng rác**, chọn **Khôi phục** bên cạnh tài liệu. Nếu tài liệu nằm trong Thùng rác của tài khoản Drive, đồng bộ sẽ gửi trạng thái khôi phục sang các máy khác. Tính năng này yêu cầu phiên bản 0.13.0 trở lên trên các máy. Ảnh và các phiên bản của tài liệu trong Thùng rác tiếp tục được giữ. Số cạnh nút **Thùng rác** bao gồm cả tài liệu đã gỡ khỏi thiết bị.
- Mỗi tệp phiên bản được kiểm tra tính toàn vẹn trước khi cập nhật thư viện. Nếu mạng ngắt, mục đã hoàn tất được giữ lại và lần thử tiếp theo tiếp tục từ trạng thái đã lưu. Đồng bộ chỉ chạy khi người dùng bấm nút.

## Nghiệm thu trên thiết bị

- Kết nối tài khoản A, đồng bộ, rồi đổi sang B. Kiểm tra thời điểm đồng bộ theo từng tài khoản. Hủy khi đổi và kiểm tra tài khoản đang kết nối vẫn được giữ. Đổi lại A và xác nhận đồng bộ tiếp tục từ trạng thái cũ.

- Kết nối và đồng bộ hai máy Android có cùng tài khoản. Xác nhận thư mục trống, tài liệu nhiều trang, ảnh gốc và OCR đều hiển thị đầy đủ.
- Ngắt mạng khi đang đồng bộ, mở lại ứng dụng, kết nối mạng và đồng bộ lại. Xác nhận không tạo bản trùng do thử lại.
- Sửa cùng một tài liệu trên hai máy đang ngoại tuyến. Đồng bộ cả hai và kiểm tra hai bản đều xuất hiện.
- Gỡ một tài liệu khỏi một máy. Kiểm tra máy còn lại vẫn thấy tài liệu. Khôi phục tài liệu từ mục **Đã gỡ khỏi thiết bị**.
- Xóa một tài liệu đã đồng bộ trên mọi thiết bị. Chạy đồng bộ ở cả hai máy rồi kiểm tra tài liệu nằm trong Thùng rác. Khôi phục và đồng bộ ở cả hai máy để xác nhận tài liệu hiển thị lại.

## Làm mới thư viện

Sau khi đồng bộ, ứng dụng tự đọc lại tài liệu, thư mục và Thùng rác. Bạn cũng có thể kéo xuống từ đầu danh sách **Tài liệu** để đọc lại dữ liệu trên máy. Thao tác này cập nhật màn hình. Để trao đổi dữ liệu với Drive, dùng **Đồng bộ ngay** trong **Cài đặt**.

## Thao tác hàng loạt trong thư viện

Nhấn giữ một tài liệu để vào chế độ chọn nhiều, sau đó chạm các tài liệu khác. Bạn có thể xóa các tài liệu đã chọn hoặc nhận dạng chữ cho các trang chưa có OCR. Kết quả từng trang được lưu ngay khi hoàn tất. Nếu có trang lỗi, chạy lại để thử các trang còn thiếu. Dùng biểu tượng ngôi sao ngay trên hàng tài liệu để bật hoặc tắt yêu thích.

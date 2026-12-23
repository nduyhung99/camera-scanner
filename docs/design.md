# Thiết kế Camera Scanner

## Điều hướng

- **Quét** là màn chính. Trên Android, **Quét tài liệu** mở Google ML Kit và **Chụp bằng camera** mở camera tùy chỉnh. Sau khi quét, **Thêm trang** cho chọn một trong hai cách chụp.
- **Tài liệu** chứa các bản quét đã lưu. Có thể lọc theo thư mục, nhãn và mục yêu thích cùng lúc với tìm theo tên hoặc nội dung đã nhận dạng. Mở tài liệu để phân loại, quản lý trang, nhận dạng chữ và xuất lại.
- **Thông tin** chứa phiên bản, liên kết mã nguồn và bản cài đặt. Các tab dùng chung thanh điều hướng.
- **Cài đặt** lưu ngôn ngữ Tiếng Việt hoặc English, chế độ sáng, tối hoặc theo hệ thống. Màu nhấn được chọn độc lập với chế độ hiển thị. Có thể chọn từ bảng màu, kéo chọn hoặc nhập mã HEX và lưu tối đa bốn màu có tên. Màu chữ tự thích ứng với nền đang dùng. Trên Android, cài đặt cũng lưu chế độ mặc định của camera tùy chỉnh. Google ML Kit quản lý chế độ chụp trong màn quét của Google.
- Mỗi bước chỉnh ảnh chiếm một màn hình với một việc chính. Luồng camera tích hợp Android đi qua **Cắt tài liệu** → **Làm rõ trang** → **Bản quét**. Vùng ảnh và camera dùng nền tối để thấy mép trang và các điểm kéo.
- **Xuất tài liệu** mở từ bản quét. **Ảnh JPG** mặc định chọn từng ảnh. Bật **Chọn nhiều** để đánh dấu nhiều trang, chọn tất cả hoặc lưu tất cả. Sau khi lưu, thông báo tự biến mất. Mỗi lượt lưu tạo bản mới. Android lưu ở `DCIM/Camera Scanner`, iOS lưu vào thư viện Ảnh. **PDF** chọn sẵn tất cả trang, cho bỏ chọn và đổi thứ tự trước khi lưu hoặc chia sẻ. Trên iOS, PDF lưu qua ứng dụng Tệp.

## Thành phần dùng chung

| Thành phần | Cách dùng |
| --- | --- |
| `ScreenHeader` | Tiêu đề nêu việc đang làm. Chỉ thêm dòng phụ khi cần hướng dẫn, số trang hoặc trạng thái. |
| `ActionButton` | Dùng màu nhấn cho thao tác chính và màu nhấn nhạt cho thao tác phụ. Dùng nhãn tiếng Việt bắt đầu bằng động từ. Có trạng thái đang xử lý và vô hiệu hóa để tránh thao tác trùng. |
| `AppTabs` | Dùng cho các màn cấp cao. Giữ cả biểu tượng và nhãn, thể hiện tab đang chọn bằng nền màu nhấn nhạt. |
| `ui.card` | Nhóm thông tin hoặc thao tác có liên quan. Dùng một lớp thẻ ở mỗi cấp nội dung. |
| `ui.footer` | Giữ nút xác nhận trong tầm tay. Đặt trạng thái lỗi cạnh nội dung hoặc nút liên quan. |

Màu chủ đạo **#235AEF** dành cho thao tác và trạng thái được chọn. Nền ứng dụng **#F3F6FC**, thẻ **#FFFFFF**, chữ chính **#16223C** và khung xem trước **#111726**. Dùng khoảng cách từ `space`, bo góc từ `radius` và cỡ chữ từ `type` trong [theme.ts](../src/theme.ts). Các nút thao tác có vùng chạm tối thiểu 48 dp. Trạng thái được chọn có nhãn, viền hoặc nền rõ ràng và trạng thái trợ năng.

Khi thêm OCR, quản lý tài liệu hoặc định dạng xuất, đặt thao tác cạnh đúng đối tượng. Ví dụ OCR của một trang đi cùng công cụ của trang đó. Giữ các bước chỉnh sửa trong luồng hiện tại và dành tab cho các màn có mục đích riêng.

## Biểu tượng

Icon dùng tờ giấy gấp góc bên trong bốn dấu căn khung. Nền xanh dương liên kết với nút chính trong ứng dụng. Bản đầy đủ dùng cho iOS và icon thông thường. Bản Android adaptive dùng nét trắng và xanh nhạt trên lớp trong suốt để trình khởi chạy áp dụng mặt nạ.

Biểu tượng trong màn **Quét** dùng màu nhấn hiện tại, kể cả màu tự chọn. Mục **Cài đặt → Biểu tượng ứng dụng** điều khiển riêng biểu tượng chính trên Android và iOS, với tám màu xanh dương, xanh ngọc, tím, hồng, xanh da trời, xanh rừng, cam san hô và xanh chanh. Một số trình khởi chạy Android có thể mất một lúc cập nhật hoặc yêu cầu ghim lại lối tắt.

Trên Android 8 trở lên, mục **Lối tắt màu tùy chọn** cho phép nhập HEX và xem trước biểu tượng để ghim thêm một lối tắt mở Camera Scanner nếu trình khởi chạy hỗ trợ. Sau khi ghim, lần đổi màu tiếp theo cập nhật chính lối tắt đó.

| Tệp | Dùng ở đâu |
| --- | --- |
| [icon.svg](../assets/icon.svg) | Tệp nguồn để cập nhật hình và màu. |
| [icon.png](../assets/icon.png) | Icon 1024×1024 nền đục. |
| [adaptive-icon.png](../assets/adaptive-icon.png) | Lớp tiền cảnh 1024×1024 có nền trong suốt cho Android. |

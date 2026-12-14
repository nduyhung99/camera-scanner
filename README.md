# Camera Scanner

Prototype React Native và TypeScript cho Android và iOS. Trên Android, **Quét tài liệu** mở Google ML Kit Document Scanner và **Chụp bằng camera** mở camera tùy chỉnh. Chọn một trong hai khi **Thêm trang**. Trên iOS, nút này mở VisionKit. Sau khi xác nhận, ứng dụng hiển thị ảnh JPEG từng trang theo thứ tự SDK trả về. Hủy hoặc gặp lỗi khi quét sẽ giữ bản xem trước hiện tại. Ảnh được xem trực tiếp từ URI do SDK trả về và màn hình xem trước dùng dữ liệu của phiên đang mở. Chọn **Lưu tài liệu** để giữ bản quét trong thư viện ngoại tuyến.

[Thiết kế giao diện và biểu tượng](docs/design.md) · [Kế hoạch thư viện](docs/phase-2.md) · [Kế hoạch và kiểm tra OCR](docs/phase-3-ocr.md)

## Chạy trên máy thật để phát triển

Dùng Node.js 24 và chạy `npm ci`. Dùng bản build native. Android mở ML Kit qua module Kotlin trong thư mục `modules/document-scanner`. iOS mở VisionKit qua plugin React Native.

| Thiết bị | Lệnh | Điều kiện |
| --- | --- | --- |
| Android | `npm run android -- --device` | Android SDK, USB debugging và điện thoại có Google Play Services. |
| iPhone | `npm run ios -- --device` | macOS, Xcode và team ký ứng dụng cho iPhone trong Xcode. |

## Tạo file cài qua GitHub Actions

Trong ứng dụng, mở **Thông tin** để xem phiên bản, mở trang GitHub Actions, tải APK công khai hoặc sao chép liên kết tải.

| Workflow | Lựa chọn | Kết quả |
| --- | --- | --- |
| [Build Android installer](https://github.com/nduyhung99/camera-scanner/actions/workflows/build-android.yml) | `github-test-apk` | APK thử nghiệm có sẵn gói JavaScript. Tải ZIP trong **Artifacts**, giải nén và mở APK trên điện thoại. Cách này dùng khóa debug và chạy độc lập với EAS. |
| [Build Android installer](https://github.com/nduyhung99/camera-scanner/actions/workflows/build-android.yml) | `eas-local` | APK đã ký trên runner GitHub bằng khóa lưu ở Expo. Dùng `EXPO_TOKEN` và không dùng lượt build Android trên Expo Cloud. |
| [Build Android installer](https://github.com/nduyhung99/camera-scanner/actions/workflows/build-android.yml) | `eas` | APK đã ký dùng hồ sơ `android-install`. Bật `publish_apk` để cập nhật bản công khai ở GitHub Releases. |
| [Build iOS installer](https://github.com/nduyhung99/camera-scanner/actions/workflows/build-ios.yml) | `ios-install` | IPA cài nội bộ qua liên kết EAS trên iPhone có UDID đã đăng ký và nằm trong provisioning profile. |
| **Build iOS installer** | `ios-testflight` | IPA đã ký để gửi lên App Store Connect. Người thử cài qua TestFlight sau khi bản dựng được Apple xử lý. |

Để tự phát hành APK từ GitHub, mở **Build Android installer → Run workflow**, chọn nhánh và phương thức `eas-local`, bật **publish_apk** rồi chạy. Sau khi job **publish** thành công, nút **Tải APK đã phát hành** trong ứng dụng và các liên kết dưới đây đều mở bản APK mới. APK công khai có sau lượt phát hành đầu tiên.

[Tải APK](https://github.com/nduyhung99/camera-scanner/releases/download/android-apk/camera-scanner.apk) · [Trang phát hành APK](https://github.com/nduyhung99/camera-scanner/releases/tag/android-apk)

APK thử nghiệm và APK EAS có thể dùng hai khóa ký khác nhau. Khi chuyển giữa hai nguồn cài, Android có thể yêu cầu gỡ bản đang cài trước.

### Thiết lập EAS một lần

1. Đăng nhập bằng `npx eas-cli@27.11.0 login`. Chạy `npx eas-cli@27.11.0 init`, tạo hoặc liên kết dự án EAS dành riêng cho Camera Scanner, rồi commit thay đổi `app.json` có mã dự án.
2. Nếu cài nội bộ iOS, đăng ký thiết bị bằng `npx eas-cli@27.11.0 device:create`. iOS cần tài khoản Apple Developer và thông tin ký cho bundle ID `com.nduyhung99.camerascanner`.
3. Chạy lệnh build tương tác cho mỗi hồ sơ dùng lần đầu để thiết lập khóa ký.

   ```sh
   npx eas-cli@27.11.0 build --platform android --profile android-install
   npx eas-cli@27.11.0 build --platform ios --profile ios-install
   npx eas-cli@27.11.0 build --platform ios --profile ios-testflight
   ```

4. Lưu Expo access token vào GitHub Actions secret `EXPO_TOKEN` của repo này. Chọn workflow và bấm **Run workflow**. Link tải và trang cài EAS sẽ ở **Summary**.
5. Nếu dùng TestFlight, gửi bản dựng bằng `npx eas-cli@27.11.0 submit --platform ios --id <build-id>`.

Để hiện nút **Mở bản cài iOS** trong ứng dụng, đặt `EXPO_PUBLIC_IOS_INSTALL_URL` thành liên kết HTTPS có thể chia sẻ trước khi build, chẳng hạn liên kết cài EAS hoặc lời mời TestFlight. Với EAS cloud, đặt biến trong môi trường EAS của hồ sơ build.

[APK qua EAS](https://docs.expo.dev/build-reference/apk/) · [Cài nội bộ qua EAS](https://docs.expo.dev/build/internal-distribution/)

## Kiểm thử giai đoạn 1

1. Trên mỗi máy, quét ba trang có số đánh dấu. Chụp lệch một trang, chỉnh lại viền ngay trong màn hình quét rồi xác nhận.
2. Kiểm tra số lượng, thứ tự và khả năng đọc ảnh ở màn hình xem lại. Bấm quét lại rồi hủy và kiểm tra bản trước còn hiển thị. Mở trình quét một lần nữa ngay sau khi hủy để kiểm tra ứng dụng có thể bắt đầu phiên mới.
3. Thử với chế độ máy bay sau lần quét đầu. Trên Android, lần đầu có thể cần mạng để Google Play Services tải thành phần quét. Ghi lại đời máy, phiên bản hệ điều hành và kết quả từng lượt.
4. Trên Android, mở **Chụp bằng camera** hoặc chọn **Camera tùy chỉnh** khi thêm trang. Đưa giấy vào khung hình, quan sát viền trực tiếp, rồi thử **Chỉnh khung** để kéo góc và **Bắt viền** để nhận diện lại. Chỉnh khung một lần nữa, chụp và kiểm tra các góc đã đặt xuất hiện trong màn **Cắt tài liệu**. Nếu thẻ nằm trong bao màu, thử chuyển giữa **Thẻ bên trong** và **Khung ngoài** khi ứng dụng nhận diện được cả hai mép. Bấm **Dùng trang này** để mở màn chỉnh ảnh. Vuốt dải ảnh thu nhỏ để so sánh **Gốc**, **Tăng độ rõ**, **Tăng cường**, **Làm sáng**, **Khử bóng**, **Thang xám** và **Trắng đen**. Chọn bộ lọc rồi xác nhận để thêm ảnh đã xử lý vào bản quét. Thử thêm trang và hủy để xác nhận bản xem trước vẫn còn.

   Trong **Cài đặt → Camera tùy chỉnh**, chọn **Chụp tự động** và mở lại camera. Giữ trọn tài liệu trong khung và đứng yên khoảng một giây để tự chụp. Thử di chuyển tài liệu, che một góc hoặc bật **Chỉnh khung** để kiểm tra camera chờ. Chế độ **Tự chụp** dùng nút chụp. Với Google ML Kit, chọn chế độ trực tiếp trong màn quét của Google.

5. Ở màn hình xem lại, chọn **Xuất → Ảnh JPG**, chọn một trang hoặc bật **Chọn nhiều** để đánh dấu các trang cần lưu. Kiểm tra thông báo thành công tự biến mất, tên JPG có tiền tố **Camera Scanner** và tên tài liệu nếu có. Trên Android, kiểm tra thư mục `DCIM/Camera Scanner`. Thử lưu lại cùng trang để kiểm tra có bản sao mới. Trên Android, chọn **Xuất → PDF**, thử bỏ chọn và đổi thứ tự trang bằng hai nút mũi tên, đặt tên tệp rồi chọn **Lưu vào thiết bị** hoặc **Chia sẻ PDF**. Mở tệp để kiểm tra thứ tự và hướng của các trang.

Trên Android, chế độ **Tăng độ rõ** giảm bóng cục bộ và tự bù sáng nếu nền tài liệu còn tối. Hãy thử trên một trang đủ sáng và một trang có bóng để so sánh với **Gốc**.

`npm run typecheck` và `npm run lint` kiểm tra mã TypeScript. Bản quét đã lưu có thể đổi thứ tự trang trong tab **Tài liệu**. Mở **Nhận dạng chữ** trong một tài liệu đã lưu để nhận dạng ngoại tuyến, sao chép hoặc tìm lại văn bản trong thư viện.

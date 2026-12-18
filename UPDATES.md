# Cập nhật HBG Shorts Studio trên Windows

## Máy dùng ứng dụng

1. Cài bản Setup 0.1.7 hoặc mở Portable 0.1.7. Các bản cũ chưa hỗ trợ cập nhật qua GitHub.
2. Khi mở app, ứng dụng kiểm tra GitHub Releases một lần. Nếu có bản mới, chọn tải hoặc **Để sau**. Khi mất mạng vẫn có thể dùng ứng dụng.
3. Mở **Cài đặt ứng dụng → Cập nhật ứng dụng → Kiểm tra cập nhật** để kiểm tra lại. Nếu đã chọn nguồn NAS, bấm **Dùng GitHub Releases** để trở về nguồn mặc định.
4. Lưu dự án và các thay đổi trước khi cập nhật. App kiểm tra chữ ký và SHA-256 trước khi mở trình cài đặt Windows. Làm theo hướng dẫn để hoàn tất.
5. Với Portable, app mở thư mục chứa bản mới đã xác minh. Đóng bản cũ rồi chạy file mới.

## Máy đóng gói

- Tăng phiên bản dạng x.y.z trong package.json và package-lock.json. Chạy `npm run package` trên máy build đã chuẩn bị môi trường Python và tài nguyên thương hiệu.
- Khóa ký riêng nằm tại `%LOCALAPPDATA%\HBG-Studio-Release\update-key.pem`. Có thể đặt biến HBG_UPDATE_KEY_FILE trỏ tới bản sao bảo mật của cùng khóa trên máy build khác. Giữ bản sao dự phòng an toàn. Không đưa khóa lên NAS phân phối, vào mã nguồn hoặc ứng dụng.
- Tạo GitHub Release trong quihuan95/hbg-video-studio-2 với tag vX.Y.Z khớp package.json. Đính kèm cả hai file EXE và hbg-update.json do cùng lần build tạo ra. Kiểm tra đủ ba file trước khi đặt làm Latest.
- Nếu dùng NAS, đưa hai file HBG-Studio-Setup-x.y.z.exe và HBG-Studio-Portable-x.y.z.exe trong release lên thư mục cập nhật. Chép hbg-update.json sau cùng. Chỉ cấp quyền ghi cho người phát hành.
- Bản phát hành dùng chữ ký Ed25519 của ứng dụng. File EXE chưa có chữ ký Authenticode của Windows nên Windows có thể hiển thị cảnh báo nhà phát hành.
- Nếu cần sửa lỗi sau phát hành, tạo bản mới có số phiên bản cao hơn.

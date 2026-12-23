# Đăng video từ CapCut

## Giao diện

Menu Đăng video hiển thị thư viện dạng lưới. Chọn một video để mở màn hình đăng riêng; nút Thư viện video lưu nội dung chưa gửi rồi quay lại danh sách. Quản lý kênh mở trong popup riêng. Thông tin bản xuất, kênh đã đăng và nút đăng lên kênh khác được gom cạnh video.

## Luồng sử dụng

1. Xuất draft CapCut. Mỗi lần xuất tạo một mã bài đăng mới trong menu **Đăng video**, lưu tiêu đề/mô tả đang có trong dự án và một bản sao thumbnail. Chỉnh dự án sau đó không thay đổi bài cũ.
2. Chỉnh video trong CapCut rồi xuất MP4 H.264/AAC. Trong **Đăng video**, chọn đúng dự án + thời gian xuất + mã bài, sau đó **Chọn video từ CapCut**. Không cần giữ tên file.
3. Chọn nền tảng, kênh đã kết nối, xem/sửa nội dung và quyền riêng tư. TikTok có caption riêng, ảnh bìa chọn từ thời điểm trong video; YouTube dùng thumbnail ảnh.
4. **Tiếp tục** → xác nhận đúng video/kênh/nội dung/quyền âm nhạc → **Đăng ngay**. App không đăng khi chỉ export draft hoặc kết nối tài khoản.
5. Xem lịch sử, bấm **Kiểm tra / tiếp tục lượt tải**. Với YouTube, thao tác này cũng đặt thumbnail sau khi xử lý video hoàn tất. Giữ app mở khi tải.

Draft đã xuất trước khi có tính năng này cần xuất lại để có bài đăng. Nếu sửa nội dung đáng kể trong CapCut, sửa mô tả trước khi gửi. Nội dung đã gửi bị khóa; phiên bản chỉnh sửa cần một lần export mới.

## YouTube: cấu hình một lần trên máy

- Tạo Google Cloud project, bật **YouTube Data API v3**.
- Thiết lập OAuth consent: thông tin ứng dụng, email hỗ trợ, đối tượng người dùng. Trong Testing, thêm email đăng nhập vào Test users; token của ứng dụng Testing có thể hết hạn và cần kết nối lại.
- Tạo OAuth Client ID loại **Desktop app**, tải JSON. Vào **Quản lý kênh → Chọn OAuth JSON**. Không dùng API key thay OAuth.
- Bấm **Kết nối YouTube**, chọn đúng kênh Google/Brand Account và cấp quyền tải video + đọc thông tin kênh. Muốn thêm kênh khác, kết nối thêm lần nữa.
- Kiểm tra quota trong Google Cloud, quyền upload và quyền custom thumbnail của kênh. Nếu phân phối ứng dụng rộng rãi, hoàn tất quy trình xác minh OAuth và các yêu cầu của YouTube áp dụng cho ứng dụng.
- Chọn quyền riêng tư và khai báo dành cho trẻ em, nội dung tổng hợp/chỉnh sửa theo yêu cầu của nền tảng trước khi đăng. Không mặc định công khai.

Tài liệu: [OAuth YouTube](https://developers.google.com/youtube/data/guides/authentication), [Upload video](https://developers.google.com/youtube/data/guides/uploading_a_video), [Thumbnail](https://developers.google.com/youtube/data/reference/rest/v3/thumbnails/set).

## TikTok: cấu hình và khả năng được xét duyệt

- Tạo ứng dụng trên TikTok for Developers, chọn Desktop và thêm Login Kit + Content Posting API.
- Đăng ký chính xác Redirect URI `http://127.0.0.1:43827/callback/`.
- Đăng ký các scope **user.info.basic** và **video.publish**. Nhập Client key/Client secret trong cấu hình của máy, rồi **Kết nối TikTok**.
- Chuẩn bị website/thông tin sản phẩm, chính sách riêng tư, điều khoản sử dụng và nội dung demo luồng kết nối/đăng theo yêu cầu xét duyệt của TikTok. Thử bằng tài khoản được phép trong môi trường kiểm thử trước.
- Direct Post chưa được audit bị giới hạn riêng tư. **TikTok nêu rõ công cụ chỉ upload vào tài khoản của cá nhân/đội ngũ quản lý không thuộc trường hợp được chấp nhận để audit.** Tích hợp kỹ thuật không đồng nghĩa được cấp quyền đăng công khai. Không dùng cơ chế né xét duyệt; cần sản phẩm phục vụ đối tượng người dùng đủ điều kiện.
- App đọc thông tin creator trước khi hiển thị và trước khi gửi: quyền riêng tư, tương tác và độ dài tối đa. Video cần codec/khung hình/fps được TikTok hỗ trợ; app kiểm tra file trước khi tải.
- Khai báo quảng bá thương hiệu của mình/hợp tác trả phí, nội dung AI khi phù hợp. Người dùng phải có quyền âm nhạc. Thumbnail ảnh xuất từ dự án không tự trở thành bìa TikTok: dùng mốc khung hình trong MP4.

Tài liệu: [Desktop Login Kit](https://developers.tiktok.com/docs/en/login-kit-desktop), [Content Sharing Guidelines](https://developers.tiktok.com/docs/en/content-sharing-guidelines), [Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post), [Media requirements](https://developers.tiktok.com/docs/en/content-posting-api-media-requirements).

## Dữ liệu, mất mạng và kiểm thử

- `userData/publishing/posts.json` lưu bản chụp nội dung, mã dự án, đường dẫn draft/video, dấu vân tay file và lịch sử. Thumbnail có bản sao riêng trong thư mục này.
- OAuth config/token được mã hóa bằng Electron safeStorage (Windows), không trả về renderer hay gộp vào file cấu hình API AI. Mỗi tài khoản giữ cấu hình OAuth riêng; đổi cấu hình mới không làm lẫn kênh cũ.
- File MP4 không được sao chép: giữ file ở đường dẫn đã chọn. App kiểm tra file thay đổi trước khi tải/tiếp tục. Không sao lưu kho token sang máy khác.
- Phiên upload YouTube/TikTok được lưu mã hóa để kiểm tra/tiếp tục đúng lượt cũ. Nếu không xác minh được kết quả, trạng thái **Cần kiểm tra**, không tự tạo bài thứ hai. TikTok chỉ tiếp tục khi số byte server nhận khớp ranh giới chunk đã gửi; phiên upload có thời hạn của nền tảng.
- Mã video/lượt đăng được lưu trước khi kiểm tra hoàn tất; thumbnail lỗi không làm app upload lại video.
- **Ngắt kết nối** thu hồi token trên nền tảng rồi xóa thông tin đăng nhập trên máy. Bài đã đăng trên nền tảng không bị xóa. Có thể thu hồi thủ công trong cài đặt Google/TikTok nếu kết nối đã hết hiệu lực.
- Client secret là cấu hình của người vận hành máy, không đóng sẵn trong app. Khi triển khai sản phẩm nhiều người dùng bằng một TikTok client chung, cần thiết kế backend quản lý secret theo mô hình triển khai và yêu cầu review.

Kiểm thử offline: `npm test`, `npm run build`, `node scripts/test-publishing.cjs`. Kiểm thử giả lập provider kiểm tra snapshots, chống trùng, video đổi file, tải gián đoạn, thumbnail và UI. Chưa có xác nhận hoạt động với tài khoản thật cho đến khi cấu hình OAuth và người dùng cấp quyền; không dùng tài khoản thật trong tests.

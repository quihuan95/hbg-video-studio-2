# Báo lỗi và đề xuất tính năng

App Electron gửi phiếu đến dịch vụ HTTPS. Dịch vụ lưu phiếu trong SQLite, chuyển sang Telegram và chỉ giao Codex khi một quản trị viên bấm **Giao Codex xử lý**. Quản trị viên có thể reply trực tiếp vào tin báo cáo gốc trước khi giao để bổ sung bối cảnh. Ảnh đi kèm dưới dạng tệp trong Telegram. Codex nhận phần chữ của phiếu và ghi chú mới nhất. Nếu Codex thiếu thông tin hoặc không tạo được patch, bot cho phép giao lại sau khi bổ sung.

Workflow chạy trong **một repo GitHub riêng tư**, còn PR nháp được mở ở `quihuan95/hbg-video-studio-2`. Báo cáo, ảnh và nội dung chat quy trình không xuất hiện trong mô tả PR công khai. Kiểm tra nội dung diff trước khi duyệt vì diff của nhánh PR công khai sẽ nhìn thấy được. Workflow nhận sửa file nguồn hoặc test dưới `src`, `electron`, `shared` và `tests`. Tác vụ cần đổi dependency, cấu hình build, thiết lập phát hành hoặc chính luồng tự động hóa cần được xử lý riêng.

## Thử gửi báo cáo từ app trên cùng máy Windows

1. Tạo bot riêng qua `/newbot` trong BotFather, tạo nhóm Telegram riêng và thêm bot. Trong nhóm gửi `/hbg_setup@ten_bot` từ tài khoản sẽ quản trị phiếu.
2. Trong file `.env.feedback-local` đã được git bỏ qua, đặt `HBG_FEEDBACK_TELEGRAM_ONLY=1`, `HOST=127.0.0.1`, `PORT=8787`, `HBG_FEEDBACK_DATA=.local/feedback-telegram-test`, `HBG_TELEGRAM_BOT_TOKEN` và `HBG_FEEDBACK_CODE`. Dùng một mã gửi ngẫu nhiên dài ít nhất 24 ký tự. Thêm hai dòng `HBG_TELEGRAM_CHAT_ID=` và `HBG_TELEGRAM_ADMINS=` để trống nếu chưa biết ID.
3. Sau khi đã gửi lệnh trong nhóm, chạy `node --env-file=.env.feedback-local automation/feedback/discover-telegram.mjs .env.feedback-local` để lưu ID nhóm và ID người gửi lệnh. Giữ chế độ riêng tư mặc định của bot.
4. Chạy `node --env-file=.env.feedback-local automation/feedback/server.mjs`. Mở bản app đã build với `HBG_FEEDBACK_URL=http://127.0.0.1:8787` và nhập mã `HBG_FEEDBACK_CODE` khi gửi phiếu thử. Chế độ cục bộ gửi được phiếu và ảnh tới Telegram. Tính năng giao Codex dùng cấu hình đầy đủ ở phần dưới.

## Gửi yêu cầu trực tiếp từ Telegram

Trong đúng nhóm đã cấu hình, người dùng có ID trong `HBG_TELEGRAM_ADMINS` gắn thẻ `@hbg_feedback_bot` trong tin nhắn hoặc chú thích ảnh. Bot trả mã phiếu dưới tin gốc. Một album được lưu thành một phiếu, và Reply có thể kèm tin được trích dẫn làm bối cảnh. Ảnh Telegram được lưu dưới dạng mã tệp Telegram. Workflow hiện nhận phần chữ và số lượng ảnh. Tác vụ sửa mã cần một lượt giao phiếu riêng và config đầy đủ.

Để Telegram chuyển các tin gắn thẻ thường, dùng `/setprivacy` trong BotFather, chọn **Disable** rồi xóa và thêm lại bot như thành viên thường của nhóm. Nếu nhóm vẫn bật Privacy Mode, dùng lệnh gắn tên bot, chẳng hạn `/dexuat@hbg_feedback_bot Thay logo`. Bot chỉ tạo phiếu từ nhóm và người gửi đã cấu hình.

### Hàng chờ trên máy này

Đặt thêm `HBG_FEEDBACK_LOCAL_QUEUE=1` để bật giao việc và duyệt bản dựng trong Telegram. Dịch vụ lưu trạng thái `queued`. Lịch Codex trên máy kiểm tra hàng chờ và chỉ xử lý phiếu đã giao. Người điều phối xem hàng chờ bằng `node --env-file=.env.feedback-local automation/feedback/local-queue.mjs list` và nhận phiếu bằng `start MÃ_PHIẾU`. Lệnh `read` và `assets` đọc nội dung và lấy ảnh của phiếu đã nhận.

### Duyệt bản dựng và quay về phiên bản cũ

- Chuẩn bị thay đổi trong worktree cục bộ ở detached HEAD, chạy kiểm thử và đóng gói Windows. Dùng `node --env-file=.env.feedback-local automation/feedback/release-queue.mjs review VERSION COMMIT THƯ_MỤC_RELEASE TIÊU_ĐỀ MÃ_PHIẾU`. Lệnh kiểm tra manifest có chữ ký và hash của hai gói. Bot gửi nút duyệt hoặc từ chối. Nếu thư mục có `preview-sidebar-VERSION.png`, bot gửi kèm ảnh xem trước.
- Nút **Duyệt phát hành** ghi nhận chính xác bản dựng đã duyệt. Lịch trên máy chạy `release-queue.mjs publish ID` cho phiếu đã được duyệt. Công cụ kiểm tra lại artifact, từ chối nếu `main` đã thay đổi, push fast-forward vào `main` và đăng GitHub Release sau khi kiểm tra đủ ba tệp. Máy phát hành cần quyền ghi GitHub và Git Credential Manager đã đăng nhập. Các PR đã mở từ trước vẫn có thể xem trên GitHub.
- Dùng **Quay về bản cũ** hoặc `/phienban@hbg_feedback_bot` để chọn một bản đã phát hành. Lịch gọi `build-rollback.mjs ID` để dựng lại mã ứng dụng cũ với số phiên bản cao hơn bản đang chạy. Sau khi kiểm thử và đóng gói, bot gửi một bản chờ duyệt mới. Dữ liệu dự án trên máy không được tua ngược trong quy trình này.

## Cài dịch vụ và bot

1. Dùng BotFather tạo bot riêng, thêm bot vào nhóm Telegram riêng và gửi một tin lệnh cho bot trong nhóm. Lấy `chat.id` và `from.id` qua `getUpdates` trong phiên quản trị riêng. Dịch vụ dùng long polling, nên bot này cần dành riêng cho dịch vụ và bỏ webhook cũ nếu có.
2. Workflow đã được cài tại [repo automation riêng tư](https://github.com/quihuan95/hbg-video-studio-feedback). Khi chuyển sang repo khác, tạo repo **Private** rồi chép nội dung thư mục `runner/` (bao gồm `.github/`) vào gốc repo, commit lên nhánh mặc định và bật GitHub Actions. Giới hạn quyền ghi repo này cho người quản trị luồng.
3. Tạo hai fine-grained GitHub PAT có hạn dùng. Token dispatch chỉ chọn repo riêng tư với quyền **Actions: Read and write**. Token tạo PR chỉ chọn repo HBG với quyền **Contents: Read and write** và **Pull requests: Read and write**. Nếu dùng ruleset trên repo HBG, cho tài khoản token tạo nhánh `codex/feedback-*` và giữ quy tắc duyệt cho `main`. File workflow dùng GitHub-hosted runner.
4. Đặt các biến sau trong file môi trường của dịch vụ, bên ngoài thư mục web và với quyền truy cập hạn chế. Hai mã tự tạo bên dưới phải khác nhau, dùng chữ/số, `_` hoặc `-`.

| Biến dịch vụ | Giá trị |
| --- | --- |
| `HBG_TELEGRAM_BOT_TOKEN` | Token BotFather |
| `HBG_TELEGRAM_CHAT_ID` | ID nhóm Telegram riêng |
| `HBG_TELEGRAM_ADMINS` | ID người được giao phiếu, cách nhau bằng dấu phẩy |
| `HBG_AUTOMATION_REPO` | `owner/private-automation-repo` |
| `HBG_GITHUB_DISPATCH_TOKEN` | PAT của repo riêng tư |
| `HBG_FEEDBACK_RUNNER_CODE` | Mã ngẫu nhiên ít nhất 32 ký tự, chỉ chia sẻ với workflow |
| `HBG_FEEDBACK_CODE` | Mã gửi phiếu ngẫu nhiên ít nhất 24 ký tự, chỉ cấp cho người dùng app |
| `HBG_FEEDBACK_DATA` | Thư mục dữ liệu SQLite có lưu trữ bền vững |
| `HOST`, `PORT` | Mặc định `127.0.0.1`, `8787` |

5. Chạy bằng Node.js 22.14+ hoặc 24, ví dụ `node --env-file=.env.feedback automation/feedback/server.mjs`. Giữ một tiến trình luôn chạy và cấu hình reverse proxy HTTPS đến cổng dịch vụ, cho phép body tối đa 3 MiB và chuyển tiếp `Authorization`. Hai nhóm endpoint dịch vụ dùng là `/reports` và `/internal/reports/…`. Trang gốc có thể trả 404. Dịch vụ giữ nội dung văn bản trong SQLite để quản trị viên có thể giao lại, và xóa bản sao ảnh khỏi bản ghi sau khi Telegram nhận tệp. Áp dụng thời hạn lưu và sao lưu phù hợp với nhóm bạn.

## Cấu hình GitHub và app

- Trong repo Automation, đặt Actions variable `HBG_FEEDBACK_URL` là URL HTTPS gốc của dịch vụ. Đặt ba Actions secrets `HBG_FEEDBACK_RUNNER_CODE`, `HBG_TARGET_PR_TOKEN` và `OPENAI_API_KEY`. Dùng OpenAI API key dành riêng cho automation. Để bảo vệ bí mật, workflow kiểm thử patch ở job Windows khác job tạo PR.
- Trên máy kiểm thử app, đặt `HBG_FEEDBACK_URL` rồi khởi động lại app. Có thể đặt thêm `HBG_FEEDBACK_CODE` hoặc nhập mã khi gửi. Khi đóng gói để phân phối, đặt URL HTTPS công khai của dịch vụ trong `hbgFeedbackEndpoint` ở `package.json`, chỉ điền URL. Bot token, token GitHub, mã runner và khóa ký phát hành thuộc môi trường vận hành, tuyệt đối tránh nhúng vào bản cài.
- Gửi một đề xuất từ app, kiểm tra mã phiếu trong Telegram, bấm **Giao Codex xử lý** và kiểm tra Actions của repo riêng tư. Khi `npm test` và `npm run build` qua trên Windows, bot gửi link PR nháp. Nếu patch trống hoặc lỗi workflow, bot báo trạng thái và cho phép giao lại. Workflow bị hủy hoặc mất callback sẽ được đánh dấu thất bại sau tối đa một giờ chờ.
- Sau khi xem diff, chuyển PR sang ready, duyệt và merge theo quy trình của repo. Tiếp tục quy trình ký và phát hành [UPDATES.md](../../UPDATES.md) sau khi duyệt. Workflow nhận báo cáo không chạy lệnh tag, merge, ký hoặc phát hành.

Kiểm tra cục bộ bằng `node --test automation/feedback/server.test.mjs`, `npm test` và `npm run test:smoke -- --feedback-only`.

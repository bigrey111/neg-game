# GAME TOÁN Portal V2

Cổng thư viện game công khai, có trang quản trị riêng, Supabase database + Storage, Netlify Functions và điều hướng Smart TV.

## Tính năng V2

- Thêm, sửa, ẩn/hiện, xóa game.
- Tải thumbnail từ máy tính lên Supabase Storage (JPG/PNG/WebP/GIF, tối đa 5 MB).
- Đọc metadata từ URL game qua Netlify Function: title, description, Open Graph image.
- Danh mục phân cấp khối lớp – chương – bài.
- Kéo thả sắp xếp game trong trang quản trị khi không áp dụng bộ lọc.
- Lượt chơi theo game; server function ghi nhận tối đa 1 lượt/IP/game/30 phút.
- Nhãn game nổi bật và game mới.
- Tìm kiếm, lọc và thao tác hàng loạt.
- Chế độ Smart TV, di chuyển bằng phím mũi tên, OK, Back/Escape/Backspace.
- Mở game trong iframe.

## A. Nâng cấp database hiện có

1. Vào Supabase Dashboard → SQL Editor.
2. Sao lưu database hiện tại trước khi cập nhật.
3. Chạy toàn bộ file `supabase/v2_upgrade.sql`.
4. Vào Authentication → Users và kiểm tra tài khoản admin hiện có.
5. Bảng `admin_users` được giữ lại. Nếu tài khoản admin chưa có UID trong bảng này, thêm bằng SQL:

```sql
insert into public.admin_users (user_id)
values ('UUID-TAI-KHOAN-ADMIN');
```

Không cần xóa bảng `games`; script nâng cấp bổ sung các cột còn thiếu và giữ các game hiện có.

## B. Cấu hình Supabase Storage và Auth

Script SQL tự tạo bucket `game-thumbnails` công khai để đọc ảnh; chỉ tài khoản admin được upload, sửa hoặc xóa file.

Trong Supabase → Authentication → Providers → Email:
- Bật Email provider.
- Tạo tài khoản admin qua Dashboard.
- Không mở đăng ký public cho admin.
- Chỉ đưa UID đáng tin cậy vào `public.admin_users`.

## C. Chạy trên Windows

Cần cài Node.js LTS.

1. Giải nén ZIP.
2. Mở Terminal tại thư mục dự án.
3. Tạo file `.env` từ `.env.example`.
4. Điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (anon/publishable key).
5. Chạy:

```bash
npm install
npm run dev
```

Mở địa chỉ localhost do Vite hiển thị.

Các biến `SUPABASE_SERVICE_ROLE_KEY` và `PLAY_HASH_SALT` chỉ dành cho serverless function. Không bao giờ đặt chúng trong biến `VITE_*`, không commit chúng lên GitHub và không nhúng chúng trong frontend.

## D. Deploy lên Netlify

1. Đẩy toàn bộ dự án lên GitHub.
2. Netlify → Add new site → Import an existing project.
3. Chọn repository.
4. Build command: `npm run build`.
5. Publish directory: `dist`.
6. Functions directory: `netlify/functions` (đã khai báo trong netlify.toml).
7. Trong Netlify → Site configuration → Environment variables, thêm:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
PLAY_HASH_SALT
```

- `VITE_SUPABASE_URL`: Supabase Project URL.
- `VITE_SUPABASE_ANON_KEY`: anon hoặc publishable key.
- `SUPABASE_URL`: cùng Project URL (dành cho function).
- `SUPABASE_SERVICE_ROLE_KEY`: service_role key chỉ lưu trong Netlify server-side environment.
- `PLAY_HASH_SALT`: chuỗi bí mật ngẫu nhiên dài (ít nhất 32 ký tự).

8. Trigger deploy lại sau khi thêm biến môi trường.

## E. Cách dùng trang quản trị

- Trang công khai: `https://TEN-SITE.netlify.app/`
- Trang quản trị: `https://TEN-SITE.netlify.app/#admin`
- Đăng nhập bằng tài khoản admin đã được thêm UID vào `admin_users`.

### Thêm game

1. Nhấn “Thêm game”.
2. Dán URL HTTPS của game.
3. Nhấn “Lấy thông tin” để đọc title/description/OG image (nếu trang game công khai metadata).
4. Kiểm tra nội dung tự điền.
5. Chọn danh mục lớp – chương – bài hoặc nhập thủ công.
6. Chọn ảnh thumbnail từ máy tính hoặc nhập URL ảnh HTTPS.
7. Đánh dấu nổi bật/mới/công khai nếu cần.
8. Lưu.

### Quản lý danh mục

Tab “Danh mục” cho phép thêm, sửa, xóa bộ ba lớp – chương – bài. Nếu xóa danh mục đang gắn với game, game vẫn được giữ; liên kết danh mục sẽ được bỏ.

### Sắp xếp

Trong tab trò chơi, khi không bật bộ lọc, kéo dòng game tới vị trí mới. Thứ tự được ghi vào `sort_order`. Khi đang tìm kiếm/lọc, tính năng kéo thả bị tắt để tránh đổi thứ tự ngoài ý muốn.

### Quản lý hàng loạt

Chọn các game bằng checkbox, sau đó dùng thanh thao tác để:
- Công khai / ẩn.
- Đánh dấu / bỏ nổi bật.
- Đánh dấu / bỏ nhãn mới.
- Xóa các game đã chọn.

## F. Đếm lượt chơi

Khi người chơi mở game, frontend gọi `/api/record-play`. Netlify Function dùng IP do Netlify cung cấp, băm với `PLAY_HASH_SALT`, rồi gọi RPC `record_game_play_secure` bằng service-role key. Database chỉ tăng `plays_count` tối đa một lần cho cùng IP hash + game trong 30 phút.

Đây là thống kê lượt mở game gần đúng, không phải số người chơi duy nhất hoặc thời lượng chơi. Nếu người dùng dùng mạng/VPN/IP khác, đổi IP hoặc xóa dấu vết trình duyệt, có thể được tính lượt mới. Không dùng chỉ số này làm dữ liệu thanh toán.

## G. Tự động lấy ảnh và thông tin từ link game

Netlify Function `/api/preview-game` tải HTML của URL HTTPS công khai và đọc:
- `og:title` / `<title>`
- `og:description` / `meta description`
- `og:image` / `twitter:image`

Giới hạn để giảm rủi ro SSRF:
- Chỉ HTTPS.
- Chặn localhost và một số dải IP riêng.
- Tối đa 3 lần chuyển hướng.
- Timeout 9 giây.
- Chỉ đọc tối đa 1 MB HTML.

Các trang game render metadata hoàn toàn bằng JavaScript hoặc chặn bot có thể không trả metadata. Khi đó nhập tay.

## H. Điều kiện để game chạy trong iframe

Game được nhúng phải cho phép site cổng game hiển thị trong iframe. Trên host của game, kiểm tra:
- Không trả `X-Frame-Options: DENY` hoặc `SAMEORIGIN` nếu game khác origin.
- CSP `frame-ancestors` phải cho phép domain cổng game.
- Game cần có phiên bản HTTPS.
- Game phải hỗ trợ kích thước linh hoạt/độ phân giải TV.

CORS không quyết định quyền nhúng iframe; `X-Frame-Options` và CSP `frame-ancestors` mới là các header cần kiểm tra.

**Tin cậy và cách ly:** chỉ nhúng game do bạn sở hữu hoặc kiểm soát. Iframe đang cấp `allow-same-origin` để hỗ trợ các game web cần storage; không nhúng URL không đáng tin cậy. Nên lưu game ở site/origin khác với cổng quản trị.

## I. Điều khiển Smart TV

- Nhấn nút “Chế độ TV” để phóng to giao diện.
- Phím mũi tên: chuyển focus theo vị trí.
- OK/Enter: mở game hoặc kích hoạt nút.
- Back/Escape/Backspace: quay lại thư viện hoặc đóng lớp modal.
- Hỗ trợ bàn phím và remote có phát sự kiện phím tiêu chuẩn. Một số TV/browser xử lý phím Back ở tầng hệ điều hành; khi đó dùng nút “Thư viện game” trong trang.

## J. Kiểm tra sau khi deploy

- [ ] Trang chủ tải được game đã publish.
- [ ] Game hidden không xuất hiện công khai.
- [ ] Đăng nhập admin đúng tài khoản.
- [ ] Tài khoản không nằm trong `admin_users` không thể quản trị.
- [ ] Upload ảnh lưu được trong bucket.
- [ ] Tự lấy metadata hoạt động trên URL có Open Graph.
- [ ] Tạo/sửa/xóa danh mục hoạt động.
- [ ] Kéo thả cập nhật thứ tự sau khi tải lại.
- [ ] Chơi game tăng lượt chơi (chỉ tính một lần/30 phút/IP/game).
- [ ] Thao tác hàng loạt hoạt động.
- [ ] Remote điều hướng được các thẻ game.
- [ ] Game được phép nhúng và hiển thị đúng ở điện thoại, máy tính, Smart TV.

## K. Ghi chú về phạm vi bảo vệ metadata endpoint

Endpoint metadata thực hiện kiểm tra HTTPS, resolve DNS và chặn nhiều địa chỉ riêng, đồng thời giới hạn redirect/kích thước/timeout. Đây là biện pháp giảm rủi ro phù hợp cho MVP, không phải bộ lọc SSRF cấp độ cao có pin IP sau DNS resolution. Nếu mở quyền nhập link cho nhiều admin hoặc người ngoài, nên siết allowlist domain hoặc chuyển metadata fetch qua proxy có egress policy.

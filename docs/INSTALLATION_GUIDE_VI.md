# Hướng dẫn cài đặt và triển khai

## I. Chạy tại máy

1. Cài Node.js 22.13 trở lên, mở Terminal tại thư mục chứa `package.json` và chạy `npm ci`.
2. Tạo tệp `.dev.vars`. Lệnh Bash và PowerShell giống nhau cho bước sinh secret bên dưới.

   ```bash
   node -e "require('node:fs').writeFileSync('.dev.vars','AUTH_PEPPER='+require('node:crypto').randomBytes(48).toString('base64url')+'\nAPP_ORIGIN=http://localhost:8787\n',{flag:'wx',mode:0o600})"
   npm run db:local
   npm run bootstrap
   npm run dev
   ```

3. Mở `http://localhost:8787`. Đăng nhập Admin `hien` với mật khẩu tạm thời do script hiển thị, rồi đặt mật khẩu mới.
4. Nếu thực hành đúng mật khẩu tạm thời đã yêu cầu, đặt biến `BOOTSTRAP_PASSWORD` bằng `123456` chỉ trong terminal thử nghiệm ngay trước khi chạy lần đầu `npm run bootstrap`. Xóa biến sau đó. Script từ xa áp dụng mật khẩu khởi tạo riêng tối thiểu 16 ký tự.
5. `npm test` tạo kho D1/R2 cục bộ cách ly để kiểm thử. `TEST_BROWSER=1` là tuỳ chọn khi máy có Python Playwright và Chromium. Khi cần, đặt `CHROMIUM_PATH` đến tệp Chromium.

## II. Cloudflare Workers

| Bước | Thao tác | Kết quả cần thấy |
|---|---|---|
| 1 | Tạo tài khoản Cloudflare và bật Workers Paid cho môi trường vận hành | Có quyền quản lý Workers, D1 và R2 |
| 2 | Mở Workers & Pages và xác định subdomain workers.dev | Có URL dự kiến `https://procurement-management.<subdomain>.workers.dev` hoặc tên miền nội bộ đã xác định |
| 3 | Cài thư viện và đăng nhập Wrangler bằng tài khoản triển khai | Wrangler xác nhận đúng tài khoản |
| 4 | Tạo D1 mới và bucket R2 riêng tư | Có ID của D1, tên R2 |
| 5 | Cập nhật cấu hình và áp dụng migration | D1 có lược đồ ứng dụng |
| 6 | Khởi tạo Admin và cấu hình secret Worker | Tài khoản chỉ được tạo khi D1 chưa có Admin |
| 7 | Build và triển khai | URL Worker trả về màn hình đăng nhập |
| 8 | Đổi mật khẩu, duyệt danh sách và nhập Excel | Admin truy cập dashboard. User chỉ xem dữ liệu được giao |

### Tạo tài nguyên

```bash
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler d1 create procurement-db
npx wrangler r2 bucket create procurement-files
```

Trong `wrangler.jsonc`, thay `database_id` mẫu bằng UUID Wrangler trả về. Dùng đúng tên D1, tên R2 và tên Worker đã chọn. Giữ R2 ở chế độ riêng tư và giao tiếp qua binding `FILES`. Đặt URL chính thức vào `vars.APP_ORIGIN` theo cú pháp bên dưới. Dùng đúng origin, không dấu gạch chéo cuối.

```json
"vars": {
  "APP_ORIGIN": "https://procurement-management.SUBDOMAIN.workers.dev"
}
```

### Khởi tạo và triển khai

Tạo `AUTH_PEPPER` bằng trình quản lý mật khẩu hoặc chạy lệnh sinh secret tại máy. Lưu vào kho bí mật quản trị. Dùng chính xác cùng secret cho Worker và bootstrap.

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
npm run db:remote
npx wrangler secret put AUTH_PEPPER
```

Nếu Wrangler yêu cầu tạo Worker khi ghi secret lần đầu, xác nhận tạo Worker mang đúng tên dự án. Sau đó thực hiện deploy mã nguồn. Linux/macOS/Git Bash cho phép nhập pepper mà không hiện trên màn hình.

```bash
read -rs -p "AUTH_PEPPER: " AUTH_PEPPER
export AUTH_PEPPER
npm run bootstrap -- --remote
unset AUTH_PEPPER
npm run deploy
```

Trên PowerShell 7, có thể nhập bằng `$env:AUTH_PEPPER = Read-Host -MaskInput 'AUTH_PEPPER'`, chạy `npm run bootstrap -- --remote`, rồi dùng `Remove-Item Env:AUTH_PEPPER`. Script sẽ hiển thị mật khẩu tạm thời riêng nếu không có biến `BOOTSTRAP_PASSWORD` do quản trị viên cấp. Đăng nhập vào URL chính thức, đổi mật khẩu và kiểm tra Dashboard. Chỉ sử dụng `--remote` sau khi đã xác minh tài khoản Cloudflare và UUID D1.

### Nhập dữ liệu thật

1. Vào Quản lý thành viên hoặc mở tệp danh sách đối soát trong `database/import`. Chọn 10 người được duyệt, đặt `Hoạt động = 1`. Nếu cần giữ tên các chủ hồ sơ lịch sử, giữ các bản ghi còn lại ở trạng thái khóa.
2. Nếu một tên ứng viên chính là Admin, cập nhật hồ sơ Admin cho khớp tên PDF và bỏ dòng ứng viên đó trước khi import.
3. Nhập bảng thành viên trước. Sao chép mật khẩu tạm của đúng người, chuyển riêng cho người đó. Tài khoản khóa vẫn dùng làm tham chiếu chủ dữ liệu lịch sử đã mã nguồn.
4. Mở workbook Tuần 35, kiểm tra sheet Đối soát. Nhập sheet đầu ở chế độ thêm mới, bỏ qua dòng trùng. Kiểm tra kết quả trên Báo cáo tuần 35 năm 2026. Mở đơn bất kỳ để đối chiếu giai đoạn, báo cáo và hợp đồng.
5. Mở dữ liệu dưới một tài khoản User thử nghiệm. Xác nhận người dùng chỉ truy cập dữ liệu được giao. Chỉ mở quyền Outlook cho người có trách nhiệm gửi.

## III. Kết nối Microsoft Outlook

1. Trong Microsoft Entra ID, mở App registrations, đăng ký ứng dụng một tenant với nền tảng **Web**.
2. Thêm redirect URI `https://<origin>/api/outlook/callback` đúng tuyệt đối với `APP_ORIGIN`.
3. Thêm quyền Microsoft Graph loại **Delegated** gồm `User.Read` và `Mail.Send`. Ứng dụng yêu cầu `offline_access` để gia hạn kết nối. Xin phê duyệt của quản trị Microsoft theo chính sách tenant.
4. Tạo client secret. Tại `vars` thêm `MS_TENANT_ID` và `MS_CLIENT_ID` theo dạng GUID.
5. Tạo secret riêng để mã hóa token và khai báo hai bí mật Worker.

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   npx wrangler secret put MS_CLIENT_SECRET
   npx wrangler secret put GRAPH_TOKEN_KEY
   npm run deploy
   ```

6. Từ ứng dụng, chọn Gửi email Outlook → Kết nối Microsoft. Chọn hộp thư thử nghiệm được phép và dùng nút Kiểm tra kết nối. Gửi một báo cáo mẫu đến một địa chỉ nội bộ đã đồng ý.
7. Trạng thái Graph `202 Accepted` nghĩa là đã tiếp nhận yêu cầu. Kiểm tra Sent Items và hộp thư thử nghiệm để xác nhận kết quả giao nhận. Nếu trạng thái chưa xác định, kiểm tra trước khi tạo yêu cầu lần nữa.

## IV. Vận hành và khôi phục

- Lịch sao lưu cần bao gồm D1, đối tượng R2 theo tiền tố `orders/`, `branding/` và `backups/`, cùng phiên bản ứng dụng và các secret được quản riêng. Sao lưu D1 có dữ liệu nhạy cảm, cần lưu kiểm soát quyền.
- Cấu hình hệ thống → Tạo bản sao tạo JSON nén nghiệp vụ trong R2. Bản này chứa hồ sơ và metadata tệp, nên dùng cho lưu trữ/đối soát.
- Xuất SQL D1 vào thư mục riêng. Lệnh dưới đây chạy trước khi thay đổi lược đồ hoặc phục hồi dự án.

  ```bash
  mkdir -p backups
  npx wrangler d1 export DB --remote --output=backups/procurement.sql
  npx wrangler d1 time-travel info DB
  ```

- Khi khôi phục, lấy bản sao hiện tại, xác định mốc phục hồi và tập đối tượng R2 tương ứng. Thử phục hồi ở môi trường riêng, kiểm tra đăng nhập và đối chiếu số dòng, báo cáo tuần và một số tệp. Chỉ chạy thao tác ghi đè khi có phê duyệt vận hành. Với Time Travel, dùng `npx wrangler d1 time-travel restore DB --bookmark BOOKMARK_DA_XAC_NHAN`.
- Sau khi phục hồi D1, thu hồi các phiên đã phục hồi bằng quyền quản trị D1 trước khi mở truy cập. Kiểm tra khóa/pepper đúng môi trường và yêu cầu người dùng kết nối lại Outlook nếu khóa token thay đổi.
- Kiểm tra CPU đăng nhập, upload, xuất báo cáo và thời gian phản hồi trên Worker thật trước nghiệm thu. Giới hạn ứng dụng là 250 dòng Excel mỗi lần, 10 MB mỗi tệp, 2.000 dòng Excel tổng hợp và 600 dòng PDF. Báo cáo gửi Outlook dùng tối đa 30 người nhận và 2,9 MB tổng nội dung tệp mã hóa.

## Tài liệu chính thức

- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Cloudflare D1 CLI](https://developers.cloudflare.com/d1/cli-commands/)
- [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Microsoft OAuth 2.0 Authorization Code](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [Microsoft Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)

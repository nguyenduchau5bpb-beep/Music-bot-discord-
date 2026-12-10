# 🎧 Discord Music Bot (discord.js + Lavalink) – chạy trên Render

Phát nhạc: YouTube, YouTube Music, SoundCloud, Spotify, Apple Music, Bandcamp, Twitch, Vimeo, link mp3/radio.
(Spotify/Apple chỉ lấy thông tin bài rồi tìm bản phát trên YouTube/SoundCloud.)

## Vì sao cần Lavalink?
YouTube chặn IP datacenter như Render nên bot tự tải nhạc sẽ lỗi. Bot này chỉ là "điều khiển",
phần tải/stream nhạc do **Lavalink** (plugin youtube-source + LavaSrc) lo, có OAuth/poToken để né chặn
và tự fallback sang SoundCloud khi YouTube lỗi.

## Cách deploy
1. Tạo app trên Discord Developer Portal → lấy **Token**. Mời bot với scope `bot` + `applications.commands`,
   quyền: View Channels, Send Messages, Embed Links, Connect, Speak.
2. Đẩy thư mục này lên GitHub.
3. Render → New → **Blueprint** → chọn repo (dùng `render.yaml`), tạo 2 service:
   - `lavalink` (Docker, gói **Starter** — gói free 512MB dễ bị OOM)
   - `music-bot` (Node, free được)
4. Điền biến môi trường:
   - lavalink: `LAVALINK_PASSWORD` (đặt tuỳ ý), `YT_OAUTH_ENABLED=true`
   - music-bot: `DISCORD_TOKEN`, `LAVALINK_HOST` (vd `lavalink-abcd.onrender.com`, không có https://), `LAVALINK_PASSWORD` (giống bên trên)
5. (Khuyên dùng) `GUILD_ID` = ID server của bạn để lệnh slash có ngay.

## Mở khoá YouTube (OAuth)
1. Dùng **tài khoản Google phụ** (có nguy cơ bị khoá, đừng dùng acc chính).
2. Deploy lavalink với `YT_OAUTH_ENABLED=true` và để trống `YT_REFRESH_TOKEN`.
3. Xem **Logs** của lavalink: sẽ hiện link `google.com/device` + mã → đăng nhập acc phụ.
4. Log in ra **refresh token** → copy vào biến `YT_REFRESH_TOKEN` → redeploy.
5. Nếu vẫn bị chặn: thêm `YT_POT_TOKEN` + `YT_VISITOR_DATA` (poToken), hoặc chạy Lavalink ở VPS/nhà (IP sạch hơn Render).

## Spotify
Tạo app tại developer.spotify.com → điền `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` cho service lavalink.

## Không muốn tự host Lavalink?
Dùng node công cộng (hay chết, không ổn định) và điền vào `LAVALINK_NODES` (xem `.env.example`). Có thể khai nhiều node để dự phòng.

## Lệnh
/play (có gợi ý tự động, tuỳ chọn `next`), /pause, /resume, /skip, /stop, /queue, /nowplaying,
/volume, /loop, /shuffle, /seek, /remove, /clear, /filter (bass, nightcore, 8D, karaoke), /join, /leave, /ping, /help
+ nút điều khiển trên tin nhắn "Đang phát", tự rời khi không còn ai nghe (60s) hoặc hết nhạc (5 phút).

## Lưu ý
- Phiên bản plugin trong `lavalink/application.yml` nên cập nhật lên bản mới nhất ở GitHub của youtube-source và LavaSrc.
- Gói Render free của bot sẽ ngủ sau 15 phút không có request; bot đã tự ping chính nó, nhưng không đảm bảo 100%.

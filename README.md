# 嘉義市即時火災通報頁面（伺服器版）

伺服器端每 30 秒直接抓嘉義市政府消防局官方「火警案件即時災情」清單並快取，
公開頁面每 15 秒自動更新，也可按「立即更新」即時重新抓取。
抓取失敗時保留上次成功資料並在頁面標示，不會誤顯示為無案件。

- 官方來源：https://cyfd.chiayi.gov.tw/DisasterPrevent.aspx?n=12579&sms=0
- 技術：Node.js 原生 http，無外部依賴，不需資料庫、不需環境變數。

## 部署步驟（Render 免費平台）

1. GitHub 建立新 repo（例如 `chiayi-fire`），把本資料夾全部檔案上傳
   （`server.js`、`public/`、`package.json`、`render.yaml`、`README.md` 在 repo 最上層）。
2. Render 主控台 → New → Web Service → 連接該 GitHub repo。
3. 設定：Build Command `npm install`、Start Command `npm start`、Instance Type 選 Free。
4. 按 Create Web Service，等部署 Live 後開啟 Render 給的網址（`https://chiayi-fire-xxxx.onrender.com` 形式）。
5. 之後更新程式：上傳新版檔案到 GitHub 覆蓋並 Commit，Render 會自動重新部署。

注意：Render 免費版閒置約 15 分鐘會休眠，下次開啟喚醒約 1 分鐘；喚醒後伺服器會立即抓取官方清單。

## LINE 好友 User ID 接收（暫時功能）

好友加「火災通報」官方帳號後，傳任意訊息給官方帳號，伺服器會記錄好友的 User ID，
供設定好友火警推播使用。設定完成後可移除此功能。

- Webhook URL：`https://chiayi-fire-server.onrender.com/webhook/line`
  （在 LINE Developers Console → Messaging API channel → Messaging API 分頁填入 Webhook URL，
  開啟 Use webhook，再按 Verify 驗證。）
- 好友傳訊息後，開啟 `https://chiayi-fire-server.onrender.com/api/line-users` 查看記錄到的 User ID 清單。
- 記錄只存在伺服器記憶體（去重、保留最近 50 筆），伺服器重啟或休眠喚醒後會清空，
  所以好友傳訊息前先開啟一次火警頁面喚醒伺服器，傳完盡快讀取清單。
- 簽章驗證：若在 Render 環境變數設定 `LINE_CHANNEL_SECRET`（Channel secret，只貼 Render，不要貼聊天或 GitHub），
  伺服器會驗證 `x-line-signature`；未設定時先接受請求並在 log 警告。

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

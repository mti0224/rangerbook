# Rangerbook 公開儲存庫工作規則

- 專案：`mti0224/rangerbook`。此處僅維護網站程式、必要的測試資料和公開資訊。
- **私人工作紀錄庫**：`mti0224/rangerbook-ops-records`（Private）。更新時，詳細 Markdown/JSON 交付紀錄、資安稽核、實際部署/備份位置、故障處理及內部配置應保存到該私有庫；不得再新增 `docs/` 內部紀錄。
- 網站使用的 `assets/` 資料仍留此庫。
- **遊戲資料不在此庫**：`res/v2`、`res/i18n`、`res/checks` 與 `res/*.json` 由主機產生並提供給建置流程，不可提交。本機測試前先把私有庫 `mti0224/rangerbook-data` 放在本庫旁邊，再執行 `node scripts/fetch-game-data.mjs`。
- 不可因搬遷紀錄而更動正式遊戲資料。
- 任何公開發布之前均需完成相關測試。目前沒有測試站（2026-12-22 已撤除），重大更新先以本機測試、截圖與 PR 檢查驗證，再取得使用者確認；**不要把歷史文件視為未來的永久部署授權**，實際合併/正式部署依最新的使用者指示。
- 禁止提交真實密碼、Access Key、OAuth Client Secret、Cookie、TOTP Secret、資料庫備份、私人玩家資料、完整 .env 或憑證。私有紀錄庫也不可當作存放有效密鑰的地方。

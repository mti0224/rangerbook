(() => {
  "use strict";
  const auth = window.RangerbookAuth;
  const get = id => document.getElementById(id);
  const t = (key, fallback) => window.RangerbookI18n?.t("admin.personal." + key, fallback) || fallback;
  const f = (key, args, fallback) => window.RangerbookI18n?.format("admin.personal." + key, args, fallback) ||
    fallback.replace(/%N(\d)/g, (token, n) => args[n - 1] ?? token);
  // site.js adds the translations as a separate script, which can load after the account state.
  async function translations() {
    const script = document.querySelector("script[data-rangerbook-i18n]");
    if (!window.RangerbookI18n && script) await new Promise(resolve => {
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", resolve, { once: true });
      setTimeout(resolve, 5000);
    });
    await window.RangerbookI18n?.ready;
  }
  const dateLocale = () => ({jp:"ja-JP",th:"th-TH-u-ca-gregory",en:"en-US"})[window.RangerbookI18n?.locale] || "zh-TW";
  const MAINTENANCE = "遊戲目前正在維護，暫時無法取得隊伍資料，請等維護結束後再試。";
  const serverErrorKeys = {
    "玩家識別碼格式不正確。": "invalidPlayerId",
    "官方 API 認證尚未設定。": "apiUnconfigured",
    "官方遊戲資料暫時無法查詢，請稍後重試。": "apiUnavailable",
    "官方遊戲資料格式不正確。": "apiMalformed",
    [MAINTENANCE]: "gameMaintenance",
    "目前沒有可進行位置交換驗證的隊伍，請先配置至少兩隻不同 Ranger。": "noSwapTeam",
    "操作過於頻繁，請稍後再試。": "rateLimited",
    "資料站帳號格式不正確。": "invalidSiteAccount",
    "玩家索引暫時不可用。": "indexUnavailable",
    "請輸入半形數字。": "invalidDigits",
    "此資料站帳號已綁定遊戲帳號。": "alreadyLinked",
    "搜尋結果已失效，請重新搜尋。": "expiredSearch",
    "此遊戲帳號已綁定。": "gameLinked",
    "官方資料沒有有效的公會獎牌數量。": "medalUnavailable",
    "公會獎牌數量不符，請確認後重試。": "medalMismatch",
    "驗證任務已結束或過期，請重新開始。": "challengeExpired",
    "尚未偵測到指定的正確位置交換，請確認遊戲已儲存隊伍。": "swapNotDetected",
    "驗證任務已失效。": "challengeInvalid",
    "遊戲帳號已被綁定，或目前帳號已有綁定。": "linkedElsewhere",
    "目前帳號密碼不正確。": "badPassword",
    "目前沒有已綁定的遊戲帳號。": "notLinked",
    "請先完成遊戲帳號驗證。": "needVerification"
};
  const serverMessage = (message, fallback) => {
    if (message && serverErrorKeys[message]) return t("error." + serverErrorKeys[message], message);
    if (message) return window.RangerbookI18n?.uiText(message) || message;
    return t(fallback, fallback);
  };
  // The shared client replaces every 5xx message with a general one. Maintenance is worth telling apart.
  const serverErrorMessage = (error, fallback) =>
    serverMessage(error.payload?.detail === MAINTENANCE ? MAINTENANCE : error.message, fallback);
  if (!auth || !get("adminPersonalPanel")) return;

  // Opening the page imports again once the last import is this old. A failed try waits before the next one.
  const AUTO_IMPORT_MS = 6 * 60 * 60 * 1000;
  const AUTO_RETRY_MS = 10 * 60 * 1000;

  let selected = null;
  let busy = false;
  let version = 0;
  let loading = false;
  let viewerReady = false;
  let authAccount = null;
  let lastImported = null;
  let autoTriedAt = 0;
  const section = get("adminPersonalPanel");
  const status = get("adminPersonalStatus");
  const searchForm = get("adminPersonalSearchForm");
  const searchMode = get("adminPersonalSearchMode");
  const searchInput = get("adminPersonalSearch");
  const st = (key, fallback) => window.RangerbookI18n?.t("playerSearch." + key, fallback) || fallback;
  searchMode?.addEventListener("change", () => {
    const gid = searchMode.value === "gid";
    searchInput.value = ""; searchInput.minLength = gid ? 8 : 2; searchInput.maxLength = gid ? 8 : 64;
    const key = gid ? "gidPlaceholder" : "nicknamePlaceholder";
    searchInput.dataset.i18nPlaceholder = "playerSearch." + key;
    searchInput.placeholder = st(key, gid ? "請輸入 8 碼遊戲 ID" : "請輸入玩家暱稱");
    selected = null; get("adminPersonalCandidates").replaceChildren();
    get("adminPersonalResults").hidden = true; setStatus(); searchInput.focus();
  });
  const medalForm = get("adminPersonalMedalForm");
  const selectedPanel = get("adminPersonalSelected");
  const candidatesPanel = get("adminPersonalCandidates");
  const challengePanel = get("adminPersonalChallenge");
  const boundPanel = get("adminPersonalBound");
  const unboundPanel = get("adminPersonalUnbound");
  const confirmPanel = get("adminPersonalImportConfirm");
  const importButton = get("adminPersonalImport");

  function showBindingStep(step) {
    section.dataset.bindingState = "unbound";
    unboundPanel.dataset.step = step;
    searchForm.hidden = step !== "search";
    candidatesPanel.hidden = step !== "search";
    if (get("adminPersonalResults")) get("adminPersonalResults").hidden = step !== "search" || !candidatesPanel.childElementCount;
    selectedPanel.hidden = step !== "medal";
    challengePanel.hidden = step !== "challenge";
    const guide = get("adminPersonalStepGuide");
    if (guide) {
      guide.hidden = step === "challenge";
      guide.dataset.i18n = step === "medal" ? "member.teamMedalGuide" : "member.teamSearchGuide";
      guide.textContent = window.RangerbookI18n?.t(guide.dataset.i18n) || guide.textContent;
    }
    if (get("adminPersonalChooseAgain")) get("adminPersonalChooseAgain").hidden = step === "search";
  }

  function placeStatus() {
    const target = boundPanel.hidden ? unboundPanel : get("adminPersonalAccountCard");
    if (target && status.parentElement !== target) target.append(status);
  }
  function importedTime(value) {
    if (!value) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei", calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(date).map(part => [part.type, part.value]));
    return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  }
  function setStatus(message = "", error = false) {
    placeStatus();
    status.textContent = message;
    status.className = "admin-message" + (error ? " error" : "");
  }
  function adminAllowed() {
    return auth.getUser().logged_in && !auth.getUser().must_change_password && !section.hidden;
  }
  function syncControls() {
    for (const item of section.querySelectorAll("button, input, select")) {
      item.disabled = busy || loading;
    }
    importButton.disabled = busy || loading || !confirmPanel.hidden;
    get("adminPersonalUnbind").disabled = busy || loading || !confirmPanel.hidden;
  }
  function requestBusy(value) {
    busy = value;
    syncControls();
  }
  function closeImportConfirm(restoreFocus = false) {
    confirmPanel.hidden = true;
    syncControls();
    if (restoreFocus && !importButton.disabled) importButton.focus();
  }
  async function personalApi(path, options = {}, timeout = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try { return await auth.api(path, { ...options, signal: controller.signal }); }
    catch (error) {
      if (controller.signal.aborted) throw new Error(window.RangerbookI18n?.t("member.networkError", "無法連線，若剛才已送出，請先確認目前狀態。") || "Connection timed out. Check the current status before retrying.");
      throw error;
    } finally { clearTimeout(timer); }
  }
  function clearPrivateView() {
    closeImportConfirm();
    selected = null;
    lastImported = null;
    selectedPanel.hidden = true;
    challengePanel.hidden = true;
    boundPanel.hidden = true;
    unboundPanel.hidden = false;
    candidatesPanel.replaceChildren();
    showBindingStep("search");
    const viewer = get("adminPersonalViewer");
    if (viewer) { viewerReady = false; viewer.hidden = true; viewer.removeAttribute("src"); }
    get("adminPersonalUnbindForm").hidden = true;
    get("adminPersonalUnbindPassword").value = "";
    get("adminPersonalMedal").value = "";
    setStatus();
  }

  function showChallenge(challenge) {
    unboundPanel.hidden = false;
    showBindingStep("challenge");
    const a = Number(challenge.firstPosition);
    const b = Number(challenge.secondPosition);
    get("adminPersonalChallengeInstruction").textContent = window.RangerbookI18n.format("member.teamChallengeInstruction",
      [challenge.team, challenge.side, a, b],
      "請至遊戲「第 %N1 隊」的「%N2 隊」，將第 %N3 格與第 %N4 格的 Ranger 交換位置。");
    get("adminPersonalChallengeExpiry").textContent = f("challenge.expiry",
      [new Date(challenge.expiresAt).toLocaleString(dateLocale(), { hour12: false })],
      "驗證期限：%N1");
    get("adminPersonalVerify").dataset.challengeId = challenge.challengeId;
  }

  function drawTeams(teams) {
    const viewer = get("adminPersonalViewer");
    if (!viewer) return;
    const populated = ["team1","team2","team3","team4","team5","pvpteam","guildwar"].some(key => {
      const value = teams?.[key];
      return Array.isArray(value) ? value.length > 0 :
        Boolean(value && (value.A?.length || value.B?.length));
    });
    viewer.hidden = !populated;
    if (populated) {
      // Own authenticated API is queried by the embedded existing search renderer.
      if (viewerReady && viewer.getAttribute("src")) {
        viewer.contentWindow?.postMessage({ type: "rangerbook-personal-refresh" }, window.location.origin);
      } else {
        viewerReady = false;
        viewer.src = "../pvp/search/?personal=1";
      }
    } else {
      viewerReady = false;
      viewer.removeAttribute("src");
    }
  }

  async function refresh(force = false) {
    if (!adminAllowed() || loading || (!force && (busy || !confirmPanel.hidden))) return;
    const id = ++version;
    loading = true;
    clearPrivateView();
    syncControls();
    try {
      await translations();
      if (id !== version || !adminAllowed()) return;
      setStatus(t("status.loading", "讀取個人隊伍狀態中…"));
      const info = await personalApi("/member/game-binding/status", {}, 15000);
      if (id !== version || !adminAllowed()) return;
      if (info.bound) {
        section.dataset.bindingState = "bound";
        unboundPanel.hidden = true;
        boundPanel.hidden = false;
        placeStatus();
        const player = info.player || {};
        get("adminPersonalBoundLabel").textContent = player.player_name || t("status.unknownPlayer","未知玩家");
        lastImported = player.last_imported_at || null;
        const privateInfo = await personalApi("/member/personal-teams", {}, 15000);
        if (id !== version || !adminAllowed()) return;
        drawTeams(privateInfo.teams);
        if (privateInfo.teams && (!Array.isArray(privateInfo.teams.pvpteam) || !Array.isArray(privateInfo.teams.guildwar))) {
          setStatus(t("status.migration","已新增 PvP 防守與公會戰進攻隊伍，請按「匯入／更新我的隊伍」取得完整隊伍資料。"));
        }
        get("adminPersonalLastImported").textContent =
          importedTime(player.last_imported_at) ? f("status.lastImported", [importedTime(player.last_imported_at)], "最後匯入時間：%N1") :
            t("status.noImport","尚未匯入隊伍。完成驗證後，請先恢復原本配置再匯入。");
      } else if (info.challenge) {
        showChallenge(info.challenge);
      }
      if (status.textContent === t("status.loading","讀取個人隊伍狀態中…")) setStatus("");
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverErrorMessage(error, "status.loadFailed"), true);
    } finally {
      if (id === version) { loading = false; syncControls(); }
    }
    // Not after a verification (force): the Rangers swapped for it may still be out of place.
    if (!force && id === version) autoImport();
  }

  async function importTeams() {
    const id = version;
    requestBusy(true);
    closeImportConfirm();
    setStatus(t("status.importing","正在匯入最新隊伍…"));
    try {
      const payload = await personalApi("/member/personal-teams/import", { method: "POST" });
      if (id !== version || !adminAllowed()) return;
      if (!payload?.ok || !payload.teams || !importedTime(payload.importedAtUtc)) {
        throw new Error(t("status.importFailed","匯入失敗，請確認目前狀態。"));
      }
      lastImported = payload.importedAtUtc;
      get("adminPersonalLastImported").textContent = f("status.lastImported", [importedTime(payload.importedAtUtc)], "最後匯入時間：%N1");
      drawTeams(payload.teams);
      setStatus(t("status.imported","個人隊伍已更新。"));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverErrorMessage(error, "status.importFailed"), true);
    } finally {
      if (id === version) requestBusy(false);
    }
  }

  // The first import stays manual, because the player has to restore the swapped Rangers before it.
  function autoImport() {
    if (!adminAllowed() || busy || loading || document.hidden || boundPanel.hidden ||
        !confirmPanel.hidden || !get("adminPersonalUnbindForm").hidden) return;
    if (!importedTime(lastImported) || Date.now() - new Date(lastImported) < AUTO_IMPORT_MS) return;
    if (Date.now() - autoTriedAt < AUTO_RETRY_MS) return;
    autoTriedAt = Date.now();
    importTeams();
  }

  searchForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!adminAllowed() || busy) return;
    const query = get("adminPersonalSearch").value.trim();
    const byGid = searchMode?.value === "gid";
    if (byGid && !/^[0-9a-fA-F]{8}$/.test(query)) {
      setStatus(st("invalid","請輸入有效的 8 碼遊戲 ID。"), true); return;
    }
    if (query.length < 2) return;
    const id = version;
    requestBusy(true);
    setStatus(byGid ? st("loading","搜尋玩家中…") : t("status.searching","搜尋玩家中…"));
    candidatesPanel.replaceChildren();
    if (get("adminPersonalResults")) get("adminPersonalResults").hidden = true;
    selectedPanel.hidden = true;
    selected = null;
    try {
      const data = await auth.api("/member/game-players/search?q=" + encodeURIComponent(query) + (byGid ? "&mode=gid" : ""));
      if (id !== version || !adminAllowed()) return;
      if (byGid && data?.searchMode !== "gid") throw new Error("遊戲 ID 查詢暫時不可用。");
      const items = Array.isArray(data.items) ? data.items : [];
      for (const item of items) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "personal-candidate";
        const name = document.createElement("strong");
        name.textContent = item.name || t("status.unknownName","未公開名稱");
        const guild = document.createElement("span");
        guild.textContent = f("status.guild", [item.guildName || t("status.none","無")], "公會：%N1");
        button.append(name, guild);
        button.addEventListener("click", () => {
          if (busy || !adminAllowed()) return;
          selected = item;
          showBindingStep("medal");
          get("adminPersonalMedal").value = "";
          get("adminPersonalSelectedName").textContent =
            f("status.selected", [item.name || t("status.unknownName","未公開名稱"), item.guildName || t("status.noGuild","無公會")], "已選擇：%N1 · %N2");
          setStatus("");
          get("adminPersonalMedal").focus();
        });
        candidatesPanel.append(button);
      }
      if (get("adminPersonalResults")) get("adminPersonalResults").hidden = !items.length;
      setStatus(items.length ? t("status.choose","請從候選名單選擇你的遊戲帳號。") : (byGid ? st("empty","找不到可公開查詢的玩家。") : t("status.notFound","找不到符合名稱的玩家。")));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(byGid ? ({"遊戲 ID 格式不正確。": st("invalid","請輸入有效的 8 碼遊戲 ID。"), "遊戲 ID 查詢過於頻繁。":st("rate","查詢過於頻繁，請稍後再試。"), "操作過於頻繁，請稍後再試。":st("rate","查詢過於頻繁，請稍後再試。")})[error.message] || st("unavailable","遊戲 ID 查詢暫時不可用，請稍後再試。") : serverErrorMessage(error, "status.searchFailed"), true);
    } finally {
      requestBusy(false);
    }
  });

  get("adminPersonalChooseAgain")?.addEventListener("click", () => {
    if (busy || !adminAllowed()) return;
    selected = null;
    get("adminPersonalMedal").value = "";
    delete get("adminPersonalVerify").dataset.challengeId;
    showBindingStep("search");
    setStatus("");
    get("adminPersonalSearch").focus();
  });

  get("adminPersonalMedal").addEventListener("input", event => {
    event.target.value = event.target.value.replace(/[^0-9]/g, "");
  });
  medalForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!selected || !adminAllowed() || busy) return;
    const medal = get("adminPersonalMedal").value;
    if (!/^[0-9]{1,12}$/.test(medal)) {
      setStatus(t("status.badMedal","請使用半形數字輸入公會獎牌數量。"), true);
      return;
    }
    const id = version;
    requestBusy(true);
    setStatus(t("status.checkingMedal","正在核對公會獎牌並建立驗證任務…"));
    try {
      const challenge = await auth.api("/member/game-binding/start", {
        method: "POST", body: JSON.stringify({ candidateId: selected.candidateId, medal })
      });
      if (id !== version || !adminAllowed()) return;
      showChallenge(challenge);
      setStatus(t("status.medalOk","公會獎牌確認成功，請完成指定的隊伍交換。"));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverErrorMessage(error, "status.verifyFailed"), true);
    } finally {
      requestBusy(false);
    }
  });

  get("adminPersonalVerify").addEventListener("click", async () => {
    const challengeId = get("adminPersonalVerify").dataset.challengeId;
    if (!challengeId || !adminAllowed() || busy) return;
    const id = version;
    requestBusy(true);
    setStatus(t("status.checkingSwap","正在驗證中..."));
    try {
      const response = await auth.api("/member/game-binding/verify", {
        method: "POST", body: JSON.stringify({ challengeId })
      });
      if (id !== version || !adminAllowed()) return;
      if (response.verified) {
        await refresh(true);
        if (!adminAllowed()) return;
        setStatus(t("status.verified","驗證成功！請先恢復 Ranger 原本位置，再匯入隊伍。"));
      } else {
        setStatus(serverMessage(response.message, "status.noSwap"), true);
      }
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverErrorMessage(error, "status.verifyFailed"), true);
    } finally {
      requestBusy(false);
    }
  });

  importButton.addEventListener("click", () => {
    if (!adminAllowed() || busy || loading || boundPanel.hidden) return;
    get("adminPersonalImportQuestion").textContent = t("status.confirmImport","確認已恢復驗證時交換的 Ranger 位置？現在要匯入自己的隊伍嗎？");
    confirmPanel.hidden = false;
    syncControls();
    get("adminPersonalImportCancel").focus();
  });
  get("adminPersonalImportCancel").addEventListener("click", () => closeImportConfirm(true));
  confirmPanel.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); closeImportConfirm(true); }
  });
  get("adminPersonalImportAccept").addEventListener("click", async () => {
    if (!adminAllowed() || busy || loading || boundPanel.hidden || confirmPanel.hidden) return;
    const id = version;
    await importTeams();
    if (id === version) importButton.focus();
  });

  get("adminPersonalUnbind").addEventListener("click", () => {
    if (!adminAllowed() || busy) return;
    get("adminPersonalUnbindForm").hidden = false;
    get("adminPersonalUnbindPassword").focus();
  });
  get("adminPersonalUnbindCancel").addEventListener("click", () => {
    get("adminPersonalUnbindForm").hidden = true;
    get("adminPersonalUnbindPassword").value = "";
  });
  get("adminPersonalUnbindForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!adminAllowed() || busy) return;
    const password = get("adminPersonalUnbindPassword").value;
    if (!password) return;
    const id = version;
    requestBusy(true);
    setStatus(t("status.unbinding","正在解除綁定並刪除私人隊伍…"));
    try {
      await auth.api("/member/game-binding/unbind", {
        method: "POST", body: JSON.stringify({ password })
      });
      if (id !== version || !adminAllowed()) return;
      await refresh(true);
      if (!adminAllowed()) return;
      setStatus(t("status.unbound","已解除綁定，可重新搜尋並綁定其他遊戲帳號。"));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverErrorMessage(error, "status.unbindFailed"), true);
    } finally {
      get("adminPersonalUnbindPassword").value = "";
      requestBusy(false);
    }
  });

  window.addEventListener("message", event => {
    const viewer = get("adminPersonalViewer");
    if (!viewer || event.source !== viewer.contentWindow || event.origin !== window.location.origin) return;
    if (event.data?.type !== "rangerbook-personal-viewer-height") return;
    const height = Number(event.data.height);
    if (Number.isFinite(height) && height >= 300 && height <= 9000) {
      viewerReady = true;
      viewer.style.height = Math.ceil(height) + "px";
    }
  });

  window.addEventListener("rangerbook:auth-changed", event => {
    const account = event.detail?.logged_in && !event.detail.must_change_password ? event.detail.account || null : null;
    if (account !== authAccount || !account) {
      authAccount = account;
      autoTriedAt = 0;
      ++version;
      loading = false;
      busy = false;
      clearPrivateView();
      if (adminAllowed()) refresh();
    }
  });
  window.addEventListener("rangerbook:personal-teams-open", () => { if (adminAllowed()) refresh(); });
  // Coming back to a page that stayed open counts as opening it.
  document.addEventListener("visibilitychange", autoImport);
  window.RangerbookPersonalTeams = { refresh };
  auth.ready().then(() => { if (adminAllowed()) { authAccount = auth.getUser().account; refresh(); } });
})();

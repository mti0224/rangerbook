(() => {
  "use strict";
  const auth = window.RangerbookAuth;
  const get = id => document.getElementById(id);
  const t = (key, fallback) => window.RangerbookI18n?.t("admin.personal." + key, fallback) || fallback;
  const f = (key, args, fallback) => window.RangerbookI18n?.format("admin.personal." + key, args, fallback) || fallback;
  const dateLocale = () => ({jp:"ja-JP",th:"th-TH-u-ca-gregory",en:"en-US"})[window.RangerbookI18n?.locale] || "zh-TW";
  const serverErrorKeys = {
    "玩家識別碼格式不正確。": "invalidPlayerId",
    "官方 API 認證尚未設定。": "apiUnconfigured",
    "官方遊戲資料暫時無法查詢，請稍後重試。": "apiUnavailable",
    "官方遊戲資料格式不正確。": "apiMalformed",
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
  if (!auth || !get("adminPersonalPanel")) return;

  let selected = null;
  let busy = false;
  let version = 0;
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
    searchInput.dataset.i18nPlaceholder = gid ? "playerSearch.gidPlaceholder" : "admin.personal.search.placeholder";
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
  function requestBusy(value) {
    busy = value;
    for (const item of section.querySelectorAll("button, input, select")) {
      item.disabled = value;
    }
  }
  function clearPrivateView() {
    selected = null;
    selectedPanel.hidden = true;
    challengePanel.hidden = true;
    boundPanel.hidden = true;
    unboundPanel.hidden = false;
    candidatesPanel.replaceChildren();
    showBindingStep("search");
    const viewer = get("adminPersonalViewer");
    if (viewer) { viewer.hidden = true; viewer.removeAttribute("src"); }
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
      viewer.src = "../pvp/search/?personal=1";
    } else {
      viewer.removeAttribute("src");
    }
  }

  async function refresh() {
    const id = ++version;
    clearPrivateView();
    searchForm.hidden = false;
    candidatesPanel.hidden = false;
    if (!adminAllowed()) return;
    await window.RangerbookI18n?.ready;
    if (id !== version || !adminAllowed()) return;
    setStatus(t("status.loading", "讀取個人隊伍狀態中…"));
    try {
      const info = await auth.api("/member/game-binding/status");
      if (id !== version || !adminAllowed()) return;
      if (info.bound) {
        section.dataset.bindingState = "bound";
        unboundPanel.hidden = true;
        boundPanel.hidden = false;
        placeStatus();
        const player = info.player || {};
        get("adminPersonalBoundLabel").textContent = player.player_name || t("status.unknownPlayer","未知玩家");
        const privateInfo = await auth.api("/member/personal-teams");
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
      if (id === version && adminAllowed()) setStatus(serverMessage(error.message, "status.loadFailed"), true);
    }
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
      if (id === version && adminAllowed()) setStatus(byGid ? ({"遊戲 ID 格式不正確。": st("invalid","請輸入有效的 8 碼遊戲 ID。"), "遊戲 ID 查詢過於頻繁。":st("rate","查詢過於頻繁，請稍後再試。"), "操作過於頻繁，請稍後再試。":st("rate","查詢過於頻繁，請稍後再試。")})[error.message] || st("unavailable","遊戲 ID 查詢暫時不可用，請稍後再試。") : serverMessage(error.message, "status.searchFailed"), true);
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
      if (id === version && adminAllowed()) setStatus(serverMessage(error.message, "status.verifyFailed"), true);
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
        await refresh();
        setStatus(t("status.verified","驗證成功！請先恢復 Ranger 原本位置，再匯入隊伍。"));
      } else {
        setStatus(serverMessage(response.message, "status.noSwap"), true);
      }
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverMessage(error.message, "status.verifyFailed"), true);
    } finally {
      requestBusy(false);
    }
  });

  get("adminPersonalImport").addEventListener("click", async () => {
    if (!adminAllowed() || busy) return;
    if (!window.confirm(t("status.confirmImport","確認已恢復驗證時交換的 Ranger 位置？現在要匯入自己的隊伍嗎？"))) return;
    const id = version;
    requestBusy(true);
    setStatus(t("status.importing","正在匯入最新隊伍…"));
    try {
      await auth.api("/member/personal-teams/import", { method: "POST" });
      if (id !== version || !adminAllowed()) return;
      await refresh();
      setStatus(t("status.imported","個人隊伍已更新。"));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverMessage(error.message, "status.importFailed"), true);
    } finally {
      requestBusy(false);
    }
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
      await refresh();
      setStatus(t("status.unbound","已解除綁定，可重新搜尋並綁定其他遊戲帳號。"));
    } catch (error) {
      if (id === version && adminAllowed()) setStatus(serverMessage(error.message, "status.unbindFailed"), true);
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
      viewer.style.height = Math.ceil(height) + "px";
    }
  });

  window.addEventListener("rangerbook:auth-changed", event => {
    if (!event.detail?.logged_in || event.detail.must_change_password) {
      ++version;
      clearPrivateView();
      return;
    }
    if (adminAllowed()) refresh();
  });
  window.addEventListener("rangerbook:personal-teams-open", () => { if (adminAllowed()) refresh(); });
  window.RangerbookPersonalTeams = { refresh };
  auth.ready().then(() => { if (adminAllowed()) refresh(); });
})();

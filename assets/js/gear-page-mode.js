(() => {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname;
  const pathMatch = path.match(/^(?:\/rangerbook)?\/gear\/([^/]+)\/?$/);
  const pathId = pathMatch && pathMatch[1] !== "index.html" ? decodeURIComponent(pathMatch[1]) : "";
  const detailId = (params.get("detail") || pathId || "").trim();
  const isDetailPage = Boolean(detailId);
  const root = path.includes("/rangerbook/") ? "/rangerbook/" : "/";
  const modal = document.getElementById("gearModal");
  const modalContent = document.getElementById("gearModalContent");
  const list = document.getElementById("gearList");
  const search = document.getElementById("gearSearchInput");

  const detailUrl = (id) => `${root}gear/${encodeURIComponent(id)}`;
  const detailEntryUrl = (id) => `${root}gear/?detail=${encodeURIComponent(id)}`;

  if (isDetailPage) setupDetailPage();
  else setupSummaryModal();

  function setupSummaryModal() {
    if (!modalContent) return;

    function removeSimilarSection() {
      modalContent.querySelector('[data-gear-section="相似的裝備"], .gear-similar-section')?.remove();
    }

    function addDetailLink(id) {
      if (!id || !modalContent.children.length) return;
      const summaryArea = modalContent.querySelector(".gear-detail-head > div:not(.gear-detail-image-wrap)");
      if (!summaryArea) return;

      let link = summaryArea.querySelector(".gear-detail-link");
      if (!link) {
        link = document.createElement("a");
        link.className = "gear-detail-link";
        link.dataset.i18n = "action.viewDetails";
        link.textContent = window.RangerbookI18n?.t("action.viewDetails", "查看詳細資訊") || "查看詳細資訊";
        summaryArea.appendChild(link);
      }
      link.href = detailEntryUrl(id);
    }

    document.addEventListener("rangerbook:gear-rendered", (event) => {
      removeSimilarSection();
      addDetailLink(event.detail?.id || "");
    });
  }

  function setupDetailPage() {
    document.body.classList.add("gear-detail-page");
    window.history.replaceState(null, "", detailUrl(detailId) + window.location.hash);

    const title = document.querySelector(".page-title h1");
    const intro = document.querySelector(".page-title p:last-child");
    if (title) { title.textContent = "裝備詳細資料"; title.dataset.i18n = "site.gear.detailTitle"; }
    if (intro) { intro.textContent = "查詢裝備的完整數據。"; intro.dataset.i18n = "site.gear.detailIntro"; }
    document.title = "裝備詳細資料｜LINE Rangers Database";

    const main = document.querySelector("main.ranger-page");
    if (!main || !modal || !modalContent || !list || !search) return;

    const backLink = document.createElement("a");
    backLink.className = "endless-back-link gear-detail-back-link";
    backLink.href = `${root}gear/`;
    backLink.textContent = "返回裝備列表";

    const status = document.createElement("div");
    status.className = "gear-detail-loading";
    status.textContent = "裝備資料載入中…";

    const detailContent = document.createElement("section");
    detailContent.className = "gear-detail-content";
    detailContent.hidden = true;
    detailContent.appendChild(modalContent);
    main.append(status, detailContent);

    function removePagination() {
      document.querySelectorAll("#gearPaginationBar, #bottomPaginationBar").forEach((bar) => bar.remove());
    }

    new MutationObserver(removePagination).observe(document.body, { childList: true, subtree: true });
    removePagination();

    let phase = 0;
    let openRequested = false;

    function processList() {
      const failure = list.querySelector(".empty-state")?.textContent || "";
      if (failure.includes("資料載入失敗")) {
        status.textContent = "裝備資料載入失敗，請稍後再試。";
        return;
      }

      if (phase === 0 && list.querySelector(".gear-card")) {
        phase = 1;
        search.value = detailId;
        search.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }

      if (phase === 1 && !openRequested) {
        const card = [...list.querySelectorAll(".gear-card[data-gear-id]")]
          .find((item) => item.dataset.gearId === detailId);
        if (card) {
          openRequested = true;
          phase = 2;
          card.click();
          return;
        }
        if (list.querySelector(".empty-state")) {
          phase = 3;
          status.textContent = window.RangerbookI18n.format("site.gear.missing",[detailId],`找不到裝備 ID：${detailId}`);
        }
      }
    }

    function revealDetail(id) {
      if (id !== detailId || !modalContent.children.length) return;
      const detailHead = modalContent.querySelector(".gear-detail-head");
      if (detailHead && backLink.parentElement !== detailHead) detailHead.appendChild(backLink);
      modalContent.querySelector(".gear-detail-link")?.remove();
      if (!modalContent.querySelector(".detail-tabs")) {
        // A section without data holds only an empty-state note.
        const filled = (name) => {
          const section = modalContent.querySelector(`[data-gear-section="${name}"]`);
          return section && !section.querySelector(":scope > .empty-state");
        };
        detailHead?.insertAdjacentHTML("afterend", window.RangerbookDetailTabs.render([
          ["effects", "效果", "基本效果", "高級效果"], ["skillplus", "Skill+", "Skill+"],
          ["specplus", "Spec+", "Spec+"], ["similar", "相似裝備", "相似的裝備"]
        ].filter(([, , ...sections]) => sections.some(filled))));
        window.RangerbookDetailTabs.setup(modalContent);
      }
      status.hidden = true;
      detailContent.hidden = false;
      window.RangerbookVote?.mount(detailHead, "gear", detailId);
      window.RangerbookCommentBoard?.mount(detailContent, "gear", detailId);
      modal.hidden = true;
      document.body.classList.remove("modal-open");
      removePagination();
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    new MutationObserver(processList).observe(list, { childList: true });
    document.addEventListener("rangerbook:gear-rendered", (event) => {
      revealDetail(event.detail?.id || "");
    });

    processList();
    if (modalContent.dataset.renderedGearId) revealDetail(modalContent.dataset.renderedGearId);
  }
})();


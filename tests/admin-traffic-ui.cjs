/* Browser regression for GA4 chart rendering (mocked API, no credentials). */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = process.env.AUDIT_BASE_URL || "http://127.0.0.1:4173";

(async () => {
  const browser = await chromium.launch({headless: true});
  try {
    for (const role of ["admin", "super_admin"]) {
    for (const theme of ["light", "dark"]) {
      for (const width of [390, 1180]) {
        const context = await browser.newContext({viewport:{width,height:900}});
        await context.addInitScript(value => localStorage.setItem("rangerbook-theme",value),theme);
        const page = await context.newPage();
        await require("./region-fixture.cjs").mockTaiwan(page);
        let mode = "ready";
        const ranges = [];
        await page.route("https://rangerbook-auth.warmycat.com/**", async route => {
          const url = new URL(route.request().url()), pathname = url.pathname;
          let body;
          if (pathname === "/auth/me") {
            body = {logged_in:true,role,account:"traffic_test",admin_application_status:"approved"};
          } else if (pathname === "/admin/traffic") {
            const range = url.searchParams.get("days");
            const days = range === "all" ? "all" : Number(range);
            ranges.push(days);
            if(mode === "unconfigured") {
              body={status:"unconfigured",days,message:"GA4 尚未設定"};
            } else {
              const count = days === "all" ? 500 : days;
              const dates = Array.from({length:count},(_,i)=>{
                const date = new Date(Date.UTC(2026,9,11-count+1+i));
                return {date:date.toISOString().slice(0,10),views:1000+i*17,users:100+i};
              });
              const labels = ["直接", "自然搜尋", "社群", "推薦連結", "電子郵件", "付費搜尋", "影片", "其他社群", "其他合作"];
              body={
                status:"ready",days,updatedAt:"2026-10-11T02:28:00+00:00",
                summary:{users:2654,views:30840,sessions:3456,engagedSessions:1234},
                daily:dates,
                pages:[{path:"/ranger/ranger/",views:2890},{path:"/pvp/usage/",views:1840}],
                sources:labels.map((source,i)=>({source,sessions:9-i})),
                countries:[{country:"Japan",countryCode:"JP",users:20,views:100},
                  {country:"Taiwan",countryCode:"TW",users:40,views:300},
                  {country:"(not set)",countryCode:"",users:2,views:0}]
              };
            }
          } else if(pathname === "/admin/resource-updates") {
            body={items:[],lastCheckedAt:null,resourceTimestamp:"-",totalRecordedBatches:0};
          } else {
            body={items:[]};
          }
          await route.fulfill({status:200,contentType:"application/json",
            headers:{"access-control-allow-origin":base,"access-control-allow-credentials":"true"},
            body:JSON.stringify(body)});
        });
        await page.goto(base+"/admin/",{waitUntil:"domcontentloaded"});
        await page.waitForFunction(expected=>window.RangerbookAuth?.isAdmin() &&
          window.RangerbookAuth.getUser().role===expected,role,{timeout:15000});
        await page.locator("#adminTrafficTab").click();
        await page.locator("#trafficDaily svg.traffic-line-svg").waitFor();
        await page.locator("#trafficSources svg.traffic-pie-svg").waitFor();
        assert.equal(await page.locator("#trafficDaily .traffic-chart-point").count(),30);
        assert.equal(await page.locator("#trafficSources .traffic-pie-slice").count(),8);
        assert.equal(await page.locator("#trafficSources .traffic-pie-legend li").count(),8);
        assert.match(await page.locator("#trafficSources").innerText(),/其他/);
        assert.match(await page.locator("#trafficSources").innerText(),/工作階段/);
        assert.match(await page.locator("#trafficDaily svg").getAttribute("aria-label"),/30 天/);
        assert.match(await page.locator("#trafficSummary").innerText(),/30,840/);
        assert.equal(await page.locator("#trafficPages .traffic-row").count(),2);
        assert.equal(await page.locator("#trafficCountries tbody tr").count(),3);
        assert.match(await page.locator("#trafficCountries tbody tr").first().innerText(),/300.*75.0%/s);
        assert.match(await page.locator("#trafficCountries").innerText(),/未識別地區/);

        assert.equal(await page.locator("#trafficStatus").innerText(),
          "最新更新：2026-10-11 [10:28:00]");
        const sampleDate = new Date(Date.UTC(2026,9,11-30+1+14)).toISOString().slice(0,10);
        const tooltip=page.locator("#trafficDaily .traffic-line-tooltip");
        const marker=page.locator("#trafficDaily .traffic-chart-point").nth(14);
        await marker.hover();
        await tooltip.waitFor({state:"visible",timeout:5000});
        assert.match(await tooltip.innerText(),new RegExp(sampleDate));
        assert.match(await tooltip.innerText(),/1,238 次瀏覽/);
        assert.equal(await page.locator("#trafficDaily .traffic-chart-crosshair").getAttribute("visibility"),"visible");
        await page.mouse.move(4,4);
        await tooltip.waitFor({state:"hidden",timeout:5000});
        await marker.focus();
        await tooltip.waitFor({state:"visible",timeout:5000});
        assert.match(await tooltip.innerText(),/1,238 次瀏覽/);
        await marker.blur();
        await tooltip.waitFor({state:"hidden",timeout:5000});


        const dimensions=await page.evaluate(()=>{
          const range=document.getElementById("trafficDays").getBoundingClientRect();
          const refresh=document.getElementById("trafficRefresh").getBoundingClientRect();
          const toolbar=getComputedStyle(document.querySelector(".traffic-toolbar"));
          const list=getComputedStyle(document.querySelector(".traffic-scroll-list"));
          const chart=document.querySelector("#trafficDaily svg");
          return {sameRow:Math.abs((range.y+range.height/2)-(refresh.y+refresh.height/2))<26,
            toolbar:toolbar.flexDirection,scrollGap:parseFloat(list.paddingRight),
            chartWidth:chart.getBoundingClientRect().width,
            theme:document.documentElement.dataset.theme,
            pieCount:document.querySelectorAll(".traffic-pie-slice").length};
        });
        assert.equal(dimensions.theme,theme);
        assert.equal(dimensions.toolbar,"row");
        assert.ok(dimensions.sameRow,JSON.stringify({theme,width,dimensions}));
        assert.ok(dimensions.scrollGap>=14);
        assert.ok(dimensions.chartWidth>500);
        for(const days of [7,90,"all"]) {
          const expectedCount = days === "all" ? 500 : days;
          await page.locator("#trafficDays").selectOption(String(days));
          await page.waitForFunction(expected=>
            document.querySelectorAll("#trafficDaily .traffic-chart-point").length === expected,
          expectedCount,{timeout:15000});
          assert.match(await page.locator("#trafficDaily svg").getAttribute("aria-label"),
            new RegExp(expectedCount+" 天"));
          assert.equal(await page.locator("#trafficPages .traffic-row").count(),2);
        assert.equal(await page.locator("#trafficCountries tbody tr").count(),3);
        assert.match(await page.locator("#trafficCountries tbody tr").first().innerText(),/300.*75.0%/s);
        assert.match(await page.locator("#trafficCountries").innerText(),/未識別地區/);
        }
        assert.deepEqual(ranges.slice(0,4),[30,7,90,"all"]);
        // API unconfigured status must clear earlier chart data rather than show stale values.
        mode = "unconfigured";
        await page.locator("#trafficRefresh").click();
        await page.waitForFunction(()=>
          document.getElementById("trafficStatus").textContent.includes("GA4 尚未設定"));
        assert.equal(await page.locator("#trafficDaily svg").count(),0);
        assert.equal(await page.locator("#trafficSources svg").count(),0);
        assert.equal(await page.locator("#trafficPages .traffic-row").count(),0);
        assert.equal(await page.locator("#trafficCountries table").count(),0);
        console.log("ADMIN_TRAFFIC_CHART_OK "+JSON.stringify({role,theme,width,ranges,scrollGap:dimensions.scrollGap}));
        await context.close();
      }
    }
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

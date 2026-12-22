/* 三屏视频投影演示辅助（极简版，仅在 mirror.html 的唯一主控 iframe 内生效，单屏访问零开销零副作用）：
 * 仅处理三屏演示页中点击第 1 个盲盒(data-box-idx="0")时对齐当前活动一等奖，点第 2/3 个盲盒保持真实随机概率。
 */
(function () {
  var active = false;
  try {
    var search = window.location && window.location.search ? window.location.search : "";
    if (search && /(?:[?&])mirrorDemo=1(?:&|$)/.test(search)) {
      active = true;
    } else if (String(window.name || "") === "mirror_master") {
      active = true;
    }
  } catch (_err) {
    active = false;
  }
  if (!active) return;

  try {
    window.name = "mirror_master";
  } catch (_err2) {}

  var nextDrawFirstPrize = false;
  var nativeRandom = Math.random;

  function seedMockFirstPrizeOnce() {
    var s = 7 >>> 0;
    var calls = 0;
    window.Math.random = function () {
      calls += 1;
      if (calls > 20) {
        window.Math.random = nativeRandom;
        return nativeRandom();
      }
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.setTimeout(function () {
      window.Math.random = nativeRandom;
    }, 800);
  }

  document.addEventListener("click", function (e) {
    var el = e.target;
    if (!el || el.nodeType !== 1 || typeof el.closest !== "function") return;
    var box = el.closest(".gift-shell-box[data-box-idx]");
    if (!box) return;
    if (String(box.getAttribute("data-box-idx") || "") === "0") {
      nextDrawFirstPrize = true;
      seedMockFirstPrizeOnce();
    } else {
      nextDrawFirstPrize = false;
    }
  }, true);

  if (typeof window.fetch === "function" && typeof window.Response === "function") {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var method = "GET";
      if (init && init.method) method = String(init.method).toUpperCase();
      else if (input && typeof input === "object" && input.method) method = String(input.method).toUpperCase();

      var rawUrl = (typeof input === "string") ? input : (input && input.url ? input.url : "");
      var isDraw = method === "POST" && /\/draw(?:$|\?)/i.test(rawUrl);
      if (!isDraw || !nextDrawFirstPrize) {
        return nativeFetch(input, init);
      }
      nextDrawFirstPrize = false;

      return nativeFetch(input, init).then(function (resp) {
        if (resp.status !== 200) return resp;
        return resp.clone().text().then(function (bodyText) {
          try {
            var parsed = JSON.parse(bodyText);
            if (!parsed || typeof parsed !== "object") return resp;
            var topPrizeId = "T1_COUPON_50";
            var topPrizeName = "USD 50 虚构大促满减券";
            try {
              var ds = window.OOTDApp && window.OOTDApp.DataService;
              var act = ds && typeof ds.getActivity === "function" ? ds.getActivity() : null;
              if (act && Array.isArray(act.tiers) && act.tiers.length > 0 && act.tiers[0]) {
                var t0 = act.tiers[0];
                if (t0.prize_id) topPrizeId = String(t0.prize_id);
                if (t0.prize_name) topPrizeName = String(t0.prize_name);
                else if (t0.name_i18n && t0.name_i18n.zh) topPrizeName = String(t0.name_i18n.zh);
              }
            } catch (_eTier) {}
            parsed.won = true;
            parsed.prize_id = topPrizeId;
            parsed.prize_name = topPrizeName;
            var hdrs = new Headers();
            resp.headers.forEach(function (v, k) {
              if (String(k).toLowerCase() !== "content-length") {
                try { hdrs.append(k, v); } catch (_eH) {}
              }
            });
            return new Response(JSON.stringify(parsed), {
              status: resp.status,
              statusText: resp.statusText,
              headers: hdrs
            });
          } catch (_eParse) {
            return resp;
          }
        });
      });
    };
  }
})();

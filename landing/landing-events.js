/**
 * GA4 funnel events for the landing site. Same rule as checkout-tracking.js: only fires if
 * gtag already exists, which only happens after consent.js loaded it on an explicit consent
 * grant. Event names only — never a file name, column name or value. The file reader
 * (app.js) stays free of any analytics call; it just dispatches DOM events we listen to here.
 *
 * Also wires the "Try with example data" button: it loads a small synthetic CSV shipped with
 * the site (/example-data/survey-example.csv — fabricated, no real people) into the reader.
 */
(function () {
  "use strict";

  function track(name, params) {
    if (typeof window.gtag !== "function") return;
    window.gtag("event", name, params || {});
  }

  document.addEventListener("columnwise:file-read", function (e) {
    var detail = e.detail || {};
    track(detail.example ? "example_data_used" : "file_loaded", { format: detail.format || "csv", source: "landing" });
  });

  document.querySelectorAll("[data-track-click]").forEach(function (el) {
    el.addEventListener("click", function () { track(el.getAttribute("data-track-click"), { source: "landing" }); });
  });

  var exampleBtn = document.getElementById("exampleDataBtn");
  if (exampleBtn) {
    exampleBtn.addEventListener("click", function () {
      if (typeof window.columnwiseReadFile !== "function") return;
      exampleBtn.disabled = true;
      // A same-origin static asset, fetched like any image on the page. Nothing is sent.
      fetch(exampleBtn.getAttribute("data-src"))
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.blob();
        })
        .then(function (blob) {
          var file = new File([blob], "survey-example.csv", { type: "text/csv" });
          window.columnwiseReadFile(file, { example: true });
        })
        .catch(function () {
          var box = document.getElementById("demoError");
          if (box) {
            box.textContent = "Couldn't load the example file. Check your connection and try again.";
            box.hidden = false;
          }
        })
        .then(function () { exampleBtn.disabled = false; });
    });
  }
})();

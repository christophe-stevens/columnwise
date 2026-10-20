/**
 * Minimal, dependency-free cookie-consent gate for the marketing site. No network request to
 * Google happens until the visitor explicitly accepts — gtag.js is only injected on that
 * transition (loadGoogleAnalytics), never loaded upfront with Consent Mode merely gating
 * storage. Declining, or never answering the banner, means this file never touches the
 * network at all.
 *
 * Mirrors src/app/core/analytics.service.ts and consent.service.ts in the Angular workspace —
 * same storage key, same consent semantics (null = undecided, 'granted' / 'denied' =
 * decided) — but kept as plain JS here since the landing site has no build step.
 */
(function () {
  "use strict";

  var GA_MEASUREMENT_ID = "G-8558LPNWJY";
  var STORAGE_KEY = "columnwise.consent.analytics";

  function getStoredChoice() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function setStoredChoice(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (e) {
      // Private browsing / storage quota — the banner will just reappear next visit too.
    }
  }

  function loadGoogleAnalytics() {
    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      function () {
        window.dataLayer.push(arguments);
      };

    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied"
    });
    window.gtag("consent", "update", { analytics_storage: "granted" });
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID, { anonymize_ip: true });

    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_MEASUREMENT_ID;
    document.head.appendChild(script);
  }

  function showBanner() {
    if (document.querySelector(".consent-banner")) return;

    var banner = document.createElement("div");
    banner.className = "consent-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie consent");
    banner.innerHTML =
      '<p>We use Google Analytics to count page visits. Your files and data never leave your browser — ' +
      "analytics only ever sees which pages you open, never anything you upload or type. " +
      '<a href="/about/#privacy">Learn more</a></p>' +
      '<div class="consent-actions">' +
      '<button type="button" class="btn btn-ghost" data-consent="decline">Decline</button>' +
      '<button type="button" class="btn btn-gold" data-consent="accept">Accept</button>' +
      "</div>";
    document.body.appendChild(banner);

    banner.querySelector('[data-consent="accept"]').addEventListener("click", function () {
      setStoredChoice("granted");
      loadGoogleAnalytics();
      banner.remove();
    });
    banner.querySelector('[data-consent="decline"]').addEventListener("click", function () {
      setStoredChoice("denied");
      banner.remove();
    });
  }

  /** Wired up to every "Cookie settings" footer link — re-asks without changing anything
   *  until the visitor picks again. */
  window.columnwiseOpenCookieSettings = function (event) {
    if (event) event.preventDefault();
    setStoredChoice(null);
    showBanner();
  };

  function init() {
    var choice = getStoredChoice();
    if (choice === "granted") {
      loadGoogleAnalytics();
    } else if (choice !== "denied") {
      showBanner();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

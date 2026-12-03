/**
 * Cookie-consent banner for the marketing site (Google Consent Mode v2, advanced).
 *
 * The Google tag itself is loaded by the inline snippet in each page's <head>
 * (tools/site/gtag-head.html), with every consent type defaulting to 'denied' before it
 * fires, and an already-granted choice restored from localStorage there too. This file only
 * shows the banner and sends the consent *update* when the visitor answers.
 *
 * Mirrors src/app/core/consent.service.ts in the Angular workspace: same storage key, same
 * semantics (null = undecided, 'granted' / 'denied' = decided).
 */
(function () {
  "use strict";

  var STORAGE_KEY = "columnwise.consent.analytics";
  var GRANTED = { ad_storage: "granted", analytics_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" };
  var DENIED = { ad_storage: "denied", analytics_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };

  function getStoredChoice() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function setStoredChoice(value) {
    try {
      if (value === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, value);
    } catch (e) {
      // Private browsing / storage quota: the banner will just reappear next visit too.
    }
  }

  function updateConsent(state) {
    if (typeof window.gtag === "function") window.gtag("consent", "update", state);
  }

  function showBanner() {
    if (document.querySelector(".consent-banner")) return;

    var banner = document.createElement("div");
    banner.className = "consent-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie consent");
    banner.innerHTML =
      "<p>May we use cookies for Google Analytics and Google Ads measurement? It tells us which pages and ads bring visitors. " +
      "Your files and data never leave your browser either way. " +
      '<a href="/about/#privacy">Learn more</a></p>' +
      '<div class="consent-actions">' +
      '<button type="button" class="btn btn-ghost" data-consent="decline">Decline</button>' +
      '<button type="button" class="btn btn-gold" data-consent="accept">Accept</button>' +
      "</div>";
    document.body.appendChild(banner);

    banner.querySelector('[data-consent="accept"]').addEventListener("click", function () {
      setStoredChoice("granted");
      updateConsent(GRANTED);
      banner.remove();
    });
    banner.querySelector('[data-consent="decline"]').addEventListener("click", function () {
      setStoredChoice("denied");
      updateConsent(DENIED);
      banner.remove();
    });
  }

  /** Wired up to every "Cookie settings" footer link: re-asks, and goes back to the
   *  denied defaults until the visitor picks again. */
  window.columnwiseOpenCookieSettings = function (event) {
    if (event) event.preventDefault();
    setStoredChoice(null);
    updateConsent(DENIED);
    showBanner();
  };

  function init() {
    var choice = getStoredChoice();
    if (choice !== "granted" && choice !== "denied") showBanner();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

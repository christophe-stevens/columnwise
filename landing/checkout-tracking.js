(function () {
  "use strict";
  // Fires the same begin_checkout GA4 event the in-app license badge sends, for the pricing
  // section's own Gumroad links. gtag is defined by the Consent Mode v2 snippet in each page's <head>;
  // before the visitor accepts, Google receives this as a cookieless, anonymous ping.
  document.querySelectorAll("a[data-checkout-plan]").forEach(function (link) {
    link.addEventListener("click", function () {
      if (typeof window.gtag !== "function") return;
      window.gtag("event", "begin_checkout", {
        currency: "GBP",
        value: Number(link.getAttribute("data-checkout-value")),
        plan: link.getAttribute("data-checkout-plan"),
        task: "none",
        entry_page: location.pathname
      });
    });
  });
})();

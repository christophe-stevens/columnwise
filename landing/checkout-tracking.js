(function () {
  "use strict";
  // Fires the same begin_checkout GA4 event the in-app license badge sends, for the pricing
  // section's own Gumroad links. Only runs if gtag is already loaded, which only happens once
  // consent.js has loaded it after an explicit consent grant — so this never triggers a
  // network request on its own.
  document.querySelectorAll("a[data-checkout-plan]").forEach(function (link) {
    link.addEventListener("click", function () {
      if (typeof window.gtag !== "function") return;
      window.gtag("event", "begin_checkout", {
        currency: "GBP",
        value: Number(link.getAttribute("data-checkout-value")),
        plan: link.getAttribute("data-checkout-plan")
      });
    });
  });
})();

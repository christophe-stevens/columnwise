/**
 * Local-dev convenience only. In production, the landing pages and the Angular workspace
 * share one origin (a reverse proxy maps /app/* to the Angular build's own root), so every
 * "Open the workspace" link is correctly a root-relative /app/... href.
 *
 * Locally, though, they're two separate dev servers — the landing pages served however
 * you're previewing them (e.g. an editor's built-in static server), and the workspace on
 * `ng serve` at localhost:4200. Two things differ from production there, both handled below:
 *   1. A root-relative /app/ link resolves against whatever's serving the CURRENT page, not
 *      against the Angular dev server, so it needs an explicit origin.
 *   2. `ng serve` has no /app/ route — Angular's router only knows about its own root path.
 *      There's no local reverse proxy standing in for the one production has, so the /app
 *      prefix itself must be stripped, not just re-pointed — otherwise the URL matches no
 *      route at all and the app renders blank.
 *
 * Only rewrites when we're clearly in that split-server local-dev situation (localhost/
 * 127.0.0.1, and not already on port 4200 ourselves) — never touches anything outside
 * localhost, so production is untouched.
 */
(function () {
  "use strict";

  var APP_DEV_PORT = "4200";
  var isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (!isLocalHost || location.port === APP_DEV_PORT) return;

  var appLinks = document.querySelectorAll('a[href^="/app/"]');
  for (var i = 0; i < appLinks.length; i++) {
    var link = appLinks[i];
    var path = link.getAttribute("href");
    var rest = path.slice("/app/".length); // e.g. "?template=split", or "" for a bare /app/
    link.href = "http://" + location.hostname + ":" + APP_DEV_PORT + "/" + rest;
  }
})();

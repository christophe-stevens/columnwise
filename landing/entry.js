/**
 * Lean task pages: the big button is a plain link to /app/?task=...&entry_page=... (works
 * without JavaScript). This script adds two things:
 *
 * 1. Query parameters the visitor arrived with (gclid, utm_*, ...) are copied onto every
 *    link into the workspace, so ad attribution survives the hop into /app/.
 * 2. Dropping a file on the button (or anywhere on the page) opens the workspace with that
 *    file already loaded. The File objects are put in this site's own IndexedDB and the app
 *    reads and deletes them on startup: same origin, same device, nothing is uploaded.
 *    The file's contents and name are never read here.
 *
 * Keep DB / STORE / KEY in sync with src/app/core/file-handoff.ts.
 */
(function () {
  "use strict";

  var DB = "columnwise-handoff";
  var STORE = "files";
  var KEY = "pending";
  var arrival = new URLSearchParams(location.search);

  function appUrl(href, extra) {
    var u = new URL(href, location.href);
    arrival.forEach(function (value, key) {
      if (!u.searchParams.has(key)) u.searchParams.set(key, value);
    });
    if (extra) {
      Object.keys(extra).forEach(function (key) { u.searchParams.set(key, extra[key]); });
    }
    return u.origin === location.origin ? u.pathname + u.search + u.hash : u.href;
  }

  // dev-link-fix.js (loaded first) may already have pointed these at a local dev server;
  // appUrl keeps whatever origin the link has.
  document.querySelectorAll('a[href*="/app/"]').forEach(function (a) {
    a.setAttribute("href", appUrl(a.getAttribute("href")));
  });

  var zone = document.querySelector("[data-task-zone]");
  if (!zone) return;
  var note = document.getElementById("taskZoneNote");

  function storeFiles(files) {
    return new Promise(function (resolve, reject) {
      var req;
      try {
        req = indexedDB.open(DB, 1);
      } catch (e) {
        reject(e);
        return;
      }
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onerror = function () { reject(req.error); };
      req.onsuccess = function () {
        var db = req.result;
        var tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put({ files: files, createdAt: Date.now() }, KEY);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); reject(tx.error); };
      };
    });
  }

  function openWithFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    if (note) note.textContent = "Opening your file…";
    zone.classList.add("is-opening");
    storeFiles(files)
      .then(function () { location.href = appUrl(zone.getAttribute("href"), { handoff: "1" }); })
      .catch(function () {
        // No IndexedDB (some private windows): open the workspace anyway and say why.
        if (note) note.textContent = "Your browser blocked the hand-over. Opening the workspace: drop the file there.";
        setTimeout(function () { location.href = appUrl(zone.getAttribute("href")); }, 1200);
      });
  }

  // The whole page is a drop target, so a slightly-off drop never makes the browser
  // navigate away to the raw file.
  window.addEventListener("dragover", function (e) {
    e.preventDefault();
    zone.classList.add("dragover");
  });
  window.addEventListener("dragleave", function (e) {
    if (e.target === document.documentElement || !e.relatedTarget) zone.classList.remove("dragover");
  });
  window.addEventListener("drop", function (e) {
    e.preventDefault();
    zone.classList.remove("dragover");
    openWithFiles(e.dataTransfer && e.dataTransfer.files);
  });
})();

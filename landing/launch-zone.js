/**
 * Audience/format landing pages: the big "drop your file" zone is a link into the workspace
 * (/app/), which is where the file is actually opened. A static page can't pass a dropped
 * File to the workspace, so if someone drops a file here anyway, we stop the browser from
 * navigating to the raw file and tell them what to do instead. The file is never read here:
 * no FileReader, no fetch, nothing — only its presence is noticed.
 */
(function () {
  "use strict";

  var zones = document.querySelectorAll(".launch-zone");
  if (!zones.length) return;

  // Anywhere on the page: a stray drop must never replace the page with the file itself.
  ["dragover", "drop"].forEach(function (type) {
    window.addEventListener(type, function (e) { e.preventDefault(); });
  });

  zones.forEach(function (zone) {
    var note = document.getElementById(zone.getAttribute("data-note-id") || "");

    zone.addEventListener("dragover", function (e) {
      e.preventDefault();
      zone.classList.add("dragover");
    });
    zone.addEventListener("dragleave", function () { zone.classList.remove("dragover"); });
    zone.addEventListener("drop", function (e) {
      e.preventDefault();
      zone.classList.remove("dragover");
      if (note) {
        note.textContent =
          "Your file hasn't gone anywhere. Click above to open the workspace in this tab, then drop it there.";
      }
    });
  });
})();

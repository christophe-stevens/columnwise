/**
 * Hero video click-to-play facade. No request to YouTube happens until the
 * visitor explicitly clicks — the thumbnail shown beforehand is a local
 * asset (video-offline-thumb.jpg), not hotlinked.
 */
(function () {
  "use strict";

  var facade = document.getElementById("offlineVideoFacade");
  if (!facade) return;

  facade.addEventListener("click", function () {
    var videoId = facade.getAttribute("data-video-id");
    var frame = document.createElement("div");
    frame.className = "video-embed-frame";

    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId) + "?autoplay=1&rel=0";
    iframe.title = facade.getAttribute("aria-label") || "Columnwise video";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
    iframe.allowFullscreen = true;
    iframe.loading = "eager";

    frame.appendChild(iframe);
    facade.replaceWith(frame);
  });
})();

// Run first in every smart page, before the page's own code: the ways out of the frame that the page's policy
// does not hold on its own. The kit needs none of them. The app adds this script to every page it serves; a page
// never has to load it.
//
// 1. A peer connection's traffic is not a `connect-src` request in Chromium, so `webrtc 'block'` is what closes it,
//    and an engine that ignores that directive still finds the constructors gone from the page's world.
// 2. A web view looks a name up, or opens a connection, for `<link rel="preconnect">` and its kin, for a refresh and
//    for a frame that is about to go somewhere, before any policy is asked. A name can carry words. So a hint, a
//    refresh and a frame never come into being here: not by an attribute, not by `createElement`, and not in HTML that
//    is written as text. Ordinary style sheets, `<meta charset>`, `innerHTML` and the rest go on as they are.
//
// This file is the first of three that the app serves as one, `lib/closed.js`: 1. is here, `closed-html.js` reads HTML
// and `closed-tools.js` closes the page's tools. The app does the same to the page's own HTML before it serves it
// (`smart/closing.rs`), by the same rules, held together by `test-support/closing-cases.json`. Leading the frame itself away is for the page around this
// one to stop (`door.html`).
(function () {
  "use strict";

  var WAYS_OUT = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport", "WebSocketStream", "PaymentRequest", "PresentationRequest", "XSLTProcessor"];

  function takeAway(target, name) {
    try {
      Object.defineProperty(target, name, { value: undefined, writable: false, configurable: false });
    } catch (e) {
      try {
        target[name] = undefined;
      } catch (e2) {
        // Left as it is: there is nothing more to try.
      }
    }
  }

  WAYS_OUT.forEach(function (name) {
    takeAway(window, name);
  });
})();

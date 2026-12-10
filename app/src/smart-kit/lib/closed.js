// Run first in every smart page, before the page's own code: the ways out of the frame that the page's policy
// does not hold on its own. A peer connection's traffic is not a `connect-src` request in Chromium, so
// `webrtc 'block'` is what closes it, and an engine that ignores that directive still finds these gone from
// the page's world. (A frame the page makes inside itself is a world of its own; the policy is the wall there.)
// The kit needs none of them. The app adds this script to every page it serves; a page never has to load it.
(function () {
  "use strict";

  var WAYS_OUT = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"];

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

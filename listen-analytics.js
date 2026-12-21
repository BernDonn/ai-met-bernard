/* First-party aggregate podcast playback meting: alleen afspeeltijd en starts,
   geen cookies, geen opslag, geen bezoekers-ID's. */
(function (root) {
  'use strict';
  var EDITION = 'ai-met-bernard';
  var TRACK = 1;
  var ENDPOINT = 'https://mac-mini.tail58fa21.ts.net/listen';

  function uuid() {
    if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    var b = new Uint8Array(16);
    root.crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function tracker(audio, send, now) {
    now = now || function () { return performance.now(); };
    var active = false, started = false, pendingStart = 0, seconds = 0;
    var position = 0, clock = now();
    function baseline() { position = audio.currentTime || 0; clock = now(); }
    function sample() {
      var t = now(), p = audio.currentTime || 0;
      var wall = (t - clock) / 1000, delta = p - position;
      // Negeer seeksprongen; begrens lange gaten in plaats van tijd te verzinnen.
      if (active && !audio.seeking && wall > 0 && wall <= 5 && delta > 0 && delta <= wall * (audio.playbackRate || 1) + 0.75) {
        seconds += Math.min(wall, delta / (audio.playbackRate || 1));
        if (!started) { started = true; pendingStart = 1; }
      }
      position = p; clock = t;
    }
    function flush() {
      sample();
      if (seconds >= 0.001 || pendingStart) {
        send({ edition: EDITION, track: TRACK, starts: pendingStart, milliseconds: Math.min(60000, Math.round(seconds * 1000)) });
        seconds = 0; pendingStart = 0;
      }
    }
    function stop() { flush(); active = false; baseline(); }
    audio.addEventListener('playing', function () { active = true; baseline(); });
    ['pause', 'waiting', 'stalled', 'ended', 'error', 'emptied'].forEach(function (ev) { audio.addEventListener(ev, stop); });
    audio.addEventListener('ended', function () { started = false; }); // opnieuw afspelen = nieuwe luistersessie
    audio.addEventListener('seeking', function () { active = false; baseline(); });
    audio.addEventListener('seeked', function () { active = !audio.paused && !audio.ended && audio.readyState >= 3; baseline(); });
    audio.addEventListener('ratechange', baseline);
    audio.addEventListener('timeupdate', sample);
    return { sample: sample, flush: flush };
  }

  function attach(audio) {
    var checkbox = document.getElementById('listen-metrics');
    var blocked = navigator.doNotTrack === '1' || root.doNotTrack === '1' || navigator.globalPrivacyControl === true;
    if (checkbox) { checkbox.checked = !blocked; checkbox.disabled = blocked; }
    var enabled = !blocked && (!checkbox || checkbox.checked);
    var meter = tracker(audio, function (event) {
      if (!enabled) return;
      var payload = { edition: event.edition, track: event.track, starts: event.starts, milliseconds: event.milliseconds, id: uuid() };
      if (typeof root.__PODCAST_ANALYTICS_TEST__ === 'string') payload.test = root.__PODCAST_ANALYTICS_TEST__;
      var body = JSON.stringify(payload);
      // credentials:omit; text/plain is CORS-safelisted en houdt keepalive zonder preflight.
      fetch(ENDPOINT, { method: 'POST', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: body }).catch(function () {});
    });
    if (checkbox) checkbox.addEventListener('change', function () { meter.flush(); enabled = checkbox.checked && !blocked; });
    setInterval(function () { meter.sample(); }, 1000);
    setInterval(function () { meter.flush(); }, 15000);
    document.addEventListener('visibilitychange', function () { meter.flush(); });
    root.addEventListener('pagehide', function () { meter.flush(); });
    return meter;
  }

  root.PodcastAnalytics = { tracker: tracker, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PodcastAnalytics;
})(typeof window === 'undefined' ? globalThis : window);

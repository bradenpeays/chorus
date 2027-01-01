// A stand-in for YouTube's player, so the game's own logic can be tested quickly and without the internet.
// It is never part of the game. check-clips.mjs is the one that uses the real YouTube.
window.YT = {Player: class {
  constructor(el, o) {
    this.o = o; this.state = -1; this.base = 0; this.since = 0; this.calls = [];
    const f = document.createElement("iframe"); f.srcdoc = "<body style='background:#222'>"; f.width = f.height = "100%";
    el.replaceWith(f); this.f = f; window.__yt = this; this.load(o.videoId, o.playerVars.start || 0);
    setTimeout(() => o.events.onReady(), 30);
  }
  load(id, at) { this.id = id; this.base = at; this.since = 0; this.state = 5; }
  set(s) { this.state = s; this.o.events.onStateChange({data: s}); }
  getIframe() { return this.f; }
  getPlayerState() { return this.state; }
  getCurrentTime() { return this.base + (this.since ? (performance.now() - this.since) / 1000 : 0); }
  cueVideoById({videoId, startSeconds}) { this.load(videoId, startSeconds); this.set(5); }
  seekTo(t) { this.base = t; if (this.since) this.since = performance.now(); }
  mute() { this.silent = true; this.calls.push(["mute"]); }
  unMute() { this.silent = false; this.calls.push(["unmute"]); }
  playVideo() {
    this.calls.push(["play", this.id, this.getCurrentTime()]);
    if (window.__refuse) return setTimeout(() => this.o.events.onError({data: 150}), 50);
    const wait = window.__advert || 60; this.set(3);              // __advert: how long an ad or a slow start holds things up
    setTimeout(() => { this.since = performance.now(); this.set(1); }, wait);
  }
  pauseVideo() { this.calls.push(["pause", this.id, this.getCurrentTime()]); if (this.since) { this.base = this.getCurrentTime(); this.since = 0; } this.set(2); }
}};
setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);

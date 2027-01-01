// A stand-in for YouTube's player, so the game's own logic can be tested quickly and without the internet.
// Like Safari, it refuses sound when the song isn't loaded at the moment of the tap.
// It is never part of the game. check-clips.mjs is the one that uses the real YouTube.
window.YT = {Player: class {
  constructor(el, o) {
    this.o = o; this.state = -1; this.base = 0; this.since = 0; this.calls = []; this.muted = !!o.playerVars.mute; this.loaded = false;
    const f = document.createElement("iframe"); f.srcdoc = "<body style='background:#222'>"; f.width = f.height = "100%";
    el.replaceWith(f); this.f = f; window.__yt = this; (window.__made ??= []).push(o.videoId); this.load(o.videoId, o.playerVars.start || 0);
    if (!window.__never) setTimeout(() => { if (this.gone) return; o.events.onReady(); if (o.playerVars.autoplay) this.silent(); }, 30);     // __never: a player that never finishes loading
  }
  silent() {
    if (window.__refuse) return setTimeout(() => this.gone || this.o.events.onError({data: 150}), 50);
    if (window.__lowpower) { setTimeout(() => { this.loaded = true; }, 200); return this.o.events.onAutoplayBlocked(); }     // __lowpower: a phone that won't even start it silently
    this.set(3); setTimeout(() => { if (this.gone) return; this.loaded = true; this.since = performance.now(); this.set(1); }, 60);
  }
  mute() { this.muted = true; }
  unMute() { this.muted = false; }
  getVideoLoadedFraction() { return this.loaded ? .5 : 0; }
  load(id, at) { this.id = id; this.base = at; this.since = 0; this.state = 5; }
  destroy() { this.gone = true; this.since = 0; this.f.remove(); }
  set(s) { if (this.gone) return; this.state = s; this.o.events.onStateChange({data: s}); }
  getIframe() { return this.f; }
  getPlayerState() { return this.state; }
  getCurrentTime() { return this.base + (this.since ? (performance.now() - this.since) / 1000 : 0); }
  seekTo(t) { this.base = t; if (this.since) this.since = performance.now(); }
  playVideo() {
    if (this.muted) return this.silent();
    this.calls.push(["play", this.id, this.getCurrentTime()]);
    if (window.__refuse) return setTimeout(() => this.o.events.onError({data: 150}), 50);
    if (window.__black) return;                                  // __black: it takes the tap and then nothing happens
    if (!this.loaded || window.__late > 0) { window.__late--; this.set(3); return this.o.events.onAutoplayBlocked(); }     // __late: how many taps come too late for sound
    if (window.__ad) { const at = this.base, ms = window.__ad; window.__ad = 0; this.set(-1); this.base = 0; this.since = performance.now(); return setTimeout(() => { this.base = at; this.since = 0; this.playVideo(); }, ms); }     // __ad: a real ad, whose own time runs while the song waits
    const wait = window.__advert || 60; this.set(3);              // __advert: how long an ad or a slow start holds things up
    setTimeout(() => { this.since = performance.now(); this.set(1); }, wait);
  }
  pauseVideo() {
    if (!this.muted) this.calls.push(["pause", this.id, this.getCurrentTime()]);
    if (this.since) { this.base = this.getCurrentTime(); this.since = 0; } this.set(2);
  }
}};
setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);

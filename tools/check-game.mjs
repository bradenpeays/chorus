// Checks the rules, both screens and the clip timer. Run with: npm test
// YouTube is replaced by stand-in.js here. For the real songs, run: npm run clips
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), file = path.join(here, "..", "index.html");
const page_ = () => fs.readFileSync(file), stub = fs.readFileSync(path.join(here, "stand-in.js"), "utf8");
const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html; charset=utf-8"); r.end(page_()); }).listen(0, "127.0.0.1");
await new Promise(r => srv.on("listening", r));
const URL_ = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({channel: "chrome", headless: true, args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"]});

let passed = 0; const failed = [];
const ok = (name, good, more = "") => { good ? passed++ : failed.push(name + (more ? `: ${more}` : "")); };
async function open({w = 1366, h = 768, touch = false, url = URL_} = {}) {
  const c = await browser.newContext({viewport: {width: w, height: h}, hasTouch: touch, isMobile: touch, reducedMotion: "reduce"});
  await c.route(/youtube\.com|ytimg\.com|google/, r => r.request().url().includes("iframe_api") ? r.fulfill({contentType: "text/javascript", body: stub}) : r.abort());
  await c.route("https://bradenpeays.github.io/chorus/**", r => r.fulfill({contentType: "text/html; charset=utf-8", body: page_()}));
  const p = await c.newPage(); p.errors = []; p.on("pageerror", e => p.errors.push(e.message));
  await p.goto(url); await p.waitForFunction(() => window.__chorus);
  return p;
}
const start = async (p, cfg = {}) => p.evaluate(cfg => { const C = __chorus; Object.assign(C.G.cfg, cfg); C.begin(); C.save(); C.show(); C.cue(); }, cfg);
const clip = (p, state) => p.waitForFunction(s => __chorus.clip.state === s, state, {timeout: 9000});
// Put a known position on the table: lines are lists of years, cur is the year of the song being played, already heard.
const table = (p, lines, cur, more = {}) => p.evaluate(([lines, cur, more]) => {
  const C = __chorus, G = C.G, used = new Set(), take = y => { const s = C.SONGS.find(s => s.year === y && !used.has(s.yt)); if (!s) throw Error("no song for " + y); used.add(s.yt); return s.yt; };
  const c = take(cur); G.teams.forEach((t, i) => t.line = lines[i].map(take));
  G.cur = c; G.deck = C.SONGS.map(s => s.yt).filter(x => !used.has(x)); G.out = []; G.turn = more.turn || 0; G.phase = "turn";
  Object.assign(G, {mark: {}, order: [], named: {}, heard: true, won: null});
  if (more.tokens) G.teams.forEach((t, i) => t.tokens = more.tokens[i]);
  C.save(); C.show();
}, [lines, cur, more]);
const state = p => p.evaluate(() => { const G = __chorus.G; return {phase: G.phase, turn: G.turn, won: G.won, tokens: G.teams.map(t => t.tokens), sizes: G.teams.map(t => t.line.length), years: G.teams.map(t => t.line.map(id => __chorus.SONGS.find(s => s.yt === id).year)), out: G.out.length, cur: G.cur}; });
const tap = (p, sel) => p.locator(sel).first().click();
const slot = (p, s) => tap(p, `[data-do=slot][data-s="${s}"]`);
const answer = async p => { await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); };

const tests = {
  async "song list"() {
    const p = await open(), L = await p.evaluate(() => __chorus.SONGS);
    ok("enough songs", L.length >= 100, L.length);
    ok("no video used twice", new Set(L.map(s => s.yt)).size === L.length);
    const names = L.map(s => (s.title + "|" + s.artist).toLowerCase()); ok("no song listed twice", new Set(names).size === L.length);
    for (const s of L) ok(`${s.title} is filled in`, /^[\w-]{11}$/.test(s.yt) && s.year > 1940 && s.year < 2030 && Number.isInteger(s.clipStart) && s.clipStart >= 0 && s.title && s.artist, JSON.stringify(s));
    return p;
  },
  async "six songs in a row"() {
    const p = await open({w: 390, h: 844, touch: true}); await p.evaluate(() => { __chorus.G.cfg.clip = 1; }); await p.click("[type=submit]"); const heard = [];
    for (let n = 1; n <= 6; n++) {
      await clip(p, "ready"); ok(`song ${n}: nothing to place until it has played`, await p.locator(".slot").count() === 0);
      ok(`song ${n}: the answer isn't on the page`, await p.evaluate(() => { const s = __chorus.SONGS.find(s => s.yt === __chorus.G.cur), t = document.querySelector("#song").innerText; return !t.includes(s.title) && !t.includes(s.artist); }));
      ok(`song ${n}: loaded, silent and waiting`, await p.evaluate(() => __yt.loaded && __yt.muted && __yt.state === 2 && !__yt.calls.length));
      await tap(p, "#play"); await clip(p, "on"); ok(`song ${n}: with sound`, await p.evaluate(() => !__yt.muted));
      ok(`song ${n}: the video is on screen`, await p.evaluate(() => { const b = document.querySelector("#yt iframe").getBoundingClientRect(); return getComputedStyle(document.querySelector("#yt")).opacity === "1" && b.height >= 199 && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).tagName === "IFRAME"; }));
      await clip(p, "done"); const r = await p.evaluate(() => { const s = __chorus.SONGS.find(s => s.yt === __chorus.G.cur), c = __yt.calls.find(c => c[0] === "play"); return {made: __made.length, last: __made.at(-1), cur: s.yt, played: c[1], off: c[2] - s.clipStart, frames: document.querySelectorAll("#yt iframe").length}; });
      heard.push(r.cur); ok(`song ${n}: a new player, and only one`, r.made === n && r.frames === 1 && r.last === r.cur && r.played === r.cur && Math.abs(r.off) < .5, JSON.stringify(r));
      await slot(p, 0); await answer(p);
    }
    ok("six different songs", new Set(heard).size === 6);
    return p;
  },
  async "a tap that comes too late"() { // what Safari does when a song is slow: this is what made the second video black
    const p = await open({w: 390, h: 844, touch: true}); await start(p, {clip: 10}); await clip(p, "ready"); await p.evaluate(() => { window.__late = 1; }); await tap(p, "#play");
    await p.waitForFunction(() => document.querySelector("#cover-big").textContent === "Tap once more"); ok("the cover is back, not a dead video", await p.evaluate(() => { const b = document.querySelector("#play").getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest("#play"); }));
    await tap(p, "#play"); await clip(p, "on"); ok("the second tap plays it from the right second", await p.evaluate(() => Math.abs(__yt.getCurrentTime() - __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart) < 1 && !__yt.muted)); await tap(p, "[data-do=stop]"); ok("and the cover goes back to normal", await p.locator("#cover-big").textContent() === "Play again");
    await tap(p, "#swap"); await clip(p, "ready"); await p.evaluate(() => { window.__late = 9; }); await tap(p, "#play"); await p.waitForFunction(() => __chorus.clip.again); await tap(p, "#play"); await p.waitForFunction(() => /Not playing/.test(document.querySelector("#say").textContent)); ok("after two it shows the way out", await p.locator("[data-do=outside]").isVisible());
    await p.evaluate(() => { window.__late = 0; window.__lowpower = true; }); await tap(p, "[data-do=reload]"); const t0 = Date.now(); await clip(p, "ready"); ok("a phone that won't start silently still loads the song, and soon", await p.evaluate(() => __yt.loaded) && Date.now() - t0 < 2500, Date.now() - t0); await tap(p, "#play"); await clip(p, "on"); ok("and one tap is enough there", true);
    return p;
  },
  async "an ad before the song"() {
    const p = await open(); await start(p, {clip: 10}); await clip(p, "ready"); await p.evaluate(() => { __chorus.G.cfg.clip = 2; window.__ad = 7500; }); await p.click("#play");
    await p.waitForFunction(() => /playing an ad/.test(document.querySelector("#say").textContent)); await p.waitForTimeout(6300); ok("it still says it's an ad, not that something is wrong", await p.evaluate(() => /playing an ad/.test(document.querySelector("#say").textContent) && !document.querySelector("[data-do=reload]")));
    await clip(p, "on"); ok("then the song starts where it should", await p.evaluate(() => Math.abs(__yt.getCurrentTime() - __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart) < 1 && __chorus.clip.heard < 1 && !document.querySelector("#say").textContent)); await clip(p, "done"); ok("and the ad didn't eat the clip", await p.evaluate(() => Math.abs(__yt.calls.at(-1)[2] - __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart - 2) < .5));
    return p;
  },
  async "a black video"() {
    const p = await open(); await start(p, {clip: 10}); await clip(p, "ready"); await p.evaluate(() => { window.__black = true; }); await p.click("#play");
    await p.waitForFunction(() => /Not playing/.test(document.querySelector("#say").textContent), null, {timeout: 8000}); ok("it offers help", await p.locator("[data-do=reload]").isVisible() && await p.locator("[data-do=outside]").isVisible());
    const href = await p.locator("[data-do=outside]").getAttribute("href"), want = await p.evaluate(() => { const s = __chorus.SONGS.find(s => s.yt === __chorus.G.cur); return `https://www.youtube.com/watch?v=${s.yt}&t=${s.clipStart}s`; }); ok("YouTube opens at the right second", href === want, href);
    await p.evaluate(() => { window.__black = false; }); await tap(p, "[data-do=reload]"); await clip(p, "ready"); ok("loading it again keeps the song", await p.evaluate(() => __made.length === 2 && __made[0] === __made[1])); await p.click("#play"); await clip(p, "on"); ok("and then it plays", await p.locator("#say").textContent() === "");
    return p;
  },
  async "stealing"() {
    const p = await open(); await start(p, {teams: 3, tokens: true});
    await table(p, [[1985, 2005], [1990], [2000]], 1995);
    await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]');
    ok("a taken spot can't be picked by a rival", await p.locator('[data-do=slot][data-s="0"]').isDisabled());
    await slot(p, 1); await tap(p, '[data-do=steal][data-i="2"]');
    ok("two rivals can't share a spot", await p.locator('[data-do=slot][data-s="1"]').isDisabled());
    await slot(p, 2); await answer(p);
    let s = await state(p); ok("the right rival gets the song", s.sizes.join() === "2,2,1", s.sizes.join()); ok("both rivals pay a token", s.tokens.join() === "2,1,1", s.tokens.join());
    ok("the stolen song lands in order", s.years[1].join() === "1990,1995"); ok("play moves on", s.turn === 1);
    await table(p, [[1985, 2005], [1990], [2000]], 1995, {tokens: [2, 2, 2]});
    await slot(p, 1); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 0); await answer(p);
    s = await state(p); ok("a wrong steal still costs a token", s.tokens.join() === "2,1,2" && s.sizes.join() === "3,1,1", s.tokens.join() + " " + s.sizes.join());
    await table(p, [[1985, 2005], [1990], [2000]], 1995, {tokens: [2, 0, 2]}); await slot(p, 0);
    ok("no tokens, no steal", await p.locator('[data-do=steal][data-i="1"]').count() === 0);
    await answer(p); s = await state(p); ok("a missed song goes out", s.out === 1 && s.sizes.join() === "2,1,1");
    await table(p, [[2018, 2022], [1990], [2000]], 2018, {tokens: [2, 2, 2]}); await slot(p, 2); await tap(p, '[data-do=steal][data-i="2"]'); await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 1); await answer(p);
    ok("when two rivals are right, the quickest gets it", (await state(p)).sizes.join() === "2,1,2", (await state(p)).sizes.join());
    await table(p, [[1985, 2005], [1990], [2000]], 1995, {tokens: [2, 2, 2]}); await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 1); await tap(p, '[data-do=steal][data-i="1"]'); await answer(p); s = await state(p); ok("a steal can be taken back", s.tokens.join() === "2,2,2" && s.sizes.join() === "2,1,1", s.tokens.join());
    return p;
  },
  async "same year, naming and the token limit"() {
    const p = await open(); await start(p, {teams: 2, tokens: true});
    for (const at of [0, 1]) { await table(p, [[2018], [1990]], 2018); await slot(p, at); await answer(p); ok(`same year counts on side ${at}`, (await state(p)).sizes[0] === 2); }
    const named = async () => { await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=named]"); await tap(p, "[data-do=settle]"); };
    await table(p, [[1990], [2000]], 2018, {tokens: [2, 2]}); await slot(p, 0); await named();
    let s = await state(p); ok("naming earns a token even in the wrong spot", s.tokens[0] === 3 && s.sizes[0] === 1);
    await table(p, [[1990], [2000]], 2018, {tokens: [5, 2]}); await slot(p, 1); await named(); ok("never more than five tokens", (await state(p)).tokens[0] === 5);
    await table(p, [[1990], [2000]], 2018, {tokens: [1, 2]}); const was = (await state(p)).cur; await tap(p, "#swap"); s = await state(p); ok("a skip costs one and keeps the turn", s.tokens[0] === 0 && s.cur !== was && s.turn === 0);
    await clip(p, "ready"); ok("no skip without a token", !(await p.locator("#swap").isVisible()));
    return p;
  },
  async "the plain game"() {
    const p = await open(); await start(p, {teams: 2}); await table(p, [[1990], [2000]], 2018);
    ok("no tokens anywhere", await p.locator(".tok,[data-do=steal],[data-do=named]").count() === 0); ok("no answer button until a spot is picked", await p.locator("[data-do=reveal]").count() === 0);
    await slot(p, 0); await tap(p, "[data-do=reveal]"); ok("it says it was wrong", /Not quite/.test(await p.locator(".verdict").textContent())); await tap(p, "[data-do=unreveal]"); await slot(p, 1); await tap(p, "[data-do=reveal]"); ok("a mis-tap can be fixed", /Right/.test(await p.locator(".verdict").textContent())); await tap(p, "[data-do=settle]");
    let s = await state(p); ok("the song is kept and play moves on", s.sizes.join() === "2,1" && s.turn === 1 && s.tokens.join() === "2,2");
    await clip(p, "ready"); await tap(p, "#swap"); const t = await state(p); ok("a different song is free", t.cur !== s.cur && t.turn === 1 && t.tokens.join() === "2,2");
    await table(p, [[1985, 1990, 1995, 2000, 2005, 2008, 2010, 2012, 2015], [2001]], 2018); await slot(p, 9); await tap(p, "[data-do=reveal]"); ok("it says the game is over", /who won/.test(await p.locator("[data-do=settle]").textContent())); await tap(p, "[data-do=settle]"); s = await state(p); ok("first to ten wins", s.phase === "end" && s.won === 0 && /Team 1 wins/.test(await p.locator("h2:visible").textContent()));
    await tap(p, "[data-do=again]"); ok("play again deals a new game", (await state(p)).sizes.join() === "1,1");
    return p;
  },
  async "all together"() {
    const p = await open(); await p.locator("[name=teams][value='1']").evaluate(e => e.click()); ok("it says what one team means", /Everyone plays together/.test(await p.locator("form").textContent())); await start(p, {goal: 5, tokens: true});
    ok("one timeline", (await state(p)).sizes.join() === "1"); await table(p, [[1990, 1995, 2000, 2005]], 2018); await slot(p, 4); ok("nobody to steal", await p.locator("[data-do=steal],.tok").count() === 0); await answer(p); const s = await state(p); ok("a full window ends it", s.phase === "end" && s.won === 0);
    return p;
  },
  async "hundreds of whole games"() {
    const p = await open();
    const r = await p.evaluate(() => {
      const C = __chorus, bad = [], R = n => Math.floor(Math.random() * n), year = id => C.SONGS.find(s => s.yt === id).year; let done = 0, turns = 0; const settle = C.settle;
      for (let g = 0; g < 250 && bad.length < 5; g++) {
        const cfg = C.G.cfg; cfg.teams = 1 + g % 6; cfg.goal = [5, 7, 10][R(3)]; cfg.tokens = g % 2 === 0; C.begin(); let guard = 0;
        while (C.G.phase !== "end" && guard++ < 1500) {
          const G = C.G; turns++; const t = G.teams[G.turn], spots = t.line.length + 1, used = cfg.tokens && cfg.teams > 1;
          const all = [...G.teams.flatMap(t => t.line), ...G.deck, ...G.out, G.cur]; if (new Set(all).size !== all.length || all.length !== C.SONGS.length) { bad.push("a song was lost or doubled"); break; }
          if (G.teams.some(t => t.tokens < 0 || t.tokens > 5 || (!used && t.tokens !== 2))) { bad.push("tokens out of range"); break; }
          if (G.teams.some(t => t.line.some((id, i) => i && year(id) < year(t.line[i - 1])))) { bad.push("a timeline is out of order"); break; }
          const before = JSON.stringify(C.pub()), s = C.SONGS.find(s => s.yt === G.cur);
          if (before.includes(s.yt) || before.includes(JSON.stringify(s.title)) || before.includes(JSON.stringify(s.artist))) { bad.push("the TV was told the answer: " + s.title); break; }
          G.mark = {[G.turn]: R(spots)}; G.order = [];
          if (used) G.teams.forEach((x, i) => { const at = R(spots); if (i !== G.turn && x.tokens > 0 && R(3) === 0 && !Object.values(G.mark).includes(at)) { G.mark[i] = at; G.order.push(i); } });
          G.phase = "reveal"; G.named[G.turn] = R(2) === 0;
          // the rules again, written a second way
          const y = s.year, L = t.line.map(year), fit = k => L.slice(0, k).every(v => v <= y) && L.slice(k).every(v => v >= y);
          const want = fit(G.mark[G.turn]) ? G.turn : (G.order.find(i => fit(G.mark[i])) ?? null), size = want == null ? 0 : G.teams[want].line.length;
          if (C.verdict().to !== want) { bad.push("verdict differs"); break; }
          settle(); if (want != null && C.G.teams[want].line.length !== size + 1) { bad.push("the song went to the wrong team"); break; }
        }
        if (C.G.phase === "end") { done++; if (C.G.won == null || C.G.teams[C.G.won].line.length !== cfg.goal) bad.push("it ended without a winner"); } else if (!bad.length) bad.push("a game never ended");
      }
      return {bad, done, turns};
    });
    ok("whole games keep the rules", !r.bad.length && r.done === 250, JSON.stringify(r)); console.log(`  ${r.done} games, ${r.turns} turns`);
    return p;
  },
  async "the clip stops by itself"() {
    const p = await open(); await start(p, {clip: 10}); await clip(p, "ready");
    await p.evaluate(() => { __chorus.G.cfg.clip = 2; window.__advert = 1500; });
    await p.click("#play"); await clip(p, "done");
    const c = await p.evaluate(() => ({calls: __yt.calls, at: __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart, id: __chorus.G.cur, lab: document.querySelector("#cover-big").textContent}));
    const a = c.calls.find(x => x[0] === "play"), z = c.calls.find(x => x[0] === "pause"); ok("it plays the right song from the right second", a[1] === c.id && Math.abs(a[2] - c.at) < .6, JSON.stringify(c));
    ok("it stops on time, and a slow start doesn't eat the clip", Math.abs(z[2] - c.at - 2) < .35, z[2] - c.at); ok("it can be played again", c.lab === "Play again", c.lab);
    await p.evaluate(() => { window.__advert = 60; }); await p.click("#play"); await clip(p, "on"); ok("again means from the start", await p.evaluate(() => Math.abs(__yt.getCurrentTime() - __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart) < 1)); await tap(p, "[data-do=stop]"); ok("Stop works", await p.evaluate(() => __chorus.clip.state === "done" && __yt.state === 2));
    await p.click("#play"); await clip(p, "on"); await slot(p, 0); ok("picking a spot doesn't stop the song", await p.evaluate(() => __chorus.clip.state === "on")); await tap(p, "[data-do=reveal]"); ok("showing the answer does", await p.evaluate(() => __yt.state === 2));
    await tap(p, "[data-do=settle]"); await clip(p, "ready"); await p.keyboard.press("Space"); await clip(p, "on"); await p.keyboard.press("Space"); ok("the space bar plays and stops", await p.evaluate(() => __chorus.clip.state === "done"));
    return p;
  },
  async "YouTube says no"() {
    const p = await open(); await start(p); await clip(p, "ready"); await p.evaluate(() => { window.__refuse = true; window.__opened = []; window.open = u => { __opened.push(u); return {}; }; });
    await p.click("#play"); await clip(p, "bad"); ok("it says so", /YouTube/.test(await p.locator("#say").textContent())); ok("another song is one tap away", await p.locator("#swap").isVisible()); await p.click("#play");
    const r = await p.evaluate(() => { const s = __chorus.SONGS.find(s => s.yt === __chorus.G.cur); return [__opened[0], `https://www.youtube.com/watch?v=${s.yt}&t=${s.clipStart}s`]; }); ok("it opens YouTube at the right second", r[0] === r[1], r.join(" ")); ok("and the turn can go on", await p.locator(".slot").count() === 2);
    await p.evaluate(() => { window.__refuse = false; }); await tap(p, "#swap"); await clip(p, "ready"); await p.click("#play"); await clip(p, "on"); ok("the next song plays in the page", true);
    return p;
  },
  async "the TV keeps up"() {
    const p = await open(); await start(p, {teams: 2}); await table(p, [[1985, 2005], [1990]], 1995);
    const t = await p.context().newPage(); t.errors = []; t.on("pageerror", e => t.errors.push(e.message)); await t.goto(URL_ + "#audience"); await t.waitForSelector(".rose");
    const s = await p.evaluate(() => __chorus.SONGS.find(s => s.yt === __chorus.G.cur)); ok("the TV keeps the secret", !(await t.locator("#tv").innerHTML()).includes(s.title) && !(await t.evaluate(() => localStorage.getItem("chorus:tv"))).includes(s.title), s.title); ok("no tokens on the TV", await t.locator(".tok").count() === 0);
    await p.waitForFunction(() => /TV is on/.test(document.body.innerText), null, {timeout: 4000}); ok("the host knows the TV is on", true);
    await slot(p, 1); await t.waitForSelector(".mark"); await tap(p, "[data-do=reveal]"); await t.waitForFunction(x => document.body.innerText.includes(x), s.title, {timeout: 3000}); ok("the TV shows the answer", (await t.locator(".year").textContent()) === "1995");
    await t.reload(); await t.waitForFunction(x => document.body.innerText.includes(x), s.title, {timeout: 3000}); ok("the TV survives a refresh", true);
    const o = await t.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]); ok("the TV never scrolls", o[0] <= 0 && o[1] <= 0, o.join()); p.errors.push(...t.errors);
    return p;
  },
  async "closing and coming back"() {
    const p = await open(); await start(p); await table(p, [[1990], [2000]], 2018); await slot(p, 1); const a = await state(p); await p.reload(); await p.waitForFunction(() => window.__chorus); ok("the game is still there", JSON.stringify(a) === JSON.stringify(await state(p))); await clip(p, "ready"); ok("and the song is ready again", true);
    for (const junk of ["{", "{}", '{"phase":"turn"}', '{"cfg":{"teams":2,"names":[]},"teams":[{"line":["x"]}]}', "null", "[]"]) { await p.evaluate(j => localStorage.setItem("chorus:game2", j), junk); await p.reload(); await p.waitForFunction(() => window.__chorus); ok(`damaged save ${junk} starts fresh`, (await state(p)).phase === "setup"); }
    return p;
  },
  async "the start page"() {
    const p = await open(); ok("one choice and a button", await p.locator("form .seg:visible").count() === 1 && await p.locator("form button:visible").count() === 1);
    await p.locator("[name=teams][value='3']").evaluate(e => e.click()); await p.click("summary"); ok("a name for each team", await p.locator("[data-team]").count() === 3); await p.locator("[name=goal][value='5']").evaluate(e => e.click()); ok("settings stay open", await p.locator("[data-team]").first().isVisible()); ok("the steps follow the goal", /First to 5/.test(await p.locator(".how").textContent()));
    await p.fill('[data-team="0"]', '<img src=x onerror="window.hacked=1">'); await p.fill('[data-team="1"]', "   "); await p.click("[type=submit]"); await p.waitForSelector(".strip"); ok("a team name can't run code", !(await p.evaluate(() => window.hacked))); ok("an empty name gets one", await p.evaluate(() => __chorus.G.teams[1].name === "Team 2"));
    await tap(p, "[data-do=reset]"); ok("ending takes two taps", (await state(p)).phase === "turn"); await tap(p, "[data-do=reset]"); ok("and then it ends", (await state(p)).phase === "setup"); ok("no video left running", await p.locator("#yt iframe").count() === 0);
    return p;
  },
  async "opened as a file"() {
    const p = await open({url: "file://" + file}); await start(p, {clip: 10}); const f = await p.waitForSelector('iframe[src*="#player"]'); ok("the player is borrowed from the live page", !!f); await p.evaluate(() => { __chorus.G.cfg.clip = 2; });
    for (const n of [1, 2]) {
      await clip(p, "ready"); await p.click("#play"); await clip(p, "on"); await clip(p, "done");
      const fr = p.frames().find(f => f.url().includes("#player")), c = await fr.evaluate(() => __yt.calls), s = await p.evaluate(() => __chorus.SONGS.find(s => s.yt === __chorus.G.cur)), z = c.find(x => x[0] === "pause"); ok(`song ${n} plays there and stops on time`, z && z[1] === s.yt && Math.abs(z[2] - s.clipStart - 2) < .6, JSON.stringify(c));
      await slot(p, 0); await answer(p);
    }
    return p;
  }
};
// Every screen at every size: nothing sideways, nothing too small to tap.
for (const [w, h, touch] of [[320, 568, true], [360, 740, true], [390, 844, true], [844, 390, true], [768, 1024, true], [1024, 700, false], [1366, 768, false], [1920, 1080, false]])
  tests[`${w} by ${h}`] = async () => {
    const p = await open({w, h, touch}), look = async what => {
      const r = await p.evaluate(touch => ({over: document.documentElement.scrollWidth - innerWidth, out: [...document.querySelectorAll(".screen,.strip,.btn,.who,h2,h3")].filter(e => e.getBoundingClientRect().right > innerWidth - 8).length, small: touch ? [...document.querySelectorAll("button,summary,.seg label,a")].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.height < 40 || b.width < 36); }).map(e => e.textContent.trim().slice(0, 24) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)) : []}), touch);
      ok(`${w}: ${what} fits`, r.over <= 0 && !r.out, r.over + " " + r.out); ok(`${w}: ${what} is easy to tap`, !r.small.length, r.small.slice(0, 4).join(" | "));
    };
    await look("the start"); ok(`${w}: Start needs no scrolling`, h < 500 || await p.evaluate(() => document.querySelector("[type=submit]").getBoundingClientRect().bottom <= innerHeight)); await p.click("summary"); await look("settings"); await start(p, {teams: 6, tokens: true}); await clip(p, "ready"); await look("play");
    await table(p, [[1957, 1965, 1972, 1981, 1988, 1997, 2004, 2011, 2018], [1990], [2000], [2001], [2002], [2003]], 1995, {tokens: [5, 5, 3, 5, 2, 0]}); await look("a late turn"); await slot(p, 2); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 5); await look("a steal"); await tap(p, "[data-do=reveal]"); await look("the answer");
    await p.evaluate(() => { const G = __chorus.G; G.phase = "end"; G.won = 0; __chorus.save(); __chorus.show(); }); await look("the end"); return p;
  };

const only = process.argv[2], list = Object.entries(tests).filter(([n]) => !only || n.includes(only)), run = async () => { for (let t; (t = list.shift());) { try { const p = await t[1](); ok(`${t[0]}: no script errors`, !p.errors.length, p.errors.join(" | ")); await p.context().close(); } catch (e) { failed.push(`${t[0]}: ${e.message.split("\n").slice(0, 3).join(" ")}`); } } };
await Promise.all(Array.from({length: 5}, run)); await browser.close(); srv.close();
console.log(`${passed} checks passed${failed.length ? `, ${failed.length} failed:\n- ${failed.join("\n- ")}` : ""}`); process.exit(failed.length ? 1 : 0);

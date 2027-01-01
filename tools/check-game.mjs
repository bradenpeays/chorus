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
const teams = (...levels) => levels.map((level, i) => ({name: ["Red", "Blue", "Green", "Gold", "Teal", "Plum"][i], level}));
// Put a known position on the table: lines are lists of years, cur is the year of the song being played.
const table = (p, lines, cur, more = {}) => p.evaluate(([lines, cur, more]) => {
  const C = __chorus, G = C.G, used = new Set(), take = y => { const s = C.SONGS.find(s => s.year === y && !used.has(s.yt)); if (!s) throw Error("no song for " + y); used.add(s.yt); return s.yt; };
  const c = take(cur); G.teams.forEach((t, i) => t.line = lines[i].map(take));
  G.cur = c; G.deck = C.SONGS.map(s => s.yt).filter(x => !used.has(x)); G.out = []; G.turn = 0; G.phase = "turn";
  Object.assign(G, {mark: {}, order: [], named: {}, dated: {}, prev: null, won: null}); Object.assign(G, more.g || {});
  if (more.tokens) G.teams.forEach((t, i) => t.tokens = more.tokens[i]);
  C.save(); C.show();
}, [lines, cur, more]);
const state = p => p.evaluate(() => { const G = __chorus.G; return {phase: G.phase, turn: G.turn, won: G.won, tokens: G.teams.map(t => t.tokens), sizes: G.teams.map(t => t.line.length), years: G.teams.map(t => t.line.map(id => __chorus.SONGS.find(s => s.yt === id).year)), out: G.out.length, cur: G.cur}; });
const tap = (p, sel) => p.locator(sel).first().click();
const slot = (p, s) => tap(p, `[data-do=slot][data-s="${s}"]`);

const tests = {
  async "song list"() {
    const p = await open(), L = await p.evaluate(() => __chorus.SONGS);
    ok("enough songs", L.length >= 100, L.length);
    ok("no video used twice", new Set(L.map(s => s.yt)).size === L.length);
    const names = L.map(s => (s.title + "|" + s.artist).toLowerCase()); ok("no song listed twice", new Set(names).size === L.length);
    for (const s of L) ok(`${s.title} is filled in`, /^[\w-]{11}$/.test(s.yt) && s.year > 1940 && s.year < 2030 && Number.isInteger(s.clipStart) && s.clipStart >= 0 && ["worship", "radio", "gospel", "rock"].includes(s.kind) && s.title && s.artist, JSON.stringify(s));
    return p;
  },
  async "stealing"() {
    const p = await open(); await start(p, {teams: teams("regular", "regular", "regular")});
    await table(p, [[1985, 2005], [1990], [2000]], 1995);
    await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]');
    ok("a taken spot can't be picked by a rival", await p.locator('[data-do=slot][data-s="0"]').isDisabled());
    await slot(p, 1); await tap(p, '[data-do=steal][data-i="2"]');
    ok("two rivals can't share a spot", await p.locator('[data-do=slot][data-s="1"]').isDisabled());
    await slot(p, 2); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]");
    let s = await state(p); ok("the right rival gets the song", s.sizes.join() === "2,2,1", s.sizes.join()); ok("both rivals pay a token", s.tokens.join() === "2,1,1", s.tokens.join());
    ok("the stolen song lands in order", s.years[1].join() === "1990,1995"); ok("play moves on", s.turn === 1);
    await table(p, [[1985, 2005], [1990], [2000]], 1995, {tokens: [2, 2, 2]});
    await slot(p, 1); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 0); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]");
    s = await state(p); ok("a wrong steal still costs a token", s.tokens.join() === "2,1,2" && s.sizes.join() === "3,1,1", s.tokens.join() + " " + s.sizes.join());
    await table(p, [[1985, 2005], [1990], [2000]], 1995, {tokens: [2, 0, 2]}); await slot(p, 0);
    ok("no tokens, no steal", await p.locator('[data-do=steal][data-i="1"]').count() === 0);
    await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); s = await state(p); ok("a missed song goes out", s.out === 1 && s.sizes.join() === "2,1,1");
    await table(p, [[2018, 2022], [1990], [2000]], 2018, {tokens: [2, 2, 2]}); await slot(p, 2); await tap(p, '[data-do=steal][data-i="2"]'); await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]");
    ok("when two rivals are right, the quickest gets it", (await state(p)).sizes.join() === "2,1,2", (await state(p)).sizes.join());
    return p;
  },
  async "same year, naming and the token limit"() {
    const p = await open(); await start(p, {teams: teams("regular", "regular")});
    for (const at of [0, 1]) { await table(p, [[2018], [1990]], 2018); await slot(p, at); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); ok(`same year counts on side ${at}`, (await state(p)).sizes[0] === 2); }
    await table(p, [[1990], [2000]], 2018, {tokens: [2, 2]}); await slot(p, 0); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=named]"); await tap(p, "[data-do=settle]");
    let s = await state(p); ok("naming earns a token even in the wrong spot", s.tokens[0] === 3 && s.sizes[0] === 1);
    await table(p, [[1990], [2000]], 2018, {tokens: [5, 2]}); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=named]"); await tap(p, "[data-do=settle]");
    ok("never more than five tokens", (await state(p)).tokens[0] === 5);
    await table(p, [[1990], [2000]], 2018); await slot(p, 0); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=unreveal]"); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]");
    ok("a mis-tap can be fixed", (await state(p)).sizes[0] === 2);
    return p;
  },
  async "pro and expert"() {
    const p = await open(); await start(p, {teams: teams("pro", "expert", "regular")});
    let s = await state(p); ok("starting tokens", s.tokens.join() === "5,3,2", s.tokens.join());
    await table(p, [[1990], [2000], [2001]], 2018, {tokens: [4, 3, 2]}); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]");
    s = await state(p); ok("pro needs the name", s.sizes[0] === 1);
    await table(p, [[1990], [2000], [2001]], 2018, {tokens: [4, 3, 2]}); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=named]"); await tap(p, "[data-do=settle]");
    s = await state(p); ok("pro keeps it when named, and earns nothing", s.sizes[0] === 2 && s.tokens[0] === 4);
    await table(p, [[1990], [2000], [2001]], 2018, {g: {turn: 1}, tokens: [5, 3, 2]}); await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=named]");
    ok("expert needs the year too", await p.evaluate(() => __chorus.verdict().to) === null); await tap(p, "[data-do=dated]"); ok("expert with all three", await p.evaluate(() => __chorus.verdict().to) === 1);
    await table(p, [[1990, 2010], [2000], [2001]], 1995, {g: {turn: 0}, tokens: [5, 3, 2]}); await slot(p, 0); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 1); await tap(p, "[data-do=reveal]");
    ok("an expert thief must prove it", await p.evaluate(() => __chorus.verdict().to) === null); await tap(p, '[data-do=named][data-i="1"]'); await tap(p, '[data-do=dated][data-i="1"]'); ok("and can", await p.evaluate(() => __chorus.verdict().to) === 1);
    return p;
  },
  async "skip, trade, swap and undo"() {
    const p = await open(); await start(p, {teams: teams("regular", "regular")});
    await table(p, [[1990], [2000]], 2018, {tokens: [2, 3]}); const a = await state(p);
    await tap(p, "[data-do=skip]"); let s = await state(p); ok("a skip costs one and brings a new song", s.tokens[0] === 1 && s.cur !== a.cur && s.turn === 0);
    await tap(p, "[data-do=undo]"); s = await state(p); ok("undo puts it back", s.tokens[0] === 2 && s.cur === a.cur, JSON.stringify(s));
    await tap(p, "[data-do=swap]"); s = await state(p); ok("a swap is free", s.tokens[0] === 2 && s.cur !== a.cur);
    await tap(p, '[data-do=trade][data-i="1"]'); s = await state(p); ok("three tokens buy a song", s.tokens[1] === 0 && s.sizes[1] === 2 && s.years[1][0] <= s.years[1][1]);
    ok("no trade without three", await p.locator("[data-do=trade]").count() === 0);
    await table(p, [[1990], [2000]], 2018, {tokens: [0, 0]}); ok("no skip without a token", await p.locator("[data-do=skip]").count() === 0);
    await slot(p, 1); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); await tap(p, "[data-do=undo]"); s = await state(p); ok("undo a whole turn", s.sizes.join() === "1,1" && s.turn === 0);
    return p;
  },
  async "all together"() {
    const p = await open(); await start(p, {mode: "together", goal: 5});
    let s = await state(p); ok("one timeline, five tokens", s.sizes.join() === "1" && s.tokens.join() === "5");
    await table(p, [[1990]], 2018, {tokens: [5]}); await slot(p, 0); ok("nobody to steal", await p.locator("[data-do=steal]").count() === 0); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); ok("a miss costs one", (await state(p)).tokens[0] === 4);
    await table(p, [[1990]], 2018, {tokens: [1]}); await slot(p, 0); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); s = await state(p); ok("out of tokens ends it", s.phase === "end" && s.won === null);
    await p.evaluate(() => { __chorus.act.again(); }); await table(p, [[1990, 1995, 2000, 2005]], 2018, {tokens: [2]}); await slot(p, 4); await tap(p, "[data-do=reveal]"); await tap(p, "[data-do=settle]"); s = await state(p); ok("a full window ends it", s.phase === "end" && s.won === 0);
    return p;
  },
  async "hundreds of whole games"() {
    const p = await open();
    const r = await p.evaluate(() => {
      const C = __chorus, A = C.act, bad = [], R = n => Math.floor(Math.random() * n), year = id => C.SONGS.find(s => s.yt === id).year; let done = 0, turns = 0;
      const noShow = C.show; const ends = {};
      for (let g = 0; g < 250 && bad.length < 5; g++) {
        const G0 = C.G, n = 2 + R(5), cfg = G0.cfg; cfg.mode = g % 6 === 5 ? "together" : "teams"; cfg.goal = [5, 7, 10][R(3)];
        cfg.teams = Array.from({length: n}, (_, i) => ({name: "T" + i, level: ["regular", "regular", "pro", "expert"][R(4)]}));
        C.begin(); let guard = 0;
        while (C.G.phase !== "end" && guard++ < 1500) {
          const G = C.G; turns++; const t = G.teams[G.turn], spots = t.line.length + 1;
          const all = [...G.teams.flatMap(t => t.line), ...G.deck, ...G.out, G.cur]; if (new Set(all).size !== all.length || all.length !== C.SONGS.length) { bad.push("a song was lost or doubled"); break; }
          if (G.teams.some(t => t.tokens < 0 || t.tokens > 5)) { bad.push("tokens out of range"); break; }
          if (G.teams.some(t => t.line.some((id, i) => i && year(id) < year(t.line[i - 1])))) { bad.push("a timeline is out of order"); break; }
          const before = JSON.stringify(C.pub()), s = C.SONGS.find(s => s.yt === G.cur);
          if (before.includes(s.yt) || before.includes(JSON.stringify(s.title)) || before.includes(JSON.stringify(s.artist))) { bad.push("the TV was told the answer: " + s.title); break; }
          G.mark = {[G.turn]: R(spots)}; G.order = [];
          if (cfg.mode === "teams") G.teams.forEach((x, i) => { const at = R(spots); if (i !== G.turn && x.tokens > 0 && R(3) === 0 && !Object.values(G.mark).includes(at)) { G.mark[i] = at; G.order.push(i); } });
          G.phase = "reveal"; G.teams.forEach((_, i) => { G.named[i] = R(2) === 0; G.dated[i] = R(2) === 0; });
          // the rules again, written a second way
          const y = s.year, L = t.line.map(year), fit = k => L.slice(0, k).every(v => v <= y) && L.slice(k).every(v => v >= y), prove = i => ({regular: true, pro: G.named[i], expert: G.named[i] && G.dated[i]})[G.teams[i].level];
          const want = fit(G.mark[G.turn]) ? (prove(G.turn) ? G.turn : null) : (G.order.find(i => fit(G.mark[i]) && prove(i)) ?? null);
          if (C.verdict().to !== want) { bad.push("verdict differs"); break; }
          A.settle();
        }
        if (C.G.phase === "end") { done++; ends[C.G.won == null ? "nobody" : "won"] = (ends[C.G.won == null ? "nobody" : "won"] || 0) + 1; } else if (!bad.length) bad.push("a game never ended");
      }
      return {bad, done, turns, ends};
    });
    ok("whole games keep the rules", !r.bad.length && r.done === 250, JSON.stringify(r)); console.log(`  ${r.done} games, ${r.turns} turns`);
    return p;
  },
  async "the clip stops by itself"() {
    const p = await open(); await start(p, {teams: teams("regular", "regular"), clip: 10}); await p.waitForFunction(() => window.__yt);
    await p.evaluate(() => { __chorus.G.cfg.clip = 2; __chorus.show(); window.__advert = 1500; });
    await p.click("#play"); await p.waitForFunction(() => __chorus.clip.done, null, {timeout: 9000});
    const c = await p.evaluate(() => ({calls: __yt.calls, at: __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart, id: __chorus.G.cur, lab: document.querySelector("#play-lab").textContent}));
    const a = c.calls.find(x => x[0] === "play"), z = c.calls.find(x => x[0] === "pause"); ok("it plays the right song from the right second", a[1] === c.id && Math.abs(a[2] - c.at) < .6, JSON.stringify(c));
    ok("it stops on time, and a slow start doesn't eat the clip", Math.abs(z[2] - c.at - 2) < .35, z[2] - c.at); ok("it can be played again", c.lab === "Play it again", c.lab);
    await p.evaluate(() => { window.__advert = 60; }); await p.click("#play"); await p.waitForFunction(() => __chorus.clip.on); await p.click("#play"); ok("Stop works", await p.evaluate(() => !__chorus.clip.on && __yt.state === 2));
    await p.click("[data-do=longer]"); ok("five more seconds", await p.evaluate(() => document.querySelector("#play-lab").textContent === "Play 7 seconds"));
    await slot(p, 0); await tap(p, "[data-do=reveal]"); await p.click("#play"); await p.waitForTimeout(700); ok("after the answer it plays on", await p.evaluate(() => __chorus.clip.on && __chorus.clip.free)); await tap(p, "[data-do=settle]"); ok("moving on stops it", await p.evaluate(() => !__chorus.clip.on && __yt.state !== 1));
    return p;
  },
  async "YouTube says no"() {
    const p = await open(); await start(p); await p.waitForFunction(() => window.__yt); await p.evaluate(() => { window.__refuse = true; window.__opened = []; window.open = u => { __opened.push(u); return {}; }; });
    await p.click("#play"); await p.waitForFunction(() => __opened.length, null, {timeout: 4000}); const r = await p.evaluate(() => { const s = __chorus.SONGS.find(s => s.yt === __chorus.G.cur); return [__opened[0], `https://www.youtube.com/watch?v=${s.yt}&t=${s.clipStart}s`]; });
    ok("it opens YouTube at the right second", r[0] === r[1], r.join(" ")); ok("and says so", /YouTube/.test(await p.locator("#say").textContent()));
    return p;
  },
  async "a player holds the screen"() {
    const p = await open({w: 390, h: 844, touch: true}); await start(p, {holder: "all", clip: 10}); await p.waitForFunction(() => window.__yt);
    const s = await p.evaluate(() => __chorus.SONGS.find(s => s.yt === __chorus.G.cur)), seen = async () => p.evaluate(() => document.querySelector("#song").innerText);
    const hides = t => !t.includes(s.title) && !t.includes(s.artist); ok("no answer on screen before", hides(await seen()));
    ok("the video is covered", await p.locator("#screen.shy").count() === 1); await p.click("#play"); ok("it gives time to turn the screen", /Starting in/.test(await p.locator("#play-lab").textContent()));
    await p.waitForFunction(() => __chorus.clip.on, null, {timeout: 6000}); const r = await p.evaluate(() => [__yt.silent, __yt.getCurrentTime() - __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart]); ok("the countdown is silent", await p.evaluate(() => { const c = __yt.calls.map(c => c[0]); return c.indexOf("mute") >= 0 && c.indexOf("mute") < c.indexOf("play"); })); ok("then the song starts from its start", r[0] === false && Math.abs(r[1]) < .9, r.join());
    await p.click("#play"); ok("covered again after", await p.locator("#screen.shy").count() === 1); ok("still no answer", hides(await seen()));
    return p;
  },
  async "the TV keeps up"() {
    const p = await open(); await start(p, {teams: teams("regular", "regular")}); await table(p, [[1985, 2005], [1990]], 1995);
    const t = await p.context().newPage(); t.errors = []; t.on("pageerror", e => t.errors.push(e.message)); await t.goto(URL_ + "#audience"); await t.waitForSelector(".rose");
    const s = await p.evaluate(() => __chorus.SONGS.find(s => s.yt === __chorus.G.cur)); ok("the TV keeps the secret", !(await t.locator("#tv").innerHTML()).includes(s.title) && !(await t.evaluate(() => localStorage.getItem("chorus:tv"))).includes(s.title), s.title);
    await p.waitForFunction(() => /TV is on/.test(document.body.innerText), null, {timeout: 4000}); ok("the host knows the TV is on", true);
    await slot(p, 1); await t.waitForSelector(".mark"); await tap(p, "[data-do=reveal]"); await t.waitForFunction(x => document.body.innerText.includes(x), s.title, {timeout: 3000}); ok("the TV shows the answer", (await t.locator(".year").textContent()) === "1995");
    await t.reload(); await t.waitForFunction(x => document.body.innerText.includes(x), s.title, {timeout: 3000}); ok("the TV survives a refresh", true);
    const o = await t.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]); ok("the TV never scrolls", o[0] <= 0 && o[1] <= 0, o.join()); p.errors.push(...t.errors);
    return p;
  },
  async "closing and coming back"() {
    const p = await open(); await start(p); await slot(p, 1); const a = await state(p); await p.reload(); await p.waitForFunction(() => window.__chorus); ok("the game is still there", JSON.stringify(a) === JSON.stringify(await state(p)));
    for (const junk of ["{", "{}", '{"phase":"turn"}', '{"cfg":{"teams":[{}]},"teams":[{"line":["x"]}]}', "null", "[]"]) { await p.evaluate(j => localStorage.setItem("chorus:game", j), junk); await p.reload(); await p.waitForFunction(() => window.__chorus); ok(`damaged save ${junk} starts fresh`, (await state(p)).phase === "setup"); }
    return p;
  },
  async "setup"() {
    const p = await open(); for (let i = 0; i < 4; i++) await tap(p, "[data-do=add]"); ok("six teams at most", await p.locator("[data-team]").count() === 6 && await p.locator("[data-do=add]").count() === 0);
    for (let i = 0; i < 4; i++) await tap(p, "[data-do=drop]"); ok("two at least", await p.locator("[data-do=drop]").count() === 0);
    await p.fill('[data-team="0"]', '<img src=x onerror="window.hacked=1">'); await p.fill('[data-team="1"]', "   "); await p.click("summary");
    for (const k of ["worship", "radio", "gospel"]) await p.locator(`[name=kind][value=${k}]`).evaluate(e => e.click()); await p.locator('[name=era][value="5"]').evaluate(e => e.click());
    const n = await p.evaluate(() => __chorus.chosen().length); ok("filters narrow the pile", n < 30 && n > 0, n); await p.locator("[name=kind][value=rock]").evaluate(e => e.click()); ok("too few songs can't start", await p.locator("[type=submit]").isDisabled());
    await p.locator("[name=kind][value=worship]").evaluate(e => e.click()); await p.locator("[name=kind][value=radio]").evaluate(e => e.click()); await p.click("[type=submit]"); await p.waitForSelector(".slot"); ok("a team name can't run code", !(await p.evaluate(() => window.hacked))); ok("an empty name gets one", await p.evaluate(() => __chorus.G.teams[1].name === "Team 2"));
    return p;
  },
  async "opened as a file"() {
    const p = await open({url: "file://" + file}); await start(p, {clip: 10}); const f = await p.waitForSelector('iframe[src*="#player"]'); ok("the player is borrowed from the live page", !!f);
    await p.evaluate(() => { __chorus.G.cfg.clip = 2; __chorus.show(); }); await p.waitForTimeout(900); await p.click("#play"); await p.waitForFunction(() => __chorus.clip.on, null, {timeout: 6000}); await p.waitForFunction(() => __chorus.clip.done, null, {timeout: 6000});
    const fr = p.frames().find(f => f.url().includes("#player")), c = await fr.evaluate(() => __yt.calls), at = await p.evaluate(() => __chorus.SONGS.find(s => s.yt === __chorus.G.cur).clipStart); const z = c.find(x => x[0] === "pause"); ok("and the clip still stops on time", z && Math.abs(z[2] - at - 2) < .6, JSON.stringify(c));
    return p;
  }
};
// Every screen at every size: nothing sideways, nothing too small to tap.
for (const [w, h, touch] of [[320, 568, true], [360, 740, true], [390, 844, true], [844, 390, true], [768, 1024, true], [1024, 700, false], [1366, 768, false], [1920, 1080, false]])
  tests[`${w} by ${h}`] = async () => {
    const p = await open({w, h, touch}), look = async what => {
      const r = await p.evaluate(touch => ({over: document.documentElement.scrollWidth - innerWidth, small: touch ? [...document.querySelectorAll("button,summary,.seg label,a")].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.height < 40 || b.width < 36); }).map(e => e.textContent.trim().slice(0, 24) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)) : []}), touch);
      ok(`${w}: ${what} fits`, r.over <= 0, r.over); ok(`${w}: ${what} is easy to tap`, !r.small.length, r.small.slice(0, 4).join(" | "));
    };
    await look("setup"); await p.click("summary"); await look("options"); await start(p, {teams: teams("regular", "pro", "expert", "regular", "regular", "regular")});
    await table(p, [[1957, 1965, 1972, 1981, 1988, 1997, 2004, 2011, 2018], [1990], [2000], [2001], [2002], [2003]], 1995, {tokens: [5, 5, 3, 5, 2, 0]}); await look("a late turn"); await slot(p, 2); await tap(p, '[data-do=steal][data-i="1"]'); await slot(p, 5); await look("a steal"); await tap(p, "[data-do=reveal]"); await look("the answer");
    await tap(p, "[data-do=room]"); await look("the windows"); await tap(p, "[data-do=leave]"); await p.evaluate(() => { const G = __chorus.G; G.phase = "end"; G.won = 0; __chorus.save(); __chorus.show(); }); await look("the end"); return p;
  };

const only = process.argv[2], list = Object.entries(tests).filter(([n]) => !only || n.includes(only)), run = async () => { for (let t; (t = list.shift());) { try { const p = await t[1](); ok(`${t[0]}: no script errors`, !p.errors.length, p.errors.join(" | ")); await p.context().close(); } catch (e) { failed.push(`${t[0]}: ${e.message.split("\n").slice(0, 3).join(" ")}`); } } };
await Promise.all(Array.from({length: 5}, run)); await browser.close(); srv.close();
console.log(`${passed} checks passed${failed.length ? `, ${failed.length} failed:\n- ${failed.join("\n- ")}` : ""}`); process.exit(failed.length ? 1 : 0);

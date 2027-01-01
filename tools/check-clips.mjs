// Asks YouTube whether every video is still there and may be played on other sites. Run with: npm run clips
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");
const SONGS = Function(`return [${html.split("const SONGS = [")[1].split("\n];")[0]}]`)();
const list = [...SONGS], bad = [];
const ask = async s => {
  const u = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + s.yt)}`;
  for (let i = 0; i < 3; i++) { const r = await fetch(u).catch(() => null); if (r?.ok) return true; if (r && [400, 401, 403, 404].includes(r.status)) return false; await new Promise(r => setTimeout(r, 1500)); }
  return false;
};
await Promise.all(Array.from({length: 6}, async () => { for (let s; (s = list.shift());) if (!await ask(s)) bad.push(`${s.title} (${s.yt})`); }));
console.log(bad.length ? `These need a new video:\n- ${bad.join("\n- ")}` : `All ${SONGS.length} videos are there and can be played on other sites.`); process.exit(bad.length ? 1 : 0);

# Chorus

A Christian music game for a room full of people. Hear a few seconds of a song, then guess when it came out.

**Play it: https://bradenpeays.github.io/chorus/**

Nothing to install. It works on a phone or a laptop, and it needs the internet, because the songs play from YouTube.

## How to play

1. Pick how many teams, and press Start. Each team gets one song.
2. Press Play and listen. Is the song older or newer than the ones the team has? Tap the spot.
3. Show the answer. If they were right, they keep the song. Same year counts on either side.

The first team to 10 songs wins. With one team, the whole room plays together.

Settings has shorter games, shorter or longer clips, team names, and tokens. Tokens are off to start with. Turned on, each team has two: naming the song and the artist earns one (five at most), and one token steals another team's song when they have it in the wrong spot, or skips your own.

## Two screens

On a laptop, **Show on a TV** opens a second window with the songs, the countdown and the scores, and never the answer before you show it. Both windows must be in the same browser on the same computer, so plug the laptop into the TV and drag that window over.

## Using a copy on a laptop

"Save a copy for another laptop", in Settings on a laptop, gives you one file, `Chorus.html`. Send it to any laptop and double-click it. It still needs the internet: YouTube will not play inside a page opened from a disk, so the file borrows the player from the live page above.

## Changing the songs

Everything is in `index.html`. Look for `SONGS` near the top of the script. Each song is one line:

```js
{title:"Flood", artist:"Jars of Clay", year:1995, yt:"EfAhpX_wIBk", clipStart:13},
```

`year` is when that recording first came out and decides where the song belongs. `clipStart` is the second the clip starts from. `yt` is the id in the YouTube address.

Keep the `referrer` line in `<head>`: without it YouTube shows error 153. The two `@font-face` lines hold whole fonts, so skip over them.

## How a clip plays

Every song gets its own new YouTube player, and it is loaded before anyone taps Play: it runs silently for a moment under the cover, then waits, paused. That matters on an iPhone. Safari only allows sound when a video starts right as you tap, so a song that still had to be fetched after the tap was sometimes blocked and stayed black. If a browser still says no, the cover comes back and says "Tap once more". After a second no, the game offers to load the song again or open it on YouTube.

Each clip starts a second or two before the best known part of the song, usually the chorus. The start is `clipStart` in the `SONGS` list, in seconds. Some music labels refuse to play on `127.0.0.1`, so use `localhost` when trying changes.

## Checks

```
cd tools
npm install
npm test         # the rules, both screens, the clip timer and every screen size, with a stand-in for YouTube
npm run clips    # asks YouTube whether every video is still there and allowed to play on other sites
```

The first needs Google Chrome. Neither makes a sound.

## Credits

Fonts: Grenze Gotisch and Atkinson Hyperlegible Next, both under the SIL Open Font License. The songs belong to their owners and play from YouTube through its own player.

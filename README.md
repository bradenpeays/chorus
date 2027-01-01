# Chorus

A Christian music game for a room full of people. Hear a few seconds of a song, then place it in time.

**Play it: https://bradenpeays.github.io/chorus/**

Nothing to install. It works on a phone or a laptop, and it needs the internet, because the songs play from YouTube.

## How to play

1. Each team starts with one song on its timeline and two tokens. The team with the oldest song goes first.
2. Play the clip. The team says where the song goes: before, after or between the songs they already have. Only the order matters.
3. They say the song and the artist out loud too. Both right earns a token, even if the spot is wrong. Five tokens is the most a team can hold.
4. Before the answer, any other team can spend a token to say where it really goes. If the first team is wrong and they are right, they take the song.
5. The first team to fill its window wins. That is 10 songs, or 7 or 5 for a shorter game.

A token also skips a song, and three tokens buy one outright. "All together" gives the whole room one timeline and five tokens, and every miss costs one.

## Two screens

The page is the host's screen. **TV screen** opens a second window with the timelines, the countdown and the scores, and never the answer before you show it. Both windows must be in the same browser on the same computer, so plug a laptop into the TV and drag that window over. On a phone, **Windows** shows the scores full screen.

## Using a copy on a laptop

"Save a copy of Chorus to this computer", at the bottom of the first page, gives you one file, `Chorus.html`. Send it to any laptop and double-click it. It still needs the internet: YouTube will not play inside a page opened from a disk, so the file borrows the player from the live page above.

## Changing the songs

Everything is in `index.html`. Look for `SONGS` near the top of the script. Each song is one line:

```js
{title:"Flood", artist:"Jars of Clay", year:1995, kind:"rock", yt:"EfAhpX_wIBk", clipStart:13},
```

`year` is when that recording first came out and decides where the song belongs. `clipStart` is the second the clip starts from. `yt` is the id in the YouTube address.

Keep the `referrer` line in `<head>`: without it YouTube shows error 153. The two `@font-face` lines hold whole fonts, so skip over them.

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

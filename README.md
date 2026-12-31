# Baseball situations

A drag-and-drop trainer for the mental side of baseball. A coach's voice calls the situation, the player drags one of the nine defenders to the right spot and picks a throw, then the whole play runs on the field and the coach explains why.

It is a plain website: no build step, no accounts, no server. Open `index.html`, or host the folder anywhere (Netlify: drag the folder in, or connect this repo with no build command and `.` as the publish folder).

## What is in it

- **6,543 situations**: every sensible mix of play, runners, outs and position. They are worked out by rules in `js/engine.js`, not typed in one by one.
- **Practice filters**: position, runners, outs, kind of play, and kind of job. "Work on my weak spots" picks what the player misses most, and missed plays come back later.
- **League**: regular baseball, or Little League with no leading off. Little League runners stay on the base until the pitch reaches the batter, so pickoffs are left out. Assignments and their codes keep the league they were made with.
- **Assignments**: eight built in. Coaches can make their own and share them as a code. Everyone gets the same plays on the same try.
- **Points, levels and 18 trophies**, saved in the player's own browser.

## Changing the baseball

Teams teach some of these differently. All coverages and reasons are in `js/engine.js`, grouped by kind of play (`infield`, `bunt`, `outfield`, `extra`, `pop`, `running`). In a job, `ok` lists other answers that earn partial credit.

To read every play as text: `node tests/dump.js bunt` (or `ground`, `single`, `extra`, `fly`, `pop`, `liner`, `running`).

## The coach's voice

The coach is recorded: one small MP3 per sentence in `audio/`, 1,014 in all, made with the Kokoro-82M voice model (Apache 2.0). If you change any wording in `js/engine.js`, the new sentence has no recording and the device's own voice reads it. To record new lines, see the notes at the top of `tools/record-voice.js`.

## Tests

```
node --test tests/engine.test.js
python3 -m http.server 8123 &  node tests/browser.js   # needs Playwright
```

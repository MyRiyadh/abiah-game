# تعرف الرياض؟ — the Abiah booth game

The MyRiyadh trivia buzzer for Abiah (عبيّة), 11–15 January 2027. It's a plain static site in `site/`, with no build step, backend or accounts.

Live at **https://myriyadh.github.io/abiah-game/**: [host](https://myriyadh.github.io/abiah-game/host.html) · [join](https://myriyadh.github.io/abiah-game/join.html) · [play](https://myriyadh.github.io/abiah-game/play.html) · [poster](https://myriyadh.github.io/abiah-game/poster.html)

| Page | Who opens it | What it does |
|---|---|---|
| `host.html` | the booth laptop, shown on the TV | Runs the game, the queue and the leaderboard. It is the source of truth and saves everything in the laptop's browser. |
| `join.html` | visitors, from the QR code | Registers a team (a name and two players), shows its place in the queue, then turns into the buzzer. |
| `play.html` | a spare phone at the booth | Fallback buzzer: pick one of the two teams playing, then buzz. |
| `poster.html` | staff, once | A3 sign with a big QR code to `join.html`. Print it A3, with no margins and background graphics turned on. |

Phones talk to the laptop over WebRTC through the free public PeerJS server. Nothing is stored anywhere except the host laptop's `localStorage`.

## Host keys

| Key | Action |
|---|---|
| `N` | next question (or the results) |
| `A` / `L` | buzz for the first or second team by hand |
| `1`–`4` | the answer the team said (clicking the option works too) |
| `R` | new round with the same two teams |

## Sound

A press plays a game-show buzzer on the phone that pressed and on the TV. It is `site/sounds/buzzer.wav`, cut from [buzzer2.wav by hypocore](https://freesound.org/people/hypocore/sounds/164089/) on Freesound (CC0, public domain). To change the buzzer, replace that file with another short WAV. The other beeps are made in `site/js/sound.js`.

Browsers block sound until someone clicks the page. After opening or reloading `host.html`, click the sound button in the top bar: it plays the buzzer, so use it to set the TV volume too. While sound is blocked the button is orange and says "الصوت مقفّل، اضغط هنا".

## Adding or changing questions

Edit `site/questions.json`. Each question looks like this:

```json
{
  "id": "hist-01",
  "c": "تاريخ",
  "q": "استرداد الرياض كان في أي شهر من سنة 1902؟",
  "o": ["مارس", "يناير", "سبتمبر", "ديسمبر"],
  "a": 1,
  "f": "كان يوم 15 يناير 1902.",
  "source": "https://en.wikipedia.org/wiki/Battle_of_Riyadh"
}
```

- `c` is one of `تاريخ` `معالم` `أماكن` `طبيعة` `المدينة`.
- `a` is the index of the right option, counting from 0.
- `f` is the line shown after the answer.
- `source` is a page that supports the answer.
- Add `"site": 1` only when the place is on my-riyadh.com. The host then adds "تفاصيله وأماكن قريبة منه في ماي رياض." after the answer.

Then run the checker:

```sh
npm run check            # 200 questions, unique ids, 4 options, valid answer, a source, category counts, banned words
npm run check:sources    # the same, plus every source URL must load
```

The bank must keep exactly 200 questions in these counts: تاريخ 45, معالم 45, أماكن 50, طبيعة 20, المدينة 40. To swap a question, replace one in the same category. Keep facts stable: no prices, rankings or café and restaurant details. MyRiyadh's content rules apply: no music and no imported holidays. The host never repeats a question on the same day until all 200 have been shown.

## Running it locally and the tests

```sh
npm install
npx playwright install chromium
npm test                 # the question checker, then Playwright
```

The tests start a local static server on :4173 and a local PeerJS server on :9000. Then a host, two phones that register through `join.html`, a third waiting team and a `play.html` phone play a full match. The match covers a correct buzz, a wrong answer then a steal, a timeout, a host reload in the middle of a match, the end screen and saving to the leaderboard. `tests/sound.e2e.mjs` measures that a press is really heard on the phone and the TV under Chrome's normal sound blocking. Other tests check that phone screens fit 360 px and that the TV fits 1920×1080. They also check the poster prints as one A3 page, a second host falls back to `-2`, and the leaderboard picks the right Abiah day in Riyadh time.

`site/js/config.js` is the only switch between the public PeerJS cloud and a local server. The tests swap it in the browser, so the file in the repo always stays `'public'`.

## Deploying

`.github/workflows/pages.yml` checks the questions and publishes `site/` to GitHub Pages on every push to `main`. A push that breaks the question bank doesn't deploy.

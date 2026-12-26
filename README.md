# خزانۂ کتب · Khazana-e-Kutub

A free, open-source web app for reading books in **Urdu and English**, on phone and desktop.
No accounts, no ads, no tracking, no backend.

**Read it here:** https://haronkhalid.github.io/Khazana-e-Kutub/

| Home | Urdu reading | Controls |
|---|---|---|
| ![Home screen](docs/screenshots/home.png) | ![Urdu page in Nastaliq](docs/screenshots/urdu.png) | ![English page with controls shown](docs/screenshots/controls.png) |

## What it does

- **A quiet reader.** Only the text on screen. Tap the middle for controls.
- **Proper Urdu.** Noto Nastaliq Urdu or Naskh, right-to-left pages, swipes and progress.
- **Your place is kept.** It saves the sentence, not a page number, so it survives a font change, a rotation or a corrected text.
- **Pages or Scroll**, three themes (light, sepia, black), and size, spacing, margins and alignment.
- **Contents, bookmarks and search** inside a book.
- **Open your own EPUB.** The file stays in your browser and is never uploaded.
- **English or Urdu interface.**

## Using it

| Action | Phone | Keyboard |
|---|---|---|
| Next page | swipe, or tap the side (left for Urdu, right for English) | arrow keys, Space |
| Show controls | tap the middle | |
| Contents | ☰ | `t` |
| Bookmark | the diamond at the top | `b` |
| Search | the magnifier | `/` |
| Close | ✕ | `Esc` |

## Status

Phase 1, the reader, is ready for testing.

| Phase | What is in it | State |
|---|---|---|
| 1 | Reader, EPUB files | Ready for testing |
| 2 | Library search, book pages, offline use, install, PDF, continue on phone, backup | Not started |
| 3 | Contributing guide, book checks, takedown page | Not started |

Known limits today:

- It needs a connection to load. Offline use comes in Phase 2.
- The Urdu book is **sample text** written for testing, not a real book. A clean Unicode source for *Umrao Jan Ada* has not been found yet.
- Urdu rendering on a real iPhone has not been checked.

## Run it yourself

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
cd app
npm install
npm run dev        # development server
npm run phone      # production build, open on a phone on the same Wi-Fi
```

Tests:

```bash
npm run check                                 # types
npm test                                      # unit tests
npx playwright install chromium webkit        # first time only
npm run test:e2e                              # browser tests
```

Every push to `main` is built and published to GitHub Pages. In the repository settings, **Pages → Source** must be set to **GitHub Actions**.

## Project layout

```
app/       the website (Astro, TypeScript, Preact)
books/     the public library, one folder per book
scripts/   book importers and their source files
docs/      screenshots
```

## Books and privacy

The public library holds only books that are in the public domain, openly licensed, or published with the author's written permission.

| Book | Author | Source | Rights |
|---|---|---|---|
| As a Man Thinketh | James Allen (1864–1912) | [Project Gutenberg #4507](https://www.gutenberg.org/ebooks/4507) | Public domain |
| نمونہ متن (sample text) | written for this project | | CC0 |

Files you open yourself never leave your device. The site's security policy blocks it from sending anything to another server.

## Licence

The code is under the [MIT licence](LICENSE). Book texts keep their own rights, listed above and in each `book.json`.

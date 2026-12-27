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
- **Pages or Scroll**, four themes (light, sepia, night, black), and size, spacing, margins and alignment.
- **Contents, bookmarks and search** inside a book.
- **A library** with search in Urdu, Roman Urdu or English, and a page for every book.
- **Offline.** Install it on your phone and save books to read without a connection.
- **Your own EPUB and PDF files.** They stay in your browser and are never uploaded.
- **Continue on phone.** A QR code opens the same sentence on another device.
- **Backup and restore** of your places, bookmarks and settings, as one file.
- **English or Urdu interface.**

## Using it

| Action | Phone | Keyboard |
|---|---|---|
| Next page | swipe, or tap the side (left for Urdu, right for English) | arrow keys, Space |
| Show controls | tap the middle | |
| Contents | Contents, in the controls | `t` |
| Bookmark | the ribbon at the top | `b` |
| Search in the book | Search, in the controls | `/` |
| Close | ✕ | `Esc` |

## Status

| What is in it | State |
|---|---|
| Reader, EPUB files | Ready for testing |
| Library search, book pages, offline use, install, PDF, continue on phone, backup | Ready for testing |
| Contributing guide, book checks, takedown page | Ready for testing |
| More books (importers are written, each book is approved before it is added) | Not started |

Known limits today:

- The Urdu book is **sample text** written for testing, not a real book.
- Nothing has been checked on a real iPhone or Android phone yet. Automated tests run in Chromium and WebKit.
- PDF pages are shown as pictures: text cannot be selected and links do not open.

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

Book checks, from the repository root (needs Python 3):

```bash
python scripts/validate_books.py
python -m unittest discover -s scripts/tests
python -m unittest discover -s scripts/importers
```

Every push to `main` is built and published to GitHub Pages. In the repository settings, **Pages → Source** must be set to **GitHub Actions**.

## Project layout

```
app/       the website (Astro, TypeScript, Preact)
books/     the public library, one folder per book
scripts/   book importers, their source files and the book checker
docs/      screenshots
```

## Books and privacy

The public library holds only books that are in the public domain, openly licensed, or published with the author's written permission.

| Book | Author | Source | Rights |
|---|---|---|---|
| As a Man Thinketh | James Allen (1864–1912) | [Project Gutenberg #4507](https://www.gutenberg.org/ebooks/4507) | Public domain |
| نمونہ متن (sample text) | written for this project | | CC0 |

Files you open yourself never leave your device. The site's security policy blocks it from sending anything to another server.

To add a book or report a problem, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is under the [MIT licence](LICENSE). Book texts keep their own rights, listed above and in each `book.json`.

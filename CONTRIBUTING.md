# Adding a book / Kitab shamil karna

**[English](#english)** · **[Roman Urdu](#roman-urdu)**

---

## English

You do not need to know how to write code. Everything below is done in a web browser.

### The easiest way: only suggest a book

[Suggest a book](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=suggest-a-book.yml). You need a free GitHub account. Write the book's name and press **Submit new issue** (the button may be called **Create**). That is all.

Found a spelling mistake in a book? [Report a text error](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=report-text-error.yml).

### Which books are allowed

A book can be added only if one of these is true:

1. Its copyright has ended (public domain).
2. It was published under an open licence: CC0, CC BY or CC BY-SA.
3. The author (or whoever holds the rights) gave written permission.

A popular modern book is **not** allowed, even if you found it free on the internet.

For "public domain" the automatic check counts from the current year:

- **Pakistan:** the author, and the translator if there is one, died at least 51 calendar years ago. In 2026 that means 1975 or earlier.
- **United States** (GitHub is a US company): first published at least 96 calendar years ago. In 2026 that means 1930 or earlier.

A new translation, introduction or set of notes has its own copyright, even when the original is old.

If a book does not meet both rules, the check says **needs rights review**. It can only be added if a maintainer records the legal reason in `rights_evidence`.

**This check is a filter. It is not legal advice.**

### Add a whole book

**Never type a book's text from memory, and never fill a gap by guessing.** Copy it from a real source that you can name and link.

**1. Make a GitHub account.** Go to [github.com/signup](https://github.com/signup). It is free; you need an email address. GitHub is the website where our books are kept.

**2. Choose two folder names** in small English letters with hyphens: one for the author and one for the book. For example `author-name` and `book-name`. Look at the [`books` folder](https://github.com/HaronKhalid/Khazana-e-Kutub/tree/main/books) to see real ones.

**3. Create `book.json`.** Open the [`books` folder](https://github.com/HaronKhalid/Khazana-e-Kutub/tree/main/books), press **Add file → Create new file**. If GitHub asks you to **Fork**, press it: a fork is your own copy, where you can change things safely. In the name box type `author-name/book-name/book.json` (each `/` makes a folder). Paste this and change every value:

```json
{
  "id": "book-name",
  "title": "Book title as printed",
  "title_roman": "Title in English letters",
  "aliases": ["Another spelling"],
  "author": "Author as printed",
  "author_roman": "Author in English letters",
  "author_died": 1900,
  "translator": null,
  "translator_died": null,
  "first_published": 1890,
  "lang": "ur",
  "categories": ["novel"],
  "description": "One or two sentences in your own words.",
  "source_url": "https://where-you-got-the-text",
  "source_edition": "Which printed edition the text follows",
  "rights": "public-domain",
  "rights_evidence": null,
  "proofread": false,
  "text_version": 1
}
```

- `id` must be the same as the book's folder name.
- `lang` is `ur` for Urdu, `en` for English.
- `rights` is one of `public-domain`, `cc0`, `cc-by`, `cc-by-sa`, `permission`.
- With `permission`, write in `rights_evidence` who gave it, when, and where it can be seen. Do not post private documents.
- Text goes in `"quotes"`. Years, `true`, `false` and `null` have no quotes.

**4. Save it.** Press **Commit changes**, choose to create a **new branch** if asked, then **Propose changes**. On the next screen press **Create pull request**. A pull request means "please add my work".

**5. Add the chapters** to the same pull request. Open your pull request, click your branch name near the top (it looks like `your-name:patch-1`), go into `books/author-name/book-name`, then **Add file → Create new file** and type `chapters/01.md`. Commit to the **same branch**. Make `02.md`, `03.md` and so on the same way, with no numbers missing. (More than 99 chapters: use `001.md`, `002.md` everywhere.)

Each chapter is a plain text file like this:

```markdown
---
title: Name of the chapter
---

A paragraph. Leave an empty line between paragraphs.

# A heading inside the chapter

Words can be *emphasised* or **strong**. A footnote looks like this.[^1]

:::verse
First line of a poem
Second line of a poem
:::

***

The three stars above are a scene break.

[^1]: The footnote's text.
```

No HTML, pictures or links. Save files as UTF-8 (GitHub's editor does this for you).

**6. Read the result.** At the bottom of your pull request an automatic check runs. For a first-time contributor it may wait until a maintainer starts it.

- A green tick: a person will now read your book and add it.
- A red cross: press **Details**. Every problem shows the file and how to fix it. Fix the file on the same branch and the check runs again.

### Fixing a mistake in a book

Open the chapter file, press the pencil icon, correct it, raise `text_version` in `book.json` by one, and open a pull request.

### Checking on your own computer (optional)

With Python 3.10 or newer, from the project folder:

```
python scripts/validate_books.py
python -m unittest discover -s scripts/tests
```

### Licence

The program's code is under the MIT licence. Each book's text keeps its own rights, listed in its `book.json`. To complain about a book, use [Rights complaint](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=rights-complaint.yml).

---

## Roman Urdu

Aap ko code likhna nahi aata to bhi koi baat nahi. Sara kaam web browser mein hota hai.

### Sab se aasan tareeqa: sirf kitab ka naam batayein

[Kitab tajveez karein](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=suggest-a-book.yml). Muft GitHub account chahiye. Kitab ka naam likhein aur **Submit new issue** (ya **Create**) dabayein. Bas.

Kisi kitab mein ghalti mili? [Ghalti batayein](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=report-text-error.yml).

### Kaunsi kitabein shamil ho sakti hain

Kitab sirf tab shamil hoti hai jab in mein se koi ek baat sach ho:

1. Us ka copyright khatam ho chuka hai (public domain).
2. Woh open licence par shaya hui hai: CC0, CC BY ya CC BY-SA.
3. Musannif (ya huqooq ke malik) ne likh kar ijazat di hai.

Nayi mashhoor kitab shamil **nahi** ho sakti, chahe internet par muft mil rahi ho.

"Public domain" ke liye khudkar jaanch maujooda saal se ginti hai:

- **Pakistan:** musannif (aur mutarjim, agar hai) ko foat hue kam se kam 51 calendar saal ho chuke hon. 2026 mein matlab 1975 ya us se pehle.
- **America** (GitHub American company hai): kitab ko pehli dafa chhape kam se kam 96 calendar saal ho chuke hon. 2026 mein matlab 1930 ya us se pehle.

Naye tarjume, muqaddime ya hawashi ka apna copyright hota hai, chahe asal kitab purani ho.

Agar dono sharten poori na hon to jaanch **needs rights review** kehti hai. Phir kitab sirf tab shamil hogi jab koi maintainer `rights_evidence` mein qanooni wajah darj kare.

**Yeh jaanch sirf ek chhanni hai. Qanooni mashwara nahi.**

### Poori kitab shamil karna

**Kitab ka text kabhi yaaddasht se na likhein, aur koi khali jagah andaze se na bharein.** Text kisi asli source se lein jis ka naam aur link de sakein.

**1. GitHub account banayein.** [github.com/signup](https://github.com/signup) par jayein. Muft hai, sirf email chahiye. GitHub woh website hai jahan hamari kitabein rakhi hain.

**2. Do folder ke naam chunein**, chhote English huroof aur hyphen mein: ek musannif ka, ek kitab ka. Maslan `author-name` aur `book-name`. Asli misaal ke liye [`books` folder](https://github.com/HaronKhalid/Khazana-e-Kutub/tree/main/books) dekhein.

**3. `book.json` banayein.** [`books` folder](https://github.com/HaronKhalid/Khazana-e-Kutub/tree/main/books) kholein, **Add file → Create new file** dabayein. Agar GitHub **Fork** karne ko kahe to kar dein: fork aap ki apni copy hai jahan aap befikr tabdeeli kar sakte hain. Naam wale khane mein likhein `author-name/book-name/book.json` (har `/` se naya folder banta hai). [Oopar wala namoona](#add-a-whole-book) paste karein aur har qeemat badlein.

- `id` wahi ho jo kitab ke folder ka naam hai.
- `lang`: Urdu ke liye `ur`, English ke liye `en`.
- `rights` in mein se ek: `public-domain`, `cc0`, `cc-by`, `cc-by-sa`, `permission`.
- `permission` ho to `rights_evidence` mein likhein ke ijazat kis ne di, kab di, aur kahan dekhi ja sakti hai. Zaati kaghazat post na karein.
- Likhai `"quotes"` mein hoti hai. Saal, `true`, `false` aur `null` bagair quotes ke.

**4. Mehfooz karein.** **Commit changes** dabayein, poochhe to **new branch** chunein, phir **Propose changes**. Agle safhe par **Create pull request** dabayein. Pull request ka matlab hai "mera kaam shamil kar lein".

**5. Abwab (chapters) usi pull request mein daalein.** Apna pull request kholein, oopar apni branch ka naam dabayein (kuch aisa `your-name:patch-1`), `books/author-name/book-name` mein jayein, phir **Add file → Create new file** aur likhein `chapters/01.md`. **Usi branch** mein commit karein. Isi tarah `02.md`, `03.md` banayein, koi number chhoote nahi. (99 se zyada abwab hon to har jagah `001.md`, `002.md` likhein.)

Har baab ek saada text file hai, [is namoone](#add-a-whole-book) jaisi: sab se oopar `---`, phir `title: Baab ka naam`, phir `---`, phir text. Har paragraph ke beech ek khali satar. Sher `:::verse` aur `:::` ke beech. Manzar badalne ke liye `***`. HTML, tasveer aur link na daalein.

**6. Nateeja dekhein.** Pull request ke neeche khudkar jaanch chalti hai. Pehli dafa shamil hone walon ki jaanch maintainer ke shuru karne tak ruk sakti hai.

- Hara nishan: ab koi shakhs aap ki kitab dekh kar shamil karega.
- Laal nishan: **Details** dabayein. Har ghalti ke saath file ka naam aur theek karne ka tareeqa likha hai. Usi branch mein file theek karein, jaanch dobara chalegi.

### Kitab mein ghalti theek karna

Baab ki file kholein, pencil ka nishan dabayein, ghalti theek karein, `book.json` mein `text_version` ek barha dein, aur pull request banayein.

### Licence

Program ka code MIT licence par hai. Har kitab ke text ke apne huqooq hain, jo us ki `book.json` mein likhe hain. Kisi kitab par aitraz ho to [copyright shikayat](https://github.com/HaronKhalid/Khazana-e-Kutub/issues/new?template=rights-complaint.yml) karein.

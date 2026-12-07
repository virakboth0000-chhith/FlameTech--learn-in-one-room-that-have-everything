# FlameTech Programming Books Library

The library is a native React view at `/books`, handled by the existing Vite app shell. The study room links to it from its room doors. The catalog is fetched only when the library page is opened.

## Catalog and attribution

`public/books-catalog.json` is generated from the Markdown catalogs in the supplied `free-programming-books-main.zip`. It includes books, courses, interactive tutorials, playgrounds, cheat sheets, problem sets, and podcasts/screencasts. Each entry preserves the catalog title, optional listed author, topic heading, original resource URL, catalog source URL, and source line. The catalog does not assert a difficulty level or resource license that the source did not provide.

Regenerate it after downloading an updated repository archive:

```powershell
python scripts/import-free-programming-books.py C:\path\to\free-programming-books-main.zip
```

Catalog entries link to the original publisher. A `PDF link` means the catalog URL ends in `.pdf`; the app does not download, mirror, or claim to have validated that external file. The original catalog and each resource retain their own licensing and availability terms.

The user-provided `NodeJSNotesForProfessionals.pdf` is included unchanged at `public/books/NodeJSNotesForProfessionals.pdf` and opens in the PDF reader. Its [GoalKicker source page](https://book.goalkicker.com/NodeJSBook/) says the text is compiled from Stack Overflow Documentation and released under CC BY-SA, with chapter contributor credits in the book; it also notes that some images may have separate copyright restrictions. Keep the source and credits visible if the app is shared.

## Reading and progress

FlameTech-authored interactive titles currently include **HTML Foundations**, **CSS Foundations**, **JavaScript Foundations**, **Python Foundations**, and **SQL Essentials**. Each has eight lessons with explanations, code examples, and practice prompts, and uses the paper-like reader, chapter list, keyboard and button navigation, reduced-motion support, and local browser progress. Progress is stored separately for each title in local storage.

External PDF links are opened in the browser's PDF viewer when embedding is allowed, with an always-visible link to open the publisher's original resource. Other online resources have an attribution screen and an external link. There is no backend, account sync, or local copy of third-party books.

## Room bookshelf

Every book, course and cheat sheet has a bookmark icon. Clicking it puts the item on the bookshelf in the Room (`h.html`) as a book with a random colour, and clicking it again takes it off. Programming Books use `src/shelf.ts`; cheat sheets (`reference.html`) use the same `flametech-shelf` localStorage key. Clicking a book on the shelf opens it (`/books#open=<id>` for books, `referencelink/<slug>.html` for cheat sheets).

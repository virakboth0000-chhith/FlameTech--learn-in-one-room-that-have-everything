import { useEffect, useMemo, useState } from 'react';
import './books-library.css';
import { isOnShelf, readShelf, toggleShelf, type ShelfItem } from './shelf';

type Resource = { id: string; title: string; url: string; author: string | null; language: string; catalogLanguage: string | null; format: string; source: string; sourceUrl: string; sourceLine: number };
type LessonPage = { chapter: string; heading: string; paragraphs: string[]; code?: string; note?: string };
type CustomBook = { id: string; title: string; language: string; format: string; author: string; url: string; source: string; sourceUrl: string; level: string; description: string; pages: LessonPage[] };

const customBooks: CustomBook[] = [
  { id: 'flametech-html-starter', title: 'HTML Foundations', language: 'HTML and CSS', format: 'FlameTech lesson', author: 'FlameTech Learning', url: '', source: 'FlameTech', sourceUrl: '', level: 'Beginner', description: 'Learn the structure of the web through short lessons, readable examples, and small practice prompts.', pages: [
  { chapter: '01 · The web page', heading: 'A page is a document', paragraphs: ['HTML gives a page its meaning and structure. A browser reads the elements from top to bottom and builds a document that people and assistive technology can understand.', 'Start with a small, complete document. Keep the page title descriptive, use one main heading, and choose elements for what their content means.'], code: '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8">\n    <title>My first page</title>\n  </head>\n  <body>\n    <main>\n      <h1>Hello, web</h1>\n      <p>This is my first page.</p>\n    </main>\n  </body>\n</html>', note: 'Try it: change the heading and add a link to a site you like.' },
  { chapter: '02 · Give content meaning', heading: 'Choose semantic elements', paragraphs: ['Elements such as <header>, <nav>, <main>, <article>, and <footer> describe the role of a region. This creates a useful outline and makes pages easier to navigate.', 'Use headings in a logical order. A heading level describes the section hierarchy; it is not a shortcut for changing text size.'], code: '<main>\n  <article>\n    <h2>About this project</h2>\n    <p>A short description goes here.</p>\n  </article>\n</main>', note: 'Practice: sketch a page for a book review using a heading, an article, and a short paragraph.' },
  { chapter: '03 · Add a link', heading: 'Make actions understandable', paragraphs: ['Links take people to another resource. Write link text that makes sense on its own, and use a real destination so the browser can open it in a new tab or copy it.', 'For a file you provide, describe the file type and size when known. For third-party learning materials, keep the original publisher visible.'], code: '<a href="https://example.com/">\n  Read the HTML guide\n</a>', note: 'Check: could someone tell where the link goes without reading the surrounding paragraph?' },
  { chapter: '04 · Keep learning', heading: 'Build, inspect, improve', paragraphs: ['Open your page in a browser and inspect it at a narrow width. Check that headings describe the content, links work, and text remains readable when enlarged.', 'A good next step is to add CSS for visual presentation, then JavaScript for interaction. Keep structure, presentation, and behavior easy to identify as you learn.'], code: '/* A small first style */\nmain {\n  max-width: 44rem;\n  margin-inline: auto;\n  padding: 1.5rem;\n}', note: 'Mini project: make a one-page reading list with three book links and a short note for each.' },
  ] },
  { id: 'flametech-css-starter', title: 'CSS Foundations', language: 'CSS', format: 'FlameTech lesson', author: 'FlameTech Learning', url: '', source: 'FlameTech', sourceUrl: '', level: 'Beginner', description: 'Style a page, understand layout, and make a design adapt to different screens.', pages: [
    { chapter: '01 · The cascade', heading: 'Give a page its style', paragraphs: ['CSS rules match elements and set their presentation. A rule has a selector and one or more declarations. Keep styles in a stylesheet so the structure stays readable.', 'When multiple rules match, the cascade resolves their origin, importance, specificity, and order. Prefer simple selectors over repeated overrides.'], code: '/* Select every paragraph */\np {\n  color: #334155;\n  line-height: 1.6;\n}', note: 'Try it: change the paragraph color and line-height, then inspect the result.' },
    { chapter: '02 · Selectors', heading: 'Target the right elements', paragraphs: ['A type selector targets all elements of a kind. A class selector targets elements that share a reusable role. Classes are usually the clearest way to connect markup and styles.', 'Use pseudo-classes such as :hover and :focus-visible for interaction states. Make sure keyboard focus remains visible.'], code: '.notice {\n  padding: 1rem;\n  border: 1px solid #cbd5e1;\n  border-radius: .75rem;\n}\n\n.notice:focus-within {\n  outline: 2px solid #0f766e;\n}', note: 'Practice: style a card using a class, then add a visible focus style to its link.' },
    { chapter: '03 · The box model', heading: 'Understand space and size', paragraphs: ['Every element is a box. Content sits inside padding, then border, then margin. The default content-box sizing adds padding and border to the declared width.', 'A global border-box rule makes declared widths easier to reason about because the padding and border fit inside that width.'], code: '*, *::before, *::after {\n  box-sizing: border-box;\n}\n\n.card {\n  width: 20rem;\n  padding: 1.25rem;\n  border: 1px solid #cbd5e1;\n}', note: 'Check: use browser dev tools to inspect the content, padding, border, and margin of a card.' },
    { chapter: '04 · Layout', heading: 'Use Flexbox and Grid', paragraphs: ['Flexbox is useful for arranging items along one main axis, such as a row of navigation links. Grid is useful when rows and columns need to work together.', 'Start with the relationship between items, then add gaps and alignment. Avoid using margins as the only tool for layout.'], code: '.cards {\n  display: grid;\n  grid-template-columns: repeat(\n    auto-fit, minmax(min(100%, 15rem), 1fr)\n  );\n  gap: 1rem;\n}', note: 'Mini project: build a responsive card grid that fits both a phone and a wide desktop.' },
  ] },
  { id: 'flametech-javascript-starter', title: 'JavaScript Foundations', language: 'JavaScript', format: 'FlameTech lesson', author: 'FlameTech Learning', url: '', source: 'FlameTech', sourceUrl: '', level: 'Beginner', description: 'Learn values, functions, browser events, and the basics of working with a page.', pages: [
    { chapter: '01 · Values and variables', heading: 'Give information a name', paragraphs: ['JavaScript works with values such as strings, numbers, booleans, arrays, and objects. A variable gives a value a name so you can reuse it.', 'Use const when the binding will not be reassigned. Use let when it must change. Prefer clear names that explain what the value represents.'], code: 'const learner = "Sam";\nlet lessonsFinished = 0;\n\nlessonsFinished += 1;\nconsole.log(`${learner} finished ${lessonsFinished} lesson.`);', note: 'Try it: store a favorite language and print a sentence that includes it.' },
    { chapter: '02 · Decisions and functions', heading: 'Describe a repeatable task', paragraphs: ['A function groups steps under a name. Parameters are its inputs, and return sends a result back to the caller.', 'Use if and else to choose what should happen. Small functions are easier to name, understand, and reuse.'], code: 'function getGreeting(name) {\n  if (!name) return "Hello, learner!";\n  return `Hello, ${name}!`;\n}\n\nconsole.log(getGreeting("Sam"));', note: 'Practice: write a function that accepts a score and returns “pass” or “keep practicing”.' },
    { chapter: '03 · Arrays and objects', heading: 'Work with collections', paragraphs: ['Arrays hold ordered values. Objects hold named properties that describe one thing. Together they are common shapes for application data.', 'Use array methods such as map to create a transformed list and filter to keep items that match a condition.'], code: 'const courses = [\n  { title: "HTML", done: true },\n  { title: "JavaScript", done: false },\n];\n\nconst finished = courses.filter(course => course.done);', note: 'Check: add a third course and create a list containing only unfinished courses.' },
    { chapter: '04 · The browser', heading: 'Respond to a user action', paragraphs: ['The DOM represents the current page as objects JavaScript can find and update. Select the element you need, then listen for an event such as click or submit.', 'Keep browser code attached to meaningful elements, and use textContent for plain text so user content is not interpreted as HTML.'], code: 'const button = document.querySelector("#hello");\nconst output = document.querySelector("#output");\n\nbutton.addEventListener("click", () => {\n  output.textContent = "You clicked the button!";\n});', note: 'Mini project: create a button that increments a counter displayed on the page.' },
  ] },
  { id: 'flametech-python-starter', title: 'Python Foundations', language: 'Python', format: 'FlameTech lesson', author: 'FlameTech Learning', url: '', source: 'FlameTech', sourceUrl: '', level: 'Beginner', description: 'Start writing Python with variables, decisions, collections, and reusable functions.', pages: [
    { chapter: '01 · Values and names', heading: 'Write a first Python program', paragraphs: ['Python uses indentation to show the structure of a program. A variable name points to a value, such as text, a whole number, or a decimal number.', 'The print function writes information to the output. Use descriptive names and keep indentation consistent.'], code: 'learner = "Sam"\nlessons_finished = 0\n\nlessons_finished += 1\nprint(f"{learner} finished {lessons_finished} lesson.")', note: 'Try it: store a favorite language and print a sentence that includes it.' },
    { chapter: '02 · Decisions and loops', heading: 'Choose and repeat', paragraphs: ['An if statement runs code when a condition is true. An else branch handles the other case. Comparisons produce Boolean values: True or False.', 'A for loop visits each item in a sequence. Use a loop when the same operation should happen for multiple values.'], code: 'score = 82\nif score >= 70:\n    print("Keep going!")\nelse:\n    print("Review and try again.")\n\nfor topic in ["HTML", "CSS", "Python"]:\n    print(topic)', note: 'Practice: loop over three tasks and print each one with a numbered prefix.' },
    { chapter: '03 · Collections', heading: 'Group related data', paragraphs: ['A list stores items in order and can be changed. A dictionary stores values under keys, which makes it useful for describing a record.', 'Choose a collection based on how you need to find and update the data. Lists are good for sequences; dictionaries are good for named fields.'], code: 'course = {\n    "title": "Python",\n    "beginner": True,\n}\n\ntopics = ["strings", "lists", "functions"]\nprint(course["title"])', note: 'Check: add a topic to the list and print each topic using a loop.' },
    { chapter: '04 · Reusable functions', heading: 'Package a useful step', paragraphs: ['A function starts with def, has a name, and may accept parameters. Return a result when another part of the program needs to use the answer.', 'Functions make programs easier to test and change. Give each function one clear responsibility.'], code: 'def make_greeting(name):\n    if not name:\n        return "Hello, learner!"\n    return f"Hello, {name}!"\n\nprint(make_greeting("Sam"))', note: 'Mini project: write a function that converts minutes into hours and remaining minutes.' },
  ] },
  { id: 'flametech-sql-starter', title: 'SQL Essentials', language: 'SQL', format: 'FlameTech lesson', author: 'FlameTech Learning', url: '', source: 'FlameTech', sourceUrl: '', level: 'Beginner', description: 'Read and combine data with SELECT, filtering, sorting, grouping, and joins.', pages: [
    { chapter: '01 · Read a table', heading: 'Ask for the columns you need', paragraphs: ['A table stores rows of related records. SELECT names the columns you want, and FROM names the table to read.', 'List columns explicitly so the query states what the application expects. Use aliases when a result needs a clearer label.'], code: 'SELECT title, published_year\nFROM books;', note: 'Try it: select the title and author columns from a table named books.' },
    { chapter: '02 · Filter and sort', heading: 'Narrow down results', paragraphs: ['WHERE keeps rows that match a condition. Comparisons, AND, OR, and LIKE help express common filters.', 'ORDER BY arranges rows. Add DESC for descending order and LIMIT when only the first few results are needed.'], code: 'SELECT title, published_year\nFROM books\nWHERE published_year >= 2020\nORDER BY published_year DESC\nLIMIT 10;', note: 'Practice: find books published before 2010 and sort them from oldest to newest.' },
    { chapter: '03 · Summarize rows', heading: 'Use aggregate functions', paragraphs: ['COUNT, SUM, AVG, MIN, and MAX summarize a set of rows. GROUP BY creates one summary for each distinct group.', 'HAVING filters groups after aggregation; WHERE filters individual rows before groups are formed.'], code: 'SELECT category, COUNT(*) AS book_count\nFROM books\nGROUP BY category\nHAVING COUNT(*) > 2\nORDER BY book_count DESC;', note: 'Check: add an average published year to the category summary.' },
    { chapter: '04 · Combine tables', heading: 'Connect related records', paragraphs: ['A join combines rows using a relationship between tables. An INNER JOIN returns rows with a match on both sides.', 'Use qualified column names when tables share a column name. Match keys that represent the same relationship.'], code: 'SELECT books.title, authors.name\nFROM books\nINNER JOIN authors\n  ON books.author_id = authors.id;', note: 'Mini project: query a small library database for each book title and its author name.' },
  ] },
];

const extendedLessons: Record<string, LessonPage[]> = {
  'flametech-html-starter': [
    { chapter: '05 · Lists and links', heading: 'Organize related information', paragraphs: ['Use an unordered list when order does not matter and an ordered list when sequence matters. Each list item belongs inside its list; this gives the browser a useful structure automatically.', 'A link uses an anchor with a destination in href. For links within your own site, choose clear paths and write link text that explains what opens.'], code: '<h2>Reading list</h2>\n<ul>\n  <li><a href="html.html">HTML guide</a></li>\n  <li><a href="css.html">CSS guide</a></li>\n</ul>', note: 'Practice: add an ordered list with three steps for starting a new project.' },
    { chapter: '06 · Forms', heading: 'Collect useful input', paragraphs: ['Forms let people send information. Pair every input with a visible label, and choose an input type that matches the information being collected.', 'A button inside a form submits by default. Give buttons explicit types when they perform another action, and explain validation errors in text.'], code: '<form action="/subscribe" method="post">\n  <label for="email">Email address</label>\n  <input id="email" name="email"\n    type="email" required>\n  <button type="submit">Subscribe</button>\n</form>', note: 'Try it: add a required name field and check that both labels point to the right inputs.' },
    { chapter: '07 · Images and accessibility', heading: 'Make media understandable', paragraphs: ['An image that carries information needs concise alternative text. Decorative images should use an empty alt attribute so they do not add noise for screen reader users.', 'Use table elements only for tabular data, and include header cells so relationships between rows and columns are clear.'], code: '<figure>\n  <img src="garden.jpg"\n    alt="A small herb garden on a balcony">\n  <figcaption>Our first container garden</figcaption>\n</figure>', note: 'Check: describe what matters in the image without starting with “image of”.' },
    { chapter: '08 · Build a small site', heading: 'Bring the pieces together', paragraphs: ['A small site can use the same header and navigation on each page, with one main area that changes. Keep every page title distinct and make the current content easy to find.', 'Before sharing, follow the links, submit the form, resize the browser, and inspect the page outline. Semantic structure helps the site work across devices and input methods.'], code: '<header>\n  <a href="index.html">My Reading Room</a>\n  <nav aria-label="Main navigation">\n    <a href="books.html">Books</a>\n    <a href="about.html">About</a>\n  </nav>\n</header>', note: 'Project: create a three-page reading list with a home page, book details, and an about page.' },
  ],
  'flametech-css-starter': [
    { chapter: '05 · Typography and color', heading: 'Make text easy to read', paragraphs: ['Typography sets the hierarchy and rhythm of a page. Choose a readable body size, comfortable line-height, and a limited set of heading sizes.', 'Use CSS custom properties for colors and repeated values. This makes a theme or brand adjustment possible in one place.'], code: ':root {\n  --ink: #183047;\n  --accent: #0f766e;\n  --space: 1rem;\n}\n\nbody {\n  color: var(--ink);\n  line-height: 1.6;\n}', note: 'Practice: define a background color token and use it on a card.' },
    { chapter: '06 · States and transitions', heading: 'Give feedback to interaction', paragraphs: ['Hover, focus, and active styles tell people that an element can be used and show when it is selected. Keyboard users need a clear focus state too.', 'A short transition can soften a color or shadow change. Keep motion subtle, and avoid animating large layout changes that make content hard to follow.'], code: '.button {\n  background: var(--accent);\n  transition: background-color 160ms ease;\n}\n\n.button:hover {\n  background: #0b5f58;\n}\n\n.button:focus-visible {\n  outline: 3px solid #f5b942;\n}', note: 'Try it: navigate to your button with the keyboard and confirm its focus ring is visible.' },
    { chapter: '07 · Responsive design', heading: 'Adapt to the available space', paragraphs: ['Responsive design starts with flexible layouts. Percentages, max-width, minmax, and wrapping allow content to fit between small and large screens.', 'Add a media query when the design needs a real change at a particular width. Test the content at intermediate sizes instead of targeting only named devices.'], code: '.page {\n  width: min(100% - 2rem, 70rem);\n  margin-inline: auto;\n}\n\n@media (max-width: 40rem) {\n  .nav { flex-wrap: wrap; }\n}', note: 'Check: shrink the browser slowly and look for text, cards, or controls that overflow.' },
    { chapter: '08 · Polish a component', heading: 'Build a reusable card', paragraphs: ['A component style should handle its content, spacing, border, and interactive states as one clear unit. Use a class that describes the role rather than its current appearance.', 'Review contrast, focus, and long text. A good component remains usable when its title wraps or its description is longer than expected.'], code: '.course-card {\n  display: grid;\n  gap: .75rem;\n  padding: 1.25rem;\n  border: 1px solid #cbd5e1;\n  border-radius: .75rem;\n  background: white;\n}\n.course-card h2 { margin: 0; }', note: 'Project: style a responsive course catalog with a consistent card, tags, and a clear action.' },
  ],
  'flametech-javascript-starter': [
    { chapter: '05 · Transform arrays', heading: 'Describe collection changes', paragraphs: ['map transforms every item into a new value. filter keeps only items that pass a test. Both return new arrays, leaving the original list available.', 'Chain methods when each step has a clear purpose. Use a named callback or split the expression if a long chain becomes difficult to read.'], code: 'const prices = [12, 30, 8, 24];\nconst affordable = prices\n  .filter(price => price <= 24)\n  .map(price => `$${price.toFixed(2)}`);\n\nconsole.log(affordable);', note: 'Practice: filter a list of tasks to show unfinished tasks, then map them to their titles.' },
    { chapter: '06 · Scope and modules', heading: 'Keep code in clear boundaries', paragraphs: ['Scope determines where a name can be used. Variables declared inside a function stay local to that function, which prevents unrelated code from changing them.', 'Modules let files share specific values with export and import. Separate code by responsibility, then make dependencies visible at the top of each file.'], code: '// greeting.js\nexport function greet(name) {\n  return `Hello, ${name}!`;\n}\n\n// app.js\nimport { greet } from "./greeting.js";\nconsole.log(greet("Sam"));', note: 'Try it: move a formatting function into its own module and import it where needed.' },
    { chapter: '07 · Async work', heading: 'Wait for a response', paragraphs: ['Network requests take time. Promises represent work that may finish later, and async/await lets you write that flow in a readable sequence.', 'Check the response status and handle failures. A failed request should produce a useful recovery message rather than an empty screen.'], code: 'async function loadBooks() {\n  try {\n    const response = await fetch("/books.json");\n    if (!response.ok) throw new Error("Request failed");\n    return await response.json();\n  } catch (error) {\n    console.error(error);\n    return [];\n  }\n}', note: 'Practice: call a public JSON endpoint and show a loading and error message in the page.' },
    { chapter: '08 · Build a small interaction', heading: 'Connect state to the page', paragraphs: ['An interface has state: the information that can change, such as a counter value or selected filter. Update the state in response to an event, then render the new value.', 'Keep event handlers focused on one action. Give controls accessible names and make the result understandable without relying on color alone.'], code: 'let count = 0;\nconst output = document.querySelector("#count");\ndocument.querySelector("#add")\n  .addEventListener("click", () => {\n    count += 1;\n    output.textContent = String(count);\n  });', note: 'Project: create a task list that can add an item, mark it complete, and filter completed tasks.' },
  ],
  'flametech-python-starter': [
    { chapter: '05 · Strings and input', heading: 'Work with text', paragraphs: ['Strings store text. Methods such as strip and lower return useful transformed values, and f-strings combine values with readable output.', 'input reads a line typed by a user. Convert the result when you need a number, and validate it before using it in a calculation.'], code: 'name = input("Your name: ").strip()\nminutes_text = input("Minutes studied: ")\nminutes = int(minutes_text)\n\nprint(f"{name} studied {minutes} minutes.")', note: 'Practice: ask for a temperature in Celsius and display the converted Fahrenheit value.' },
    { chapter: '06 · Functions and return values', heading: 'Separate work into steps', paragraphs: ['A function can validate input, calculate a result, or format output. Returning a value makes the function useful in other parts of the program.', 'Default parameters can make a function convenient, but avoid hidden changes to mutable values such as lists.'], code: 'def minutes_to_hours(minutes):\n    hours = minutes // 60\n    remainder = minutes % 60\n    return hours, remainder\n\nwhole, extra = minutes_to_hours(135)\nprint(f"{whole}h {extra}m")', note: 'Try it: write a function that returns the shortest and longest word in a list.' },
    { chapter: '07 · Errors and files', heading: 'Handle problems carefully', paragraphs: ['Errors are part of real programs. Catch a specific exception when you can recover from it, and keep the successful path easy to read.', 'Use a with statement for files. It closes the file automatically, including when an error occurs while processing its contents.'], code: 'try:\n    with open("notes.txt", encoding="utf-8") as file:\n        notes = file.read()\nexcept FileNotFoundError:\n    notes = "No notes yet."\n\nprint(notes)', note: 'Practice: save a short note to a text file, then read it back on the next run.' },
    { chapter: '08 · Put a script together', heading: 'Build a small command-line tool', paragraphs: ['A complete script reads input, performs a focused operation, and shows the result. Keep reusable work in functions and keep the entry point easy to scan.', 'Test normal input and edge cases such as empty text or zero. Clear messages help people correct a problem without needing to inspect the code.'], code: 'def count_words(text):\n    words = text.split()\n    return len(words)\n\nmessage = input("Paste a sentence: ").strip()\nif not message:\n    print("Enter some text first.")\nelse:\n    print(f"Word count: {count_words(message)}")', note: 'Project: make a reading tracker that records a title and minutes read for each session.' },
  ],
  'flametech-sql-starter': [
    { chapter: '05 · Define a table', heading: 'Choose useful constraints', paragraphs: ['CREATE TABLE defines columns and the kind of values they can store. A primary key identifies each row; NOT NULL requires a value; UNIQUE prevents duplicates.', 'Constraints keep invalid data out of the database. Choose a type and rule that match the meaning of the value, not only the sample data.'], code: 'CREATE TABLE authors (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL UNIQUE\n);\n\nCREATE TABLE books (\n  id INTEGER PRIMARY KEY,\n  title TEXT NOT NULL,\n  author_id INTEGER REFERENCES authors(id)\n);', note: 'Try it: add a year column and decide whether it should allow unknown values.' },
    { chapter: '06 · Change data', heading: 'Insert and update records', paragraphs: ['INSERT adds rows. Name the columns so the values are easy to match and the query remains stable if the table gains another column.', 'UPDATE changes matching rows. Always write and review its WHERE condition; without one, the database may update every row.'], code: 'INSERT INTO authors (id, name)\nVALUES (1, "Ada Example");\n\nUPDATE books\nSET title = "A Better Title"\nWHERE id = 12;', note: 'Practice: write an INSERT for one book and an UPDATE that changes only that book.' },
    { chapter: '07 · Missing values and joins', heading: 'Reason about related data', paragraphs: ['NULL means a value is unknown or absent. Use IS NULL and IS NOT NULL to test it; equality comparisons with NULL do not behave like ordinary values.', 'A LEFT JOIN keeps every row from the left table and adds matching values from the right. When no match exists, the right-side columns are NULL.'], code: 'SELECT books.title, authors.name\nFROM books\nLEFT JOIN authors\n  ON books.author_id = authors.id\nWHERE authors.id IS NULL;', note: 'Check: this query finds books that do not currently have a matching author row.' },
    { chapter: '08 · Transactions and practice', heading: 'Make related changes safely', paragraphs: ['A transaction groups changes so they succeed or fail together. COMMIT saves the group; ROLLBACK cancels it before it is committed.', 'Use transactions for changes that must stay consistent, such as adding an order and its line items. Verify the affected rows before committing.'], code: 'BEGIN TRANSACTION;\n\nUPDATE books\nSET published_year = 2024\nWHERE id = 12;\n\nCOMMIT;', note: 'Project: create authors and books tables, add sample rows, and write queries for search, counts, and unmatched records.' },
  ],
};

customBooks.forEach((book) => book.pages.push(...extendedLessons[book.id]));

const htmlBook = customBooks[0];
const localNodeBook: Resource = { id: 'local-nodejs-notes', title: 'Node.js Notes for Professionals', language: 'Node.js', catalogLanguage: 'EN', format: 'PDF link', author: 'GoalKicker · Stack Overflow contributors', url: '/books/NodeJSNotesForProfessionals.pdf', source: 'GoalKicker / Stack Overflow', sourceUrl: 'https://book.goalkicker.com/NodeJSBook/', sourceLine: 0 };
function isCustomBook(book: Resource | CustomBook): book is CustomBook { return 'pages' in book; }

function useShelfIds() {
  const [ids, setIds] = useState<string[]>(() => readShelf().map((x) => x.id));
  useEffect(() => {
    const sync = () => setIds(readShelf().map((x) => x.id));
    window.addEventListener('ft-shelf', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('ft-shelf', sync); window.removeEventListener('storage', sync); };
  }, []);
  return ids;
}

function BookmarkButton({ item, saved }: { item: Omit<ShelfItem, 'color'>; saved: boolean }) {
  return (
    <button type="button" className={`ft-bk-btn${saved ? ' on' : ''}`} aria-pressed={saved}
      aria-label={saved ? `Remove ${item.title} from your room bookshelf` : `Put ${item.title} on your room bookshelf`}
      title={saved ? 'On your room bookshelf. Click to remove' : 'Put on your room bookshelf'}
      onClick={(event) => { event.stopPropagation(); toggleShelf(item); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10a1.5 1.5 0 0 1 1.5 1.5V21l-6.5-4.4L5.5 21V4.5A1.5 1.5 0 0 1 7 3z" /></svg>
    </button>
  );
}

const plain = (text: string) => text.replace(/<[^>]*>/g, '').replace(/\\+$/, '').trim();
const shelfRef = (id: string, title: string, sub: string): Omit<ShelfItem, 'color'> => ({ id: `book:${id}`, kind: 'book', title: plain(title), sub: plain(sub), href: `/books#open=${encodeURIComponent(id)}` });

function LessonPageView({ book, pageIndex }: { book: CustomBook; pageIndex: number }) {
  const lesson = book.pages[pageIndex];
  if (!lesson) return <article className="ft-paper-page ft-paper-blank" aria-hidden="true" />;
  return <article className="ft-paper-page" key={pageIndex}>
    <div className="ft-paper-running"><span>FLAMETECH LEARNING</span><span>{book.title.toUpperCase()}</span></div><div className="ft-paper-chapter">{lesson.chapter}</div><h1>{lesson.heading}</h1>{lesson.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{lesson.code && <pre><code>{lesson.code}</code></pre>}<aside className="ft-paper-note"><b>TRY IT YOURSELF</b><p>{lesson.note}</p></aside><div className="ft-paper-bottom"><span>Keep experimenting. The browser is your lab.</span><b>{String(pageIndex + 1).padStart(2, '0')}</b></div>
  </article>;
}

function readProgress(key: string) {
  try { return Number(localStorage.getItem(`ft-book-progress:${key}`) || 0); } catch { return 0; }
}

function readTheme() {
  try { return localStorage.getItem('flametech-theme') || 'light'; } catch { return 'light'; }
}

export default function BooksLibrary({ onClose }: { onClose: () => void }) {
  const [theme, setTheme] = useState(readTheme);
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('All topics');
  const [format, setFormat] = useState('All formats');
  const [sort, setSort] = useState('title');
  const [visibleCount, setVisibleCount] = useState(48);
  const [resources, setResources] = useState<Resource[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const shelfIds = useShelfIds();
  const [selected, setSelected] = useState<Resource | CustomBook | null>(null);
  const [page, setPage] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [narrowReader, setNarrowReader] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    setCatalogError('');
    fetch('/books-catalog.json')
      .then((response) => { if (!response.ok) throw new Error('The catalog could not be loaded.'); return response.json(); })
      .then((data: { resources?: Resource[] }) => { if (!Array.isArray(data.resources)) throw new Error('The catalog format is invalid.'); if (active) setResources(data.resources); })
      .catch((error: unknown) => { if (active) setCatalogError(error instanceof Error ? error.message : 'The catalog could not be loaded.'); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);
  const languages = useMemo(() => [...new Set(resources.map((item) => item.language))].sort((a, b) => a.localeCompare(b)), [resources]);
  const formats = useMemo(() => [...new Set(resources.map((item) => item.format))].sort((a, b) => a.localeCompare(b)), [resources]);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = resources.filter((item) => {
      const text = `${item.title} ${item.language} ${item.catalogLanguage || ''} ${item.author || ''}`.toLowerCase();
      return (!term || text.includes(term)) && (language === 'All topics' || item.language === language) && (format === 'All formats' || item.format === format);
    });
    return matches.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : a.language.localeCompare(b.language) || a.title.localeCompare(b.title));
  }, [resources, query, language, format, sort]);
  const visibleResults = results.slice(0, visibleCount);
  const localBookSearch = `${localNodeBook.title} ${localNodeBook.language} ${localNodeBook.author}`.toLowerCase();
  const showLocalNodeBook = (!query.trim() || localBookSearch.includes(query.trim().toLowerCase())) && (language === 'All topics' || language === localNodeBook.language) && (format === 'All formats' || format === localNodeBook.format);
  const total = selected && isCustomBook(selected) ? selected.pages.length : 0;
  const pageStep = narrowReader ? 1 : 2;

  useEffect(() => {
    const syncTheme = (event: StorageEvent) => {
      if (event.key === 'flametech-theme') setTheme(event.newValue || 'light');
    };
    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => setNarrowReader(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!selected || !isCustomBook(selected)) return;
      if (event.key === 'ArrowRight') setPage((value) => Math.min(selected.pages.length - 1, value + pageStep));
      if (event.key === 'ArrowLeft') setPage((value) => Math.max(0, value - pageStep));
      if (event.key === 'Escape') { setSelected(null); setFullscreen(false); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selected, pageStep]);

  useEffect(() => {
    if (selected && isCustomBook(selected)) {
      try { localStorage.setItem(`ft-book-progress:${selected.id}`, String(page)); } catch { /* storage may be disabled */ }
    }
  }, [selected, page]);

  useEffect(() => {
    const match = /^#open=(.+)$/.exec(window.location.hash);
    if (!match || selected) return;
    let wanted = '';
    try { wanted = decodeURIComponent(match[1]); } catch { return; }
    const found = customBooks.find((b) => b.id === wanted) || (localNodeBook.id === wanted ? localNodeBook : undefined) || resources.find((r) => r.id === wanted);
    if (found) openBook(found);
  }, [resources]); // eslint-disable-line react-hooks/exhaustive-deps

  function openBook(resource: Resource | CustomBook) {
    setSelected(resource);
    setPage(isCustomBook(resource) ? Math.min(readProgress(resource.id), resource.pages.length - 1) : 0);
    setTocOpen(false);
  }

  return (
    <main className="ft-books-app" data-theme={theme}>
      <header className="ft-books-header">
        <a className="ft-books-brand" href="/" onClick={(event) => { event.preventDefault(); onClose(); }} aria-label="Return to FlameTech">Flame<span>Tech</span></a>
        <nav aria-label="Library navigation"><button className="ft-books-nav-active">Books Library</button><button onClick={onClose}>Study Room</button></nav>
        <div className="ft-books-header-actions"><button className="ft-books-theme" onClick={() => { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); try { localStorage.setItem('flametech-theme', next); } catch { /* keep the current page theme */ } }} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>{theme === 'light' ? '☾' : '☼'}</button><button className="ft-books-close" onClick={onClose} aria-label="Close book library">✕</button></div>
      </header>
      {!selected ? (
        <div className="ft-books-content">
          <section className="ft-books-hero">
            <div className="ft-books-kicker">YOUR NEXT CHAPTER STARTS HERE</div>
            <h1>Programming Books</h1>
            <p>Explore programming books, read interactive lessons, and build your coding skills.</p>
            <div className="ft-books-stats"><span><b>{resources.length.toLocaleString()}</b> community-curated resources</span><span><b>{languages.length}</b> topics</span><span><b>{customBooks.length}</b> interactive starter books</span></div>
          </section>
          <section className="ft-books-controls" aria-label="Search and filter books">
            <label className="ft-books-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, language, or author…" aria-label="Search books" /></label>
            <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Filter by topic"><option>All topics</option>{languages.map((item) => <option key={item}>{item}</option>)}</select>
            <select value={format} onChange={(event) => setFormat(event.target.value)} aria-label="Filter by format"><option>All formats</option>{formats.map((item) => <option key={item}>{item}</option>)}</select>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort resources"><option value="title">Title A–Z</option><option value="topic">Topic</option></select>
            {(query || language !== 'All topics' || format !== 'All formats') && <button className="ft-books-reset" onClick={() => { setQuery(''); setLanguage('All topics'); setFormat('All formats'); }}>Reset</button>}
          </section>
          <div className="ft-books-section-heading"><div><span>START WITH FLAMETECH</span><h2>Interactive learning</h2></div></div>
          <button className="ft-feature-book" onClick={() => openBook(htmlBook)}>
            <div className="ft-feature-cover"><span className="ft-cover-mark">&lt;/&gt;</span><span className="ft-cover-label">FLAMETECH · FIELD NOTES</span><strong>HTML<br />Foundations</strong><small>A hands-on starter book</small><i>01 — 04</i></div>
            <div className="ft-feature-info"><span className="ft-book-tag">INTERACTIVE BOOK</span><h3>HTML Foundations</h3><p>{htmlBook.description}</p><div className="ft-feature-meta"><span>{htmlBook.level}</span><span>{htmlBook.pages.length} chapters</span><span>FlameTech lesson</span></div><span className="ft-primary-action">Continue reading <b>→</b></span></div>
          </button>
          <div className="ft-custom-book-grid">{customBooks.slice(1).map((book, index) => <div className="ft-bk-wrap" key={book.id}><BookmarkButton item={shelfRef(book.id, book.title, book.language)} saved={shelfIds.includes(`book:${book.id}`)} /><button className="ft-custom-book-card" onClick={() => openBook(book)}><div className={`ft-mini-book-cover ft-mini-cover-${index}`}><span>{book.language === 'JavaScript' ? 'JS' : book.language.slice(0, 2).toUpperCase()}</span><small>FLAMETECH · FIELD NOTES</small><b>{book.title}</b><i>{String(book.pages.length).padStart(2, '0')} CHAPTERS</i></div><div className="ft-mini-book-info"><span className="ft-book-tag">INTERACTIVE BOOK</span><h3>{book.title}</h3><p>{book.description}</p><div><span>{book.level}</span><span>{book.language}</span></div><strong>Open book <b>→</b></strong></div></button></div>)}</div>
          {showLocalNodeBook && <><div className="ft-books-section-heading"><div><span>YOUR ORIGINAL PDF</span><h2>Ready to read</h2></div></div>
          <div className="ft-resource-grid ft-local-book-grid"><article className="ft-resource-card"><BookmarkButton item={shelfRef(localNodeBook.id, localNodeBook.title, localNodeBook.language)} saved={shelfIds.includes(`book:${localNodeBook.id}`)} /><div className="ft-resource-cover ft-local-node-cover"><span>JS</span><small>NOTES FOR PROFESSIONALS</small><b>Node.js</b><i>GOALKICKER · PDF</i></div><div className="ft-resource-card-body"><div className="ft-card-tags"><span>Node.js</span><span>PDF book · 334 pages</span></div><h3>Node.js Notes for Professionals</h3><p>GoalKicker · Stack Overflow contributors</p><div className="ft-resource-actions"><button onClick={() => openBook(localNodeBook)}>Read PDF <b>↗</b></button><a href={localNodeBook.sourceUrl} target="_blank" rel="noreferrer">Source &amp; terms</a></div></div></article></div></>}
          <div className="ft-books-section-heading ft-catalog-heading"><div><span>FREE PROGRAMMING BOOKS CATALOG</span><h2>Browse the collection <small>{results.length.toLocaleString()}</small></h2></div><a href="https://github.com/EbookFoundation/free-programming-books" target="_blank" rel="noreferrer">About this catalog ↗</a></div>
          {catalogLoading ? <div className="ft-books-loading" role="status">Loading the resource catalog…</div> : catalogError ? <div className="ft-books-empty"><h3>Catalog unavailable</h3><p>{catalogError}</p><button onClick={() => setReloadKey((value) => value + 1)}>Retry</button></div> : results.length ? <><div className="ft-resource-grid">{visibleResults.map((item, index) => <article className="ft-resource-card" key={item.id + item.url}>
            <BookmarkButton item={shelfRef(item.id, item.title, item.language)} saved={shelfIds.includes(`book:${item.id}`)} />
            <div className={`ft-resource-cover ft-cover-${index % 6}`}><span>{item.language.slice(0, 2).toUpperCase()}</span><small>FREE PROGRAMMING BOOKS</small><b>{item.language}</b><i>FLAMETECH LIBRARY</i></div>
            <div className="ft-resource-card-body"><div className="ft-card-tags"><span>{item.language}</span><span>{item.format}</span></div><h3>{item.title}</h3><p>{item.author || 'Author not listed in catalog'}</p><div className="ft-resource-actions"><button onClick={() => openBook(item)}>Open resource <b>↗</b></button><a href={item.sourceUrl} target="_blank" rel="noreferrer" title="View this entry in the source catalog">Source</a></div></div>
          </article>)}</div>{visibleCount < results.length && <button className="ft-books-load-more" onClick={() => setVisibleCount((count) => count + 48)}>Show more resources <span>({(results.length - visibleCount).toLocaleString()} left)</span></button>}</> : <div className="ft-books-empty"><span>⌕</span><h3>No matching resources</h3><p>Try another title or clear one of your filters.</p><button onClick={() => { setQuery(''); setLanguage('All topics'); setFormat('All formats'); }}>Clear filters</button></div>}
          <footer className="ft-books-footer">Catalog entries are links to their original publishers. Availability and reuse terms depend on each resource. <a href="https://github.com/EbookFoundation/free-programming-books/blob/main/LICENSE" target="_blank" rel="noreferrer">Catalog license and attribution</a>.</footer>
        </div>
      ) : <section className={`ft-reader ${fullscreen ? 'ft-reader-fullscreen' : ''}`} aria-label="Book reader">
        <div className="ft-reader-toolbar"><button onClick={() => { setSelected(null); setFullscreen(false); }}>← <span>Library</span></button><div className="ft-reader-book-title"><b>{selected.title}</b><small>{selected.language} · {isCustomBook(selected) ? 'Interactive book' : selected.format}</small></div>
          {isCustomBook(selected) ? <><button onClick={() => setTocOpen((value) => !value)} aria-expanded={tocOpen}>☷ <span>Contents</span></button><div className="ft-reader-pages"><button onClick={() => setPage((value) => Math.max(0, value - pageStep))} disabled={page === 0} aria-label="Previous page">←</button><span>{page + 1}{!narrowReader && `–${Math.min(total, page + 2)}`} / {total}</span><button onClick={() => setPage((value) => Math.min(total - 1, value + pageStep))} disabled={page >= total - pageStep} aria-label="Next page">→</button></div><button onClick={() => setFullscreen((value) => !value)} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>⛶ <span>Fullscreen</span></button></> : <a className="ft-reader-original" href={selected.url} target="_blank" rel="noreferrer">Open original resource ↗</a>}
        </div>
        {isCustomBook(selected) ? <div className="ft-reader-layout">
          {tocOpen && <aside className="ft-reader-toc"><h3>Contents</h3>{selected.pages.map((item, index) => <button className={page === index ? 'active' : ''} key={item.chapter} onClick={() => { setPage(index); setTocOpen(false); }}>{item.chapter}<small>{item.heading}</small></button>)}</aside>}
          <div className="ft-book-stage"><button className="ft-page-arrow ft-page-prev" onClick={() => setPage((value) => Math.max(0, value - pageStep))} disabled={page === 0} aria-label="Previous page">‹</button><div className="ft-paper-spread"><LessonPageView book={selected} pageIndex={page} />{!narrowReader && <LessonPageView book={selected} pageIndex={page + 1} />}</div><button className="ft-page-arrow ft-page-next" onClick={() => setPage((value) => Math.min(total - 1, value + pageStep))} disabled={page >= total - pageStep} aria-label="Next page">›</button></div>
        </div> : <div className="ft-pdf-reader"><div className="ft-pdf-notice"><span>↗</span><div><b>Reading the original PDF</b><p>{selected.id === localNodeBook.id ? 'GoalKicker book compiled from Stack Overflow documentation. See the source page for contributor credits and terms.' : 'If the document cannot be shown here, open the resource from its original link.'}</p></div><a href={selected.url} target="_blank" rel="noreferrer">Open PDF ↗</a>{selected.id === localNodeBook.id && <a href={selected.sourceUrl} target="_blank" rel="noreferrer">Source &amp; terms ↗</a>}</div>{selected.format === 'PDF link' ? <iframe title={`Original PDF: ${selected.title}`} src={selected.url} loading="lazy" referrerPolicy="no-referrer" /> : <div className="ft-online-reader"><span className="ft-book-tag">EXTERNAL LEARNING RESOURCE</span><h1>{selected.title}</h1><p>{selected.author || 'Author not listed'} · {selected.language}</p><p>This item is hosted by its original publisher. FlameTech keeps the catalog title and source attribution, and does not copy or rehost the book.</p><a href={selected.url} target="_blank" rel="noreferrer">Visit original resource ↗</a></div>}</div>}
      </section>}
    </main>
  );
}

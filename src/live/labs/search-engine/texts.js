/* The library of this page. The first six pages are those of examples/demo.rs, so the story shows the numbers that the demo
   prints. Everything here is made up. */
export const PAGES = {
  1: ['Bread', 'How to bake bread. The dough rests in the oven for an hour, and the crust gets dark.'],
  2: ['Index', 'A database index is a sorted list. With an index the database reads a few rows. Without an index the database reads the whole table.'],
  3: ['Copies', 'Copy the database every night. A copy that nobody has tried is not a copy.'],
  4: ['Cook book', 'At the end of a cook book is a list: apples on page 12, bread on page 40.'],
  5: ['Fast', 'A small index keeps the database fast.'],
  6: ['Course', 'The last day of the course: the index, the database, the tools, and the list of the books.'],
  7: ['Pizza', 'A pizza oven for the garden. The oven gets hot in an hour. Clean the oven when it is cold.'],
  8: ['Tables', 'Book a table for tonight. A table at the window, or the table in the garden?'],
};
export const NAMES = Object.fromEntries(Object.entries(PAGES).map(([k, [name]]) => [k, name]));
export const text = (doc) => PAGES[doc][1];

/* one word 40 times, and the other one once */
export const stuffed = (often, once) => `Cheap ${once}! ` + `${often} `.repeat(40).trim();
/* a book has every word, and most of them often */
export const BOOK = Array.from({ length: 12 }, (_, i) => `Chapter ${i + 1}. The index of a big database is on a table in the garden, the oven is cold, and ${i % 3 ? 'nobody is' : 'we bake bread'} at home. In the evening a friend comes in with an old book, reads for an hour at the window, and goes away when the night is dark.`).join(' ');
/* the old page about bread gets a new text */
export const NEWS = 'How to bake bread in a small oven. Give the dough an hour, and turn the bread in the oven once.';

/* the five questions of the test, and the page that an editor would put on top */
export const ASKED = [['database index', 2], ['the index', 2], ['the oven', 7], ['bake bread', 1], ['the table', 8]];

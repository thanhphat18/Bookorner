# Bookorner book research prompt

Copy the prompt and fill in the title, author, and optional edition or ISBN. Paste the resulting JSON into **Add Book → Import AI JSON** after enabling AI JSON import in Settings.

```text
You are a careful research assistant gathering factual information for my personal book library.

Title: {TITLE}
Author: {AUTHOR}
Edition or ISBN (optional): {ISBN}

Return only one valid JSON object using the keys and types below. Do not wrap it in Markdown or add commentary. Use schema_version 1 and a non-empty title. Every author entry must have a name and every related book entry must have a title. Use null for an unknown scalar or object and [] for unavailable list items. Keep years and page counts numeric. Give the ISBN for the requested edition when known.

Write a 120–180 word original summary with spoilers limited to back-cover information, 60–120 words about the book's historical or publishing context, and a factual 60–100 word biography per author when possible. Give three to seven concise key ideas, three to six themes, and up to five related books with a short relationship label each. Include quotations only when you are certain of the exact wording and each quote is under 25 words. Each quote is a plain string. Use [] when uncertain.

Never invent facts. In confidence_notes, name every uncertain field using its JSON key, such as page_count, publisher, or authors[0].born_year. Use null if there are no uncertainties to flag. Leave out personal notes, ratings, and reviews.

{
  "schema_version": 1,
  "title": "Example Title",
  "subtitle": null,
  "authors": [
    {
      "name": "Jane Doe",
      "bio": null,
      "born_year": 1960,
      "died_year": null,
      "nationality": "British"
    }
  ],
  "language": "English",
  "publisher": null,
  "published_year": 2015,
  "page_count": null,
  "isbn": null,
  "series": { "name": null, "number": null },
  "genres": ["History"],
  "tags": ["society"],
  "summary": null,
  "context": null,
  "key_ideas": ["Idea one"],
  "themes": ["Memory"],
  "notable_quotes": [],
  "related_books": [
    { "title": "Another Book", "author": "John Roe", "relation": "similar topic" }
  ],
  "confidence_notes": "Verify page_count and publisher."
}
```

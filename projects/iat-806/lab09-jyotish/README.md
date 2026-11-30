# Lab 09 — Birth Chart App

A one-page Jyotish (Vedic) birth chart. You paste an OpenRouter key, enter the date, time and place of birth, and the page shows the essential chart, a slowly rotating sacred geometry for the Moon sign, and a reading written by a free AI model.

## How it was made, step by step

1. **Start from the Lab 09 exercise.** Same idea as `lab09-inclass`: the visitor pastes their own OpenRouter key, the page sends a prompt to the chat endpoint (`https://openrouter.ai/api/v1/chat/completions`) with `Authorization: Bearer <key>`. The key is only held in the page, never saved.
2. **Decide who does what.** Language models are bad at astronomy, so the AI does not calculate. The browser calculates the chart (`chart.js`), and the AI only writes the reading from those numbers (`app.js`). This follows the rule in `VEDIC_ENGINE_SPEC.md`: never compute chart values with an LLM.
3. **Get the planet positions.** `chart.js` uses the `astronomy-engine` library (loaded from jsDelivr) for the apparent positions of the Sun, Moon and planets, and the sidereal time for the ascendant.
4. **Make them Jyotish (sidereal).** Subtract the Lahiri ayanamsa (23.2455° at 1950 plus precession) from the tropical longitudes. Rahu is the mean node and Ketu is opposite it. Houses are whole sign, counted from the rising sign.
5. **Time zone.** The place search (Open-Meteo geocoding) returns latitude, longitude and an IANA time zone name. The browser's `Intl` turns that name into the UTC offset for the birth date, so old daylight saving rules work. Before 1900 the page warns that the clock was local mean time.
6. **Nakshatras and dasha.** Each longitude is divided into 27 nakshatras of 13°20' and 4 padas each. The Moon's position in its nakshatra gives the Vimshottari dasha balance, then the main and sub periods are counted forward (Ketu, Venus, Sun, Moon, Mars, Rahu, Jupiter, Saturn, Mercury; 7, 20, 6, 10, 7, 18, 16, 19, 17 years).
7. **Check the numbers.** I compared the page's calculation with Swiss Ephemeris (`pyswisseph` with the real ephemeris files) on six charts: ascendant, Sun and Moon within 2 arcseconds, other planets within 15. The spec's test chart (1979-04-01, 15:00, Tehran) gives Leo 5°59' rising, as expected.
8. **Sacred geometry.** `shapes.js` builds 12 shapes by placing their points and joining the closest pairs. The Moon sign's element picks the family (fire tetrahedron, earth cube, air octahedron, water icosahedron), and the other signs of that element get related shapes. A canvas draws the wireframe turning slowly (the tesseract turns in 4D). It stops turning if the visitor prefers reduced motion.
9. **The page.** `index.html` keeps the site header, footer and `style.css`, so the colors are the site's own (`--accent`, `--muted`, `--paper`, `--ink`, `--hover`). The terminal look is a few lines of CSS: framed panels with `[ title ]` bars, `$` prompts, monospace font.
10. **The free model.** The page asks OpenRouter for its model list, keeps the free text models, puts Nemotron 3 Ultra and MiniMax M3 first, and always offers `openrouter/free` (a router that picks any free model).
11. **Safety.** Everything from the AI or the place search is inserted with `textContent`, never as HTML.
12. **Test.** A headless browser ran the page with the geocoder and OpenRouter stubbed: no errors, correct chart, rotating canvas, bad input messages.

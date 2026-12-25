# Website accessibility review, 25 December 2026

This review uses [WCAG 2.2 levels A and AA](https://www.w3.org/TR/WCAG22/) for the public website. The [coverage page](https://specification.website/wcag-coverage/) measures what the specification teaches. These results concern using the site.

## Scope and results

The production build contained 217 HTML pages, including the 404 page. Chrome ran axe-core 4.14.1 with the WCAG A and AA tags at 1280 × 800 in light mode and 320 × 640 in dark mode. Before the changes, axe reported 106 low-contrast code tokens, five closely spaced source links and four instances of keyboard-inaccessible scrolling across those runs. Some elements appear in both layouts. The repeat scans reported zero violations. Axe left contrast decisions for symbols and overlapping code spans to human review.

Nine topic pages scrolled sideways at 320 CSS pixels. After the fixes, the document width fit the viewport across all pages, including with increased text spacing at 320 and 1024 pixels and a doubled root font size at 640 pixels. A width check alone cannot detect every clipped word or overlapping control.

## Criteria and regression checks

The following groups cover the 55 current A and AA criteria. Interaction checks sample the shared templates and workflows. They do not establish conformance for every page, browser or assistive technology.

- **1.1.1, 1.2.1–1.2.5, 1.4.2, 1.4.5.** The build has no audio, video, canvas or image elements. The header icons are decorative or have named controls. The home diagram uses real text and links and now exposes a named group.
- **1.3.1–1.3.5, 1.4.1.** Review headings, lists, table headers, reading order and text status labels. Check portrait and landscape layouts. The search and checklist do not request personal details.
- **1.4.3, 1.4.11.** Compare syntax comments against the tinted code surface in both themes. Check the switch track, search field and focus indicators against their surroundings. Try forced colours with the keyboard.
- **1.4.4, 1.4.10, 1.4.12.** At narrow widths check the international URL structure table, inline code, topic cards and home status counts. Increase line height to 1.5, paragraph spacing to 2em, letter spacing to 0.12em and word spacing to 0.16em. Check the page and separately scrollable code samples.
- **1.4.13, 2.1.1, 2.1.2, 2.1.4.** Use Tab and Shift+Tab. Open the mobile disclosure with Enter, tab past its last link and verify it closes. Escape returns focus to the summary. Open search with the button or Ctrl/Command+K, use arrow keys to select a result and Escape to return. Check the MCP examples with arrow keys. No essential content depends on hover.
- **2.2.1, 2.2.2, 2.3.1.** No timed tasks, auto-scrolling content or flashing sequences were found in the templates.
- **2.4.1–2.4.7, 2.4.11.** Follow the skip link to main. Check titles, headings and link purpose, especially the site's own privacy policy versus the topic. Browse through search, categories and the checklist. Use Shift+Tab through populated search results and other controls under the sticky header and reach the end of long contents lists in short windows.
- **2.5.1–2.5.4, 2.5.7, 2.5.8.** Controls use ordinary links, buttons and native form inputs. Check visible labels against accessible names and source links on Considered at narrow widths. No custom gestures, motion controls or required dragging were found.
- **3.1.1, 3.1.2, 3.2.1–3.2.4, 3.2.6.** The document language is British English. Review passages in context separately from code and technical names. Check shared navigation, contribution links, search and theme controls for consistent naming and order. Moving focus should not navigate.
- **3.3.1–3.3.4, 3.3.7, 3.3.8.** Check labels and instructions for filters, search and copy fallback. Ticks can be reversed and clearing the list requires confirmation. There is no account, checkout or multi-step submission flow.
- **4.1.2, 4.1.3.** Check the stable “Dark theme” name and changing switch state. Inspect the search dialog after Pagefind loads for duplicate IDs. Check live results, progress after ticking a box, persistence on reload and feedback when storage or clipboard access fails.

## Safari and VoiceOver follow-up, 25 December 2026

On a Mac running macOS 15.7.7 and Safari 18.6, we checked VoiceOver’s caption panel while navigating the production site and a local production build with the keyboard. VoiceOver announced zero, one and eleven search results across the dialog and Search page. It also read the selected result, focus returning after Escape, the theme switch state, the current category on its index, checkbox changes, progress totals and the open-items filter.

Following an article contents link or checklist category scrolled the page but left VoiceOver describing the link. Making the destination heading focusable with `tabindex="-1"` fixed both cases. VoiceOver announced the destination heading and level, including on a zoomed article. Tab from the Foundations heading reached the first checkbox.

## Further verification

NVDA with Firefox and screen readers on physical phones remain separate checks. A narrow Safari window exercises the responsive menu but does not reproduce touch exploration.

### Search and navigation regression checks

- On the Search page and in the search dialog, try a query with no matches, a single match and more than ten matches. Compare the spoken total with the visible summary. Reach a result past the first ten. The dialog needs its own status because the rest of the page becomes inert while it is open.
- Open the dialog from the Search button, then dismiss it and verify focus returns to that button. Repeat from another control using the keyboard shortcut and verify focus returns to the original control.
- On a category index, check that the category navigation identifies the current page. Open a topic and confirm that the same category is identified as the current location. Use the screen reader's landmarks list to find “On this page” and follow a link to an article heading.

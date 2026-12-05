# Static PDF Operations

Merge, split, rearrange, unlock and create PDFs. Everything runs in the browser. There is no server, so files are never uploaded or stored.

## Tools

- **Merge and rearrange:** add several PDFs, drag pages into order, rotate or delete pages, save one PDF.
- **Print layout** (inside Merge and rearrange): put several pages on each sheet of paper. Choose A5, A4, A3, US Letter or US Legal, and 1, 2, 4, 6 or 9 pages per sheet, or a custom count for each sheet (for example 1 page on the first sheet, then 4 on the next). Choose how the paper is flipped for two-sided printing. A live preview shows every sheet, and the saved PDF matches it. Print the saved file at Actual size (100%).
- **Split:** by page ranges (`1-3, 5, 7-9`), every N pages, or one file per page. Several files download as a zip.
- **Images to PDF:** JPG, PNG and WebP images, one per page, with reorder, rotate, page size and margin.
- **Remove password:** enter the password once and save a copy that opens without one. Protected files added to any tool ask for the password automatically.

## How privacy is enforced

- Static site only. No backend, database, analytics or third-party scripts.
- A Content Security Policy in `index.html` allows the page to load only its own files: `connect-src 'self'`, `form-action 'none'`, `default-src 'none'`. The page cannot send data to another server. GitHub Pages cannot set HTTP headers, so the policy is a `<meta>` tag.
- All libraries are bundled at build time. Nothing loads from a CDN at runtime.
- Files are held in memory only. Nothing is written to localStorage, IndexedDB or the cache. The service worker (`public/sw.js`) caches only the app's own files so it works offline.
- Closing or reloading the tab clears everything.

To check it yourself, open the browser's Network tab while using a tool, or turn off your connection after the page has loaded.

## Libraries

- [pdf-lib](https://pdf-lib.js.org/): create, copy and rotate pages.
- [pdf.js](https://mozilla.github.io/pdf.js/): page previews.
- [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm): removes encryption without re-rendering pages.
- [fflate](https://github.com/101arrowz/fflate): zip files for split output.

## Develop

```sh
npm install
npm run dev
```

`npm run build` type-checks and builds to `dist/`.

## Deploy to GitHub Pages

1. In the repository, go to Settings, then Pages, and set the source to **GitHub Actions**.
2. Push to `main`. `.github/workflows/deploy.yml` builds and publishes the site. Pull requests run the build only.

## Known limits

- Very large PDFs (hundreds of MB) can run out of memory, because everything is processed in the tab.
- Page previews are rendered one at a time, so a large file fills in gradually.
- Word, Excel and other formats to PDF are not supported.

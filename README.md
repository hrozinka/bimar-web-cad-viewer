# BIMař Web CAD Viewer

Open DWG and DXF drawings in the browser. The drawing is processed locally and is **never uploaded**.

Site teams, investors and small design offices often only need to look at a drawing and measure something, without a CAD licence or sending project files to a third-party server.

**Live version:** https://bimar.cz/cad-viewer/

> Status: preview. The user interface is currently in Czech; an English translation is on the roadmap.

![The viewer showing a synthetic sample drawing](docs/screenshot.jpg)

## Features
- Opens DWG and DXF files
- Layer list with search and on/off switching
- Dimension, area and angle measurement
- Unit selection (from drawing, mm, cm, m)
- Export of the current view with dimensions to PNG

## Run it locally
Requires Node.js 22+ and Python 3.

```bash
npm ci
npm run build
npm run preview
```

`npm run build` writes a static site to `dist/`. Host it in any folder; `public/.htaccess` holds the Content-Security-Policy used on Apache.

## Privacy
The drawing stays in your browser. Fonts for drawing text are fetched from jsDelivr (only the font name is sent).

## Known limitations
- Very large drawings may be slow or run out of browser memory.
- Verify important measurements against the original documentation.
- No automated tests yet.

## Roadmap
1. English user interface
2. Automated tests with synthetic sample drawings
3. Better performance on large drawings

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License
GPL-3.0-or-later, because DWG reading is built on [GNU LibreDWG](https://www.gnu.org/software/libredwg/). See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by [Michal Kochtík](https://github.com/hrozinka), [BIMař](https://bimar.cz).

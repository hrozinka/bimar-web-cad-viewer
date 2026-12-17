"""Zabalí zdrojový kód webového prohlížeče do public/zdroj.zip (povinnost GPL)."""
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
names = ["index.html", "vite.config.js", "package.json", "package-lock.json", "scripts/copy-workers.mjs",
         "scripts/pack-source.py", "src/main.js", "src/dims.js", "src/style.css", "public/o-programu.html", "public/.htaccess"]
with zipfile.ZipFile(root / "public" / "zdroj.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in names:
        z.write(root / name, "cad-viewer/" + name)
print("zdroj.zip")

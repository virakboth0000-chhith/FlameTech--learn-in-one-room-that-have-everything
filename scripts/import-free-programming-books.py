#!/usr/bin/env python3
"""Import resource links from an EbookFoundation/free-programming-books ZIP."""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT_NAME = "free-programming-books-main/"
SUPPORTED_GROUPS = {"books", "courses", "more", "casts"}
LINK_RE = re.compile(r"^\s*[*+-]\s+\[([^\]]+)\]\((https?://[^)]+)\)(?:\s*[-–—]\s*(.*))?\s*$")
HEADING_RE = re.compile(r"^#{2,5}\s+(.+?)\s*#*\s*$")


def resource_format(group: str, filename: str, url: str) -> str:
    if group == "books":
        return "PDF link" if re.search(r"\.pdf(?:$|[?#])", url, re.I) else "Online book"
    if group == "courses":
        return "Online course"
    if "tutorials" in filename:
        return "Interactive tutorial"
    if "playgrounds" in filename:
        return "Code playground"
    if "cheatsheets" in filename:
        return "Cheat sheet"
    if "problem-sets" in filename:
        return "Problem set"
    if group == "casts":
        return "Podcast / screencast"
    return "Online resource"


def import_catalog(archive: Path) -> dict:
    records = []
    with zipfile.ZipFile(archive) as zipped:
        files = [
            name for name in zipped.namelist()
            if name.startswith(ROOT_NAME)
            and name.endswith(".md")
            and name.split("/")[1] in SUPPORTED_GROUPS
        ]
        if not files or not any("books/free-programming-books-langs.md" in name for name in files):
            raise ValueError("ZIP layout is not recognized; expected books/free-programming-books-langs.md.")

        for filename in files:
            group, base = filename.split("/")[1], filename.split("/")[-1]
            locale_match = re.search(r"-(ar|az|bg|bn|ca|cs|da|de|el|en|es|et|fa_IR|fi|fr|he|hi|hu|hy|id|it|ja|kk|km|kn|ko|lv|ml|mr|my|ne|nl|no|pa|pl|pt_BR|pt_PT|ro|ru|si|sk|sl|sr|sv|ta|te|th|tr|uk|ur|vi|zh_TW|zh)\.md$", base, re.I)
            locale = locale_match.group(1).replace("_", "-").upper() if locale_match else None
            topic = "Programming"
            for line_number, line in enumerate(zipped.read(filename).decode("utf-8-sig").splitlines(), 1):
                heading = HEADING_RE.match(line)
                if heading:
                    candidate = re.sub(r"\s+#+\s*$", "", heading.group(1)).strip()
                    if candidate.lower() not in {"index", "intro", "introduction", "all", "by programming language", "by subject", "by courses", "by podcast", "by podcasts and screencasts"}:
                        topic = candidate
                match = LINK_RE.match(line)
                if not match:
                    continue
                title, url, author = match.groups()
                title, url = html.unescape(title).strip(), html.unescape(url).strip()
                records.append({
                    "id": str(len(records) + 1), "title": title, "url": url,
                    "author": html.unescape(author).strip(" .") if author else None,
                    "language": topic, "catalogLanguage": locale,
                    "format": resource_format(group, base, url),
                    "source": "Free Programming Books",
                    "sourceUrl": "https://github.com/EbookFoundation/free-programming-books/blob/main/" + group + "/" + base,
                    "sourceLine": line_number,
                })

    seen = set()
    unique = []
    for record in records:
        key = record["url"].lower()
        if key not in seen:
            seen.add(key)
            unique.append(record)
    return {
        "sourceRepository": "https://github.com/EbookFoundation/free-programming-books",
        "sourceArchive": archive.name,
        "generatedAt": datetime.now(timezone.utc).date().isoformat(),
        "total": len(unique),
        "resources": unique,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Path to the downloaded repository ZIP")
    parser.add_argument("--output", type=Path, default=Path("public/books-catalog.json"))
    args = parser.parse_args()
    try:
        catalog = import_catalog(args.archive)
    except (OSError, zipfile.BadZipFile, ValueError, UnicodeDecodeError) as error:
        print(f"Catalog import failed: {error}", file=sys.stderr)
        return 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Imported {catalog['total']:,} unique resource links into {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

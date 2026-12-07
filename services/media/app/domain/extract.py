"""Main-text extraction for reader mode (spec 003, HU-12, RNF-15).

The output is plain text only: no markup from third-party pages ever reaches Raddan's page.
"""

import re

from bs4 import BeautifulSoup

MIN_PARAGRAPH_CHARS = 40
MAX_PARAGRAPHS = 300
MAX_TITLE_CHARS = 300

_NOISE_TAGS = (
    "script", "style", "noscript", "template", "nav", "header", "footer", "aside", "form",
    "iframe", "svg", "canvas", "button", "select", "dialog", "figure",
)
# Reference marks such as "[1]", "[12]" or "[cita requerida]" make no sense when read aloud.
_REFERENCE = re.compile(r"\[\s*(?:\d{1,3}|[^\]\d]{1,25})\s*\]")
_SPACE_BEFORE_PUNCTUATION = re.compile(r"\s+([,.;:!?)\]»])")
_SPACE_AFTER_OPENING = re.compile(r"([(\[«¿¡])\s+")


def _clean(text: str) -> str:
    text = " ".join(_REFERENCE.sub("", text).split())
    text = _SPACE_BEFORE_PUNCTUATION.sub(r"\1", text)
    return _SPACE_AFTER_OPENING.sub(r"\1", text)


def _title(soup: BeautifulSoup) -> str:
    meta = soup.find("meta", attrs={"property": "og:title"})
    candidates = [
        meta.get("content") if meta else None,
        soup.title.get_text() if soup.title else None,
    ]
    heading = _clean(soup.h1.get_text()) if soup.h1 else ""
    for candidate in candidates:
        if isinstance(candidate, str) and candidate.strip():
            title = _clean(candidate)
            # "Arguedas - Wikipedia, la enciclopedia libre": the page heading is the clean title.
            if heading and heading in title:
                title = heading
            return title[:MAX_TITLE_CHARS]
    return heading[:MAX_TITLE_CHARS]


def _paragraphs(root) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for element in root.find_all(["p", "blockquote"]):
        # Inline tags are joined without extra spaces; line breaks become spaces.
        for line_break in element.find_all("br"):
            line_break.replace_with(" ")
        text = _clean(element.get_text())
        if len(text) >= MIN_PARAGRAPH_CHARS and text not in seen:
            seen.add(text)
            found.append(text)
            if len(found) == MAX_PARAGRAPHS:
                break
    return found


def extract_main_text(document: str | bytes, encoding: str | None = None) -> tuple[str, list[str]]:
    """Return (title, paragraphs). Bytes without a known encoding are sniffed (meta charset)."""
    soup = BeautifulSoup(document, "html.parser", from_encoding=encoding if isinstance(document, bytes) else None)
    title = _title(soup)
    for tag in soup(_NOISE_TAGS):
        tag.decompose()
    for hidden in soup.select('[aria-hidden="true"], [role="navigation"], [hidden], sup.reference'):
        hidden.decompose()

    for root in (soup.find("article"), soup.find("main"), soup.body, soup):
        if root is None:
            continue
        paragraphs = _paragraphs(root)
        if paragraphs:
            return title, paragraphs
    return title, []

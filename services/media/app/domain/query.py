"""Query normalization for cache keys (spec 002, RF-08)."""

import re
import unicodedata

_STOPWORDS = frozenset(
    {"de", "del", "la", "las", "el", "los", "un", "una", "unos", "unas", "y", "en", "para", "por",
     "con", "sobre", "video", "videos"}
)


def normalize_query(query: str) -> str:
    decomposed = unicodedata.normalize("NFD", query.lower())
    plain = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    words = re.sub(r"[^\w\s]", " ", plain).split()
    meaningful = [w for w in words if w not in _STOPWORDS]
    # A query made only of stopwords still needs a key of its own.
    return " ".join(meaningful or words)

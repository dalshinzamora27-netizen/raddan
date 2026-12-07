"""Text normalization for voice commands (spec 001, CA-04.2)."""

import re
import unicodedata

# Courtesy words and the wake word are removed so they never affect matching.
_FILLER_WORDS = ("por favor", "porfavor", "porfa", "oye", "hey", "raddan", "radan")
_FILLER_PATTERN = re.compile(r"\b(" + "|".join(_FILLER_WORDS) + r")\b")


def strip_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def normalize(text: str) -> str:
    """Lowercase, remove accents, punctuation, courtesy words and the wake word."""
    result = strip_accents(text.lower())
    result = re.sub(r"[^\w\s]", " ", result)
    result = _FILLER_PATTERN.sub(" ", result)
    return re.sub(r"\s+", " ", result).strip()

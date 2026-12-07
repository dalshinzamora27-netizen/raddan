"""Spanish number words (already normalized: lowercase, no accents)."""

_ORDINALS = {
    "primer": 1, "primero": 1, "primera": 1,
    "segundo": 2, "segunda": 2,
    "tercer": 3, "tercero": 3, "tercera": 3,
    "cuarto": 4, "cuarta": 4,
    "quinto": 5, "quinta": 5,
    "sexto": 6, "sexta": 6,
    "septimo": 7, "septima": 7,
    "octavo": 8, "octava": 8,
    "noveno": 9, "novena": 9,
    "decimo": 10, "decima": 10,
}  # fmt: skip

_CARDINALS = {
    "un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6,
    "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "quince": 15, "veinte": 20, "treinta": 30,
    "cuarenta": 40, "cincuenta": 50, "sesenta": 60, "noventa": 90,
}  # fmt: skip

ORDINAL_OR_CARDINAL = "|".join(sorted({*_ORDINALS, *_CARDINALS}, key=len, reverse=True))


def to_int(word: str | None) -> int | None:
    if not word:
        return None
    if word.isdigit():
        return int(word)
    return _ORDINALS.get(word) or _CARDINALS.get(word)

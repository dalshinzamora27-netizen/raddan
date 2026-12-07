"""CA-04.2: case, accents, punctuation and courtesy words do not affect matching."""

import pytest

from app.domain.normalizer import normalize


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("AYUDA", "ayuda"),
        ("¿Qué puedes hacer?", "que puedes hacer"),
        ("Raddan, ayuda por favor", "ayuda"),
        ("Oye Raddan, repite", "repite"),
        ("  habla   más   despacio  ", "habla mas despacio"),
        ("Radán, cancela", "cancela"),
    ],
)
def test_normalize(raw: str, expected: str) -> None:
    assert normalize(raw) == expected

"""RF-08: equivalent phrasings share the same cache key."""

import pytest

from app.domain.query import normalize_query


@pytest.mark.parametrize(
    "query",
    [
        "cocina peruana",
        "Cocina Peruana",
        "videos de cocina peruana",
        "Videos de cocina peruana!",
        "  cocina   peruana ",
    ],
)
def test_equivalent_queries_share_key(query: str) -> None:
    assert normalize_query(query) == "cocina peruana"


def test_accents_are_removed() -> None:
    assert normalize_query("música andina") == "musica andina"


def test_query_with_only_stopwords_keeps_its_words() -> None:
    assert normalize_query("Videos") == "videos"

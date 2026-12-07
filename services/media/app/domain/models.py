from typing import Literal

from pydantic import BaseModel

CacheStatus = Literal["HIT", "MISS", "STALE"]


class Video(BaseModel):
    id: str
    titulo: str
    canal: str
    miniatura: str
    duracion_segundos: int | None = None


class SearchResponse(BaseModel):
    consulta: str
    resultados: list[Video]


class YouTubeUnavailableError(Exception):
    """YouTube did not answer, the key is missing or the daily API quota is exhausted."""


class ClientQuotaExceededError(Exception):
    """This client used all its uncached searches for today (RNF-12)."""

"""Models and errors of the web module (spec 003)."""

from pydantic import BaseModel


class Summary(BaseModel):
    titulo: str
    extracto: str
    url: str
    fuente: str = "Wikipedia"


class WebResult(BaseModel):
    titulo: str
    url: str
    sitio: str
    descripcion: str


class WebSearchResponse(BaseModel):
    consulta: str
    pagina: int
    proveedor: str
    resultados: list[WebResult]


class Page(BaseModel):
    titulo: str
    url: str
    sitio: str
    parrafos: list[str]


class WebUnavailableError(Exception):
    """Wikipedia or the search provider did not answer."""


class UnsafeUrlError(Exception):
    """The URL points to something Raddan must never fetch (RNF-14)."""


class UnreadablePageError(Exception):
    """The page exists but its text cannot be read (CA-12.3)."""

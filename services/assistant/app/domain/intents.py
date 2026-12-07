"""Intent model and parser interface (Strategy pattern, ADR-05)."""

from typing import Protocol

from pydantic import BaseModel, Field

UNKNOWN = "desconocido"


class Intent(BaseModel):
    intencion: str
    parametros: dict[str, str | int] = Field(default_factory=dict)
    confianza: float = Field(ge=0.0, le=1.0)

    @classmethod
    def unknown(cls) -> "Intent":
        return cls(intencion=UNKNOWN, confianza=0.0)


class IntentParser(Protocol):
    def parse(self, text: str) -> Intent: ...

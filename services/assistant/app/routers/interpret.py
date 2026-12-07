"""POST /interpret: phrase -> structured intent (spec 001, RF-03)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.domain.intents import Intent, IntentParser
from app.domain.rule_parser import RuleParser

router = APIRouter()

_parser = RuleParser()


def get_parser() -> IntentParser:
    return _parser


class InterpretRequest(BaseModel):
    texto: str = Field(min_length=1, max_length=500)


@router.post("/interpret", response_model=Intent)
def interpret(
    request: InterpretRequest, parser: Annotated[IntentParser, Depends(get_parser)]
) -> Intent:
    return parser.parse(request.texto)

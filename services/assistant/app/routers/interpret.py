"""POST /interpret: phrase -> structured intent (spec 001 RF-03, spec 007 RF-28)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.domain.hybrid_parser import HybridParser
from app.domain.intents import Intent

router = APIRouter()


def get_parser(request: Request) -> HybridParser:
    return request.app.state.parser


class InterpretRequest(BaseModel):
    texto: str = Field(min_length=1, max_length=500)


@router.post("/interpret", response_model=Intent)
async def interpret(request: InterpretRequest, parser: Annotated[HybridParser, Depends(get_parser)]) -> Intent:
    return await parser.parse(request.texto)

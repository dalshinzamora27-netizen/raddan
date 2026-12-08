import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.domain.hybrid_parser import HybridParser
from app.domain.rule_parser import RuleParser
from app.routers import interpret


def build_parser() -> tuple[HybridParser, object | None]:
    """Rules only, unless an API key and Redis are configured (spec 007, CA-22.1)."""
    rules = RuleParser()
    redis_url = os.getenv("REDIS_URL")
    if not os.getenv("ANTHROPIC_API_KEY") or not redis_url:
        return HybridParser(rules), None

    import anthropic
    from redis.asyncio import Redis

    from app.adapters.claude_classifier import DEFAULT_MODEL, ClaudeIntentClassifier
    from app.domain.circuit_breaker import CircuitBreaker

    redis = Redis.from_url(redis_url, socket_timeout=0.5, socket_connect_timeout=0.5)
    # No SDK retries: a retry would break the time limit (RNF-32); the breaker handles failures.
    client = anthropic.AsyncAnthropic(max_retries=0)
    classifier = ClaudeIntentClassifier(
        client,
        model=os.getenv("ANTHROPIC_MODEL", DEFAULT_MODEL),
        timeout_seconds=float(os.getenv("LLM_TIMEOUT_SECONDS", "4")),
    )
    return HybridParser(rules, classifier, CircuitBreaker(redis), redis), redis


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.parser, redis = build_parser()
    yield
    if redis is not None:
        await redis.aclose()


app = FastAPI(
    title="Raddan · Servicio de asistente",
    description="Convierte frases habladas en intenciones estructuradas.",
    version="0.2.0",
    lifespan=lifespan,
)
# Default before startup (tests that skip the lifespan use it, or replace it).
app.state.parser = HybridParser(RuleParser())

# Allowed browser origins, comma separated. In production the gateway takes over this role.
_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _origins if origin.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(interpret.router)


@app.get("/health")
async def health(request: Request) -> dict[str, str]:
    parser: HybridParser = request.app.state.parser
    return {"status": "ok", "service": "assistant", "ia": await parser.ai_state()}

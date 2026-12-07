import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import interpret

app = FastAPI(
    title="Raddan · Servicio de asistente",
    description="Convierte frases habladas en intenciones estructuradas.",
    version="0.1.0",
)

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
def health() -> dict[str, str]:
    return {"status": "ok", "service": "assistant"}

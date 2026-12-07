from fastapi import FastAPI

from app.routers import interpret

app = FastAPI(
    title="Raddan · Servicio de asistente",
    description="Convierte frases habladas en intenciones estructuradas.",
    version="0.1.0",
)

app.include_router(interpret.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "assistant"}

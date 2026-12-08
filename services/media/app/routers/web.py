"""GET /web/summary, /web/search and /web/read (spec 003, RF-12 to RF-14)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.domain.web_models import (
    Page,
    Summary,
    UnreadablePageError,
    UnsafeUrlError,
    WebSearchResponse,
    WebUnavailableError,
)
from app.domain.web_service import WebService

router = APIRouter(prefix="/web")

UNREADABLE = "No puedo leer esa página. Elige otro resultado"


def get_web_service(request: Request) -> WebService:
    return request.app.state.web


Service = Annotated[WebService, Depends(get_web_service)]
Topic = Annotated[str, Query(min_length=1, max_length=200)]


@router.get("/summary", response_model=Summary)
async def summary(response: Response, service: Service, q: Topic) -> Summary:
    try:
        result, status = await service.summary(q)
    except WebUnavailableError as error:
        raise HTTPException(status_code=503, detail="Wikipedia no está disponible") from error
    if result is None:
        # "Not found" is cached too (plan §2), so it also says whether it came from the cache.
        raise HTTPException(status_code=404, detail="Wikipedia no tiene ese tema", headers={"X-Cache": status})
    response.headers["X-Cache"] = status
    return result


@router.get("/search", response_model=WebSearchResponse)
async def search(
    response: Response,
    service: Service,
    q: Topic,
    page: Annotated[int, Query(ge=1, le=10)] = 1,
) -> WebSearchResponse:
    try:
        results, status = await service.search(q, page)
    except WebUnavailableError as error:
        raise HTTPException(status_code=503, detail="La búsqueda web no está disponible") from error
    response.headers["X-Cache"] = status
    return WebSearchResponse(consulta=q, pagina=page, proveedor=service.provider, resultados=results)


@router.get("/read", response_model=Page)
async def read(
    response: Response,
    service: Service,
    url: Annotated[str, Query(min_length=8, max_length=2000)],
) -> Page:
    try:
        page, status = await service.read(url)
    except UnsafeUrlError as error:
        raise HTTPException(status_code=400, detail="Esa dirección no está permitida") from error
    except UnreadablePageError as error:
        raise HTTPException(status_code=422, detail=UNREADABLE) from error
    response.headers["X-Cache"] = status
    return page

"""GET /youtube/search (spec 002, RF-07)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.domain.models import ClientQuotaExceededError, SearchResponse, YouTubeUnavailableError
from app.domain.youtube_search import YouTubeSearchService

router = APIRouter(prefix="/youtube")


def get_search_service(request: Request) -> YouTubeSearchService:
    return request.app.state.youtube_search


def client_id(request: Request) -> str:
    # The gateway will set X-User-Id once users exist (spec 004); until then, the IP.
    return request.headers.get("X-User-Id") or (request.client.host if request.client else "anonymous")


@router.get("/search", response_model=SearchResponse)
async def search(
    response: Response,
    service: Annotated[YouTubeSearchService, Depends(get_search_service)],
    client: Annotated[str, Depends(client_id)],
    q: Annotated[str, Query(min_length=1, max_length=200)],
) -> SearchResponse:
    try:
        results, cache_status = await service.search(q, client)
    except ClientQuotaExceededError as error:
        raise HTTPException(status_code=429, detail="Límite diario de búsquedas alcanzado") from error
    except YouTubeUnavailableError as error:
        raise HTTPException(status_code=503, detail="YouTube no está disponible") from error

    response.headers["X-Cache"] = cache_status
    return SearchResponse(consulta=q, resultados=results)

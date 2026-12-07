import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    jwt_secret: str
    redis_url: str = "redis://localhost:6379/0"
    upstreams: dict[str, str] = field(default_factory=dict)
    cors_origins: tuple[str, ...] = ("http://localhost:5173",)
    # ~60 voice commands per minute: each command makes up to 3 requests (interpret, search, log).
    rate_limit_per_minute: int = 180
    # Only behind a trusted proxy (Cloudflare) may client IP headers be believed; otherwise they can be forged.
    trust_proxy_headers: bool = False

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            jwt_secret=os.environ["JWT_SECRET"],
            redis_url=os.getenv("REDIS_URL", "redis://localhost:6379/0"),
            upstreams={
                "users": os.getenv("USERS_URL", "http://users:8000"),
                "assistant": os.getenv("ASSISTANT_URL", "http://assistant:8000"),
                "media": os.getenv("MEDIA_URL", "http://media:8000"),
            },
            cors_origins=tuple(o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")),
            rate_limit_per_minute=int(os.getenv("RATE_LIMIT_PER_MINUTE", "180")),
            trust_proxy_headers=os.getenv("TRUST_PROXY_HEADERS", "false").lower() == "true",
        )

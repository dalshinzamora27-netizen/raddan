import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str
    database_read_url: str
    redis_url: str
    jwt_secret: str
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    login_max_failures: int = 5
    login_window_seconds: int = 15 * 60

    @classmethod
    def from_env(cls) -> "Settings":
        database_url = os.environ["DATABASE_URL"]
        return cls(
            database_url=database_url,
            # RNF-20: reads go to the replica; without one, to the primary.
            database_read_url=os.getenv("DATABASE_READ_URL") or database_url,
            redis_url=os.getenv("REDIS_URL", "redis://localhost:6379/0"),
            jwt_secret=os.environ["JWT_SECRET"],
        )

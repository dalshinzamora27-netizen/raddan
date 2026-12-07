"""Rule definition shared by every group of intents."""

import re
from collections.abc import Callable
from dataclasses import dataclass, field

ParamExtractor = Callable[[re.Match[str]], dict[str, str | int]]


@dataclass(frozen=True)
class Rule:
    intent: str
    patterns: tuple[str, ...]
    extract: ParamExtractor | None = None
    compiled: tuple[re.Pattern[str], ...] = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(self, "compiled", tuple(re.compile(p) for p in self.patterns))

    def match(self, text: str) -> re.Match[str] | None:
        for pattern in self.compiled:
            if found := pattern.search(text):
                return found
        return None

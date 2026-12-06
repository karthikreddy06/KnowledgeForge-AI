from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import JSONResponse

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class BrowserOriginMiddleware:
    """Reject cross-origin browser writes unless the origin is configured explicitly."""

    def __init__(self, app, allowed_origins: list[str]):
        self.app = app
        self.allowed_origins = frozenset(allowed_origins)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            fetch_site = headers.get("sec-fetch-site")
            if origin not in self.allowed_origins and (
                origin is not None and not self._same_origin(origin, fetch_site, scope, headers)
                or fetch_site in {"cross-site", "same-site"} and origin is None
            ):
                response = JSONResponse(
                    {"code": "origin_forbidden", "detail": "Browser origin is not allowed"}, status_code=403,
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)

    @staticmethod
    def _same_origin(origin, fetch_site, scope, headers):
        # The browser sets Fetch Metadata before the same-origin Vite/Nginx proxy rewrites Host.
        if fetch_site in {"same-site", "cross-site"}:
            return False
        try:
            parsed = urlsplit(origin)
            if not parsed.netloc or parsed.scheme not in {"http", "https"} or parsed.username is not None:
                return False
        except ValueError:
            return False
        return fetch_site == "same-origin" or origin == f"{scope['scheme']}://{headers.get('host')}"

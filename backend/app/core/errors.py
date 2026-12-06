class AppError(Exception):
    def __init__(self, status: int, code: str, detail: str, **metadata):
        super().__init__(detail)
        self.status = status
        self.body = {"detail": detail, "code": code, **metadata}


class ServiceUnavailable(AppError):
    def __init__(self, service: str):
        super().__init__(503, "service_unavailable", f"{service} is unavailable", service=service)

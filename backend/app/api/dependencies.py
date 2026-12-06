from typing import Annotated

from fastapi import Depends, Request

from ..core.services import Services


def app_services(request: Request) -> Services:
    return request.app.state.services


def connected_services(request: Request) -> Services:
    services = app_services(request)
    services.db.initialize()
    return services


Backend = Annotated[Services, Depends(connected_services)]

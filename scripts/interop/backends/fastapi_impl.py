"""Handlers for the generated FastAPI server: becomes openapi_server/impl/users.py."""

from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from openapi_server.apis.default_api_base import BaseDefaultApi
from openapi_server.models.users_create200_response import UsersCreate200Response as User

DB = {}


def body(user):
    # `to_dict()` leaves an absent optional field out; returned as is, FastAPI would send it as null.
    return jsonable_encoder(user.to_dict())


def save(id, request):
    DB[id] = User.from_dict({**request.to_dict(), "id": id, "createdAt": "2026-01-01T00:00:00Z"})
    return JSONResponse(body(DB[id]))


class Users(BaseDefaultApi):
    async def users_get_all(self, limit):
        return JSONResponse([body(user) for user in DB.values()][: limit or 100])

    async def users_create(self, users_create_request):
        return save(str(len(DB) + 1), users_create_request)

    async def users_get_by_id(self, id):
        return JSONResponse(body(DB[id])) if id in DB else JSONResponse({"message": "no user"}, 404)

    async def users_update(self, id, users_create_request):
        return save(id, users_create_request)

    async def users_delete(self, id):
        DB.pop(id, None)

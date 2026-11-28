"""Python client for the public Social2API service."""

import json
import os
import re
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ORIGIN = "https://social2api.com"
TASKS = {"rednote", "douyin", "channels"}


class Social2APIError(Exception):
    def __init__(self, status, code):
        super().__init__(f"Social2API returned {status} ({code})")
        self.status = status
        self.code = code


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, *args, **kwargs):
        return None


class Social2API:
    def __init__(self, api_key=None, *, timeout=120):
        self.api_key = os.environ.get("SOCIAL2API_API_KEY") if api_key is None else api_key
        self.timeout = timeout
        self._opener = build_opener(_NoRedirect())

    def _request(self, path, body=None, *, live=False):
        headers = {"Accept": "application/json"}
        payload = None
        if body is not None:
            payload = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if live:
            if not self.api_key:
                raise ValueError("Set SOCIAL2API_API_KEY before making live requests")
            headers["Authorization"] = "Bearer " + self.api_key
        request = Request(ORIGIN + path, data=payload, headers=headers)
        try:
            with self._opener.open(request, timeout=self.timeout) as response:
                return json.load(response)
        except HTTPError as error:
            with error:
                try:
                    body = json.load(error)
                    code = body.get("code", "request_failed")
                except (AttributeError, ValueError):
                    code = "request_failed"
            raise Social2APIError(error.code, code) from None

    def catalog(self):
        return self._request("/v1/catalog")

    def prices(self):
        return self._request("/prices.json")

    def describe(self, capability):
        if not isinstance(capability, str) or not re.fullmatch(r"[a-z0-9_.-]{1,140}", capability):
            raise ValueError("Invalid capability identifier")
        return self._request("/v1/catalog/capabilities/" + capability)

    def run(self, task, params, *, mode="demo", max_requests=None):
        if task not in TASKS or mode not in {"demo", "live"}:
            raise ValueError("Invalid task or mode")
        body = {"task": task, "params": params, "mode": mode}
        if mode == "live":
            if type(max_requests) is not int or not 1 <= max_requests <= 36:
                raise ValueError("Live runs require a request cap between 1 and 36")
            body["maxRequests"] = max_requests
        return self._request("/api/run", body, live=mode == "live")

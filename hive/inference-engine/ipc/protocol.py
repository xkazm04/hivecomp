"""
JSON-RPC 2.0 Protocol Handler
"""

import json
import logging
from typing import Any, Dict, Optional, Callable

logger = logging.getLogger(__name__)


class JsonRpcError(Exception):
    """JSON-RPC error with code and message."""

    def __init__(self, code: int, message: str, data: Any = None):
        self.code = code
        self.message = message
        self.data = data
        super().__init__(message)

    def to_dict(self) -> Dict[str, Any]:
        error = {"code": self.code, "message": self.message}
        if self.data is not None:
            error["data"] = self.data
        return error


# Standard JSON-RPC 2.0 error codes
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603


class JsonRpcProtocol:
    """
    JSON-RPC 2.0 protocol handler.
    Parses incoming messages and dispatches to request handler.
    """

    def __init__(self, handler: 'RequestHandler'):
        self.handler = handler

    def handle_message(self, message: str) -> Optional[Dict[str, Any]]:
        """
        Parse and handle a JSON-RPC message.
        Returns the response dict, or None for notifications.
        """
        try:
            data = json.loads(message)
        except json.JSONDecodeError as e:
            return self._error_response(
                JsonRpcError(PARSE_ERROR, f"Parse error: {e}"),
                None
            )

        # Validate JSON-RPC structure
        if not isinstance(data, dict):
            return self._error_response(
                JsonRpcError(INVALID_REQUEST, "Request must be an object"),
                None
            )

        if data.get("jsonrpc") != "2.0":
            return self._error_response(
                JsonRpcError(INVALID_REQUEST, "Invalid JSON-RPC version"),
                data.get("id")
            )

        method = data.get("method")
        if not isinstance(method, str):
            return self._error_response(
                JsonRpcError(INVALID_REQUEST, "Method must be a string"),
                data.get("id")
            )

        params = data.get("params", {})
        request_id = data.get("id")

        # Handle the request
        try:
            result = self.handler.handle(method, params)

            # If no id, this is a notification - no response needed
            if request_id is None:
                return None

            return {
                "jsonrpc": "2.0",
                "result": result,
                "id": request_id
            }

        except JsonRpcError as e:
            return self._error_response(e, request_id)
        except Exception as e:
            logger.exception(f"Internal error handling {method}")
            return self._error_response(
                JsonRpcError(INTERNAL_ERROR, str(e)),
                request_id
            )

    def _error_response(self, error: JsonRpcError, request_id: Any) -> Dict[str, Any]:
        """Build an error response."""
        return {
            "jsonrpc": "2.0",
            "error": error.to_dict(),
            "id": request_id
        }


def send_notification(method: str, params: Dict[str, Any] = None):
    """
    Send a notification (one-way message) to the parent process.
    Used for progress updates, etc.
    """
    message = {
        "jsonrpc": "2.0",
        "method": method,
        "params": params or {}
    }
    print(json.dumps(message), flush=True)

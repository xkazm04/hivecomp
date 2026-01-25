"""
ICE server configuration for WebRTC.

Provides STUN server configuration for WebRTC peer connections.
Note: This uses public STUN servers only. Approximately 30% of connections
may fail without TURN servers (symmetric NAT scenarios).
"""

from typing import List, TypedDict


class IceServer(TypedDict, total=False):
    """ICE server configuration."""

    urls: str | List[str]
    username: str
    credential: str


# Public STUN servers (no authentication required)
PUBLIC_STUN_SERVERS: List[IceServer] = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
    {"urls": "stun:stun2.l.google.com:19302"},
    {"urls": "stun:stun.cloudflare.com:3478"},
]


def get_ice_servers() -> List[IceServer]:
    """
    Get ICE server configuration for WebRTC.

    Returns:
        List of ICE server configurations
    """
    return PUBLIC_STUN_SERVERS.copy()

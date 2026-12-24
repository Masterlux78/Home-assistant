"""Serve Jellyfin browse thumbnails through Home Assistant.

The Jellyfin integration gives the media browser direct http:// links to the
Jellyfin server. Those are blocked when Home Assistant is opened over https
(Nabu Casa, the companion app) or from outside the home network. This
integration rewrites those links to /api/jellyfin_thumbs/..., and Home Assistant
fetches the image from Jellyfin itself. Each link carries an HMAC so only
images Home Assistant handed out can be fetched.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from urllib.parse import parse_qsl, urlencode, urlsplit

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType

DOMAIN = "jellyfin_thumbs"
_LOGGER = logging.getLogger(__name__)
_KEY = secrets.token_bytes(32)


def _sig(item_id: str, kind: str, width: str) -> str:
    return hmac.new(_KEY, f"{item_id}/{kind}/{width}".encode(), hashlib.sha256).hexdigest()[:32]


def _wrap(url: str | None) -> str | None:
    """Turn http://jellyfin/Items/<id>/Images/<kind>?MaxWidth=.. into a local proxy link."""
    if not url or not url.startswith("http"):
        return url
    try:
        parts = urlsplit(url)
        segs = parts.path.split("/")
        i = segs.index("Items")
        item_id, kind = segs[i + 1], segs[i + 3]
        width = dict(parse_qsl(parts.query)).get("MaxWidth", "600")
    except (ValueError, IndexError):
        return url
    if not item_id.isalnum() or not kind.isalpha() or not width.isdigit():
        return url
    return f"/api/jellyfin_thumbs/{item_id}/{kind}?" + urlencode({"w": width, "s": _sig(item_id, kind, width)})


def _art(item_id: str, kind: str) -> str:
    width = "1280" if kind == "Backdrop" else "400"
    return f"/api/jellyfin_thumbs/{item_id}/{kind}?" + urlencode({"w": width, "s": _sig(item_id, kind, width)})


class JellyfinThumbView(HomeAssistantView):
    """Fetch one Jellyfin image on behalf of the browser."""

    url = "/api/jellyfin_thumbs/{item_id}/{kind}"
    name = "api:jellyfin_thumbs"
    requires_auth = False  # protected by the HMAC instead; <img> tags cannot send a token

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, item_id: str, kind: str) -> web.Response:
        width = request.query.get("w", "600")
        sig = request.query.get("s", "")
        if not (item_id.isalnum() and kind.isalpha() and width.isdigit()) or not hmac.compare_digest(sig, _sig(item_id, kind, width)):
            return web.Response(status=403)
        for entry in self.hass.config_entries.async_loaded_entries("jellyfin"):
            client = entry.runtime_data.api_client
            src = str(client.jellyfin.artwork(item_id, kind, int(width)))
            try:
                async with async_get_clientsession(self.hass).get(src, timeout=15) as resp:
                    if resp.status != 200:
                        continue
                    body = await resp.read()
                    return web.Response(body=body, content_type=resp.content_type or "image/jpeg",
                                        headers={"Cache-Control": "private, max-age=86400"})
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("Jellyfin image %s failed: %s", item_id, err)
        return web.Response(status=404)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the proxy view and rewrite the Jellyfin thumbnail links."""
    hass.http.register_view(JellyfinThumbView(hass))

    try:  # the dashboard card is an extra; it must never stop the posters from working
        from .data import async_register  # noqa: PLC0415

        async_register(hass, _art)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Could not register the Jellyfin dashboard commands")

    from homeassistant.components.jellyfin import browse_media, media_source  # noqa: PLC0415

    if not getattr(browse_media, "_hp_thumbs", False):
        orig_art = browse_media.get_artwork_url

        def get_artwork_url(client, item, max_width=600):
            return _wrap(orig_art(client, item, max_width))

        browse_media.get_artwork_url = get_artwork_url
        browse_media._hp_thumbs = True

        orig_thumb = media_source.JellyfinSource._get_thumbnail_url

        def _get_thumbnail_url(self, media_item):
            return _wrap(orig_thumb(self, media_item))

        media_source.JellyfinSource._get_thumbnail_url = _get_thumbnail_url
    _LOGGER.info("Jellyfin thumbnails are now served through Home Assistant")
    return True

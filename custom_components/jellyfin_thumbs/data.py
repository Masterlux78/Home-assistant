"""Read-only Jellyfin data and simple remote control for the dashboard.

Uses the connection the Jellyfin integration already has, so no API key is stored
here or sent to the browser. Everything is a websocket command, which Home
Assistant only accepts from signed-in users.
"""

from __future__ import annotations

from collections.abc import Callable
import logging
import re
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)
_ID = vol.All(str, vol.Match(re.compile(r"^[0-9a-zA-Z-]{8,64}$")))
_TICKS = 10_000_000


def _sec(ticks: Any) -> int | None:
    return int(ticks / _TICKS) if isinstance(ticks, (int, float)) else None


def _item(it: dict[str, Any], art: Callable[[str, str], str], full: bool = False) -> dict[str, Any]:
    """Keep only what the card shows. File paths never leave the server."""
    ud = it.get("UserData") or {}
    tags = it.get("ImageTags") or {}
    episode = it.get("Type") == "Episode"
    poster = it.get("SeriesId") if episode and it.get("SeriesId") else it.get("Id")
    out = {
        "id": it.get("Id"), "type": it.get("Type"), "title": it.get("Name"), "year": it.get("ProductionYear"),
        "series": it.get("SeriesName"), "season": it.get("ParentIndexNumber"), "episode": it.get("IndexNumber"),
        "runtime": _sec(it.get("RunTimeTicks")), "pos": _sec(ud.get("PlaybackPositionTicks")), "played": bool(ud.get("Played")),
        "rating": it.get("CommunityRating"), "genres": it.get("Genres") or [], "added": it.get("DateCreated"),
        "img": art(poster, "Primary") if poster and (episode or tags.get("Primary")) else None,
    }
    if full:
        back = it.get("BackdropImageTags")
        out |= {
            "overview": it.get("Overview"), "official": it.get("OfficialRating"),
            "back": art(it["Id"], "Backdrop") if back else None,
            "people": [{"name": p.get("Name"), "role": p.get("Role"), "type": p.get("Type")} for p in (it.get("People") or []) if p.get("Type") in ("Actor", "Director")][:10],
        }
    return out


def _session(s: dict[str, Any], art: Callable[[str, str], str]) -> dict[str, Any]:
    now, ps, tc = s.get("NowPlayingItem"), s.get("PlayState") or {}, s.get("TranscodingInfo") or {}
    streams = (now or {}).get("MediaStreams") or []
    video = next((x for x in streams if x.get("Type") == "Video"), {})
    idx = ps.get("AudioStreamIndex")
    audio = next((x for x in streams if x.get("Type") == "Audio" and x.get("Index") == idx), None) or next((x for x in streams if x.get("Type") == "Audio"), {})
    out = {
        "id": s.get("Id"), "device": s.get("DeviceName"), "client": s.get("Client"), "user": s.get("UserName"),
        "remote": bool(s.get("SupportsRemoteControl")) and "Video" in (s.get("PlayableMediaTypes") or []), "now": None,
    }
    if now:
        out |= {
            "now": _item(now, art), "pos": _sec(ps.get("PositionTicks")) or 0, "paused": bool(ps.get("IsPaused")), "seek": bool(ps.get("CanSeek")),
            "method": ps.get("PlayMethod"), "w": video.get("Width"), "h": video.get("Height"), "vcodec": video.get("Codec"), "acodec": audio.get("Codec"),
            "bitrate": tc.get("Bitrate") or video.get("BitRate"), "why": tc.get("TranscodeReasons") or [], "container": now.get("Container"),
        }
    return out


def _entry(hass: HomeAssistant):
    for entry in hass.config_entries.async_loaded_entries("jellyfin"):
        return entry
    raise LookupError("Jellyfin er ikke forbundet til Home Assistant")


def _list(res: Any) -> list[dict[str, Any]]:
    if isinstance(res, dict):
        return res.get("Items") or []
    return res or []


def async_register(hass: HomeAssistant, art: Callable[[str, str], str]) -> None:
    """Register the websocket commands."""

    def command(schema: dict, work: Callable[[Any, Any, dict], Any]) -> None:
        @websocket_api.websocket_command(schema)
        @websocket_api.async_response
        async def handler(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
            try:
                coordinator = _entry(hass).runtime_data
                result = await hass.async_add_executor_job(work, coordinator.api_client.jellyfin, coordinator, msg)
            except LookupError as err:
                connection.send_error(msg["id"], "not_connected", str(err))
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Jellyfin %s failed: %s", msg["type"], type(err).__name__)
                connection.send_error(msg["id"], "jellyfin_error", "Jellyfin svarer ikke")
            else:
                connection.send_result(msg["id"], result)

        websocket_api.async_register_command(hass, handler)

    def sessions(api, coordinator, msg):
        own = getattr(coordinator, "client_device_id", None)
        server = getattr(coordinator, "server_id", None)
        return [_session(s, art) for s in _list(api.sessions()) if s.get("DeviceId") not in (own, server)]

    def home(api, coordinator, msg):
        fields = "DateCreated,Genres"
        return {
            "resume": [_item(x, art) for x in _list(api.user_items("/Resume", {"Limit": 20, "Recursive": True, "MediaTypes": "Video", "Fields": fields}))],
            "nextup": [_item(x, art) for x in _list(api.shows("/NextUp", {"UserId": "{UserId}", "Limit": 20, "Fields": fields}))],
            "counts": {k: v for k, v in (api._get("Items/Counts") or {}).items() if k in ("MovieCount", "SeriesCount", "EpisodeCount")},
        }

    def library(api, coordinator, msg):
        res = api.user_items("", {"Recursive": True, "IncludeItemTypes": "Movie,Series", "SortBy": "SortName", "Fields": "DateCreated,Genres", "EnableTotalRecordCount": False})
        return [_item(x, art) for x in _list(res)]

    def item(api, coordinator, msg):
        return _item(api.user_items(f"/{msg['item_id']}") or {}, art, full=True)

    def episodes(api, coordinator, msg):
        res = api.shows(f"/{msg['item_id']}/Episodes", {"UserId": "{UserId}", "Fields": "DateCreated"})
        return [_item(x, art) for x in _list(res)]

    def play(api, coordinator, msg):
        api.sessions(f"/{msg['session_id']}/Playing", "POST", {"ItemIds": msg["item_id"], "PlayCommand": "PlayNow", "StartPositionTicks": msg["position"] * _TICKS})
        return True

    def control(api, coordinator, msg):
        params = {"SeekPositionTicks": msg["position"] * _TICKS} if msg["command"] == "Seek" else None
        api.sessions(f"/{msg['session_id']}/Playing/{msg['command']}", "POST", params)
        return True

    pos = vol.All(vol.Coerce(int), vol.Range(min=0, max=360000))
    command({vol.Required("type"): "jellyfin_thumbs/sessions"}, sessions)
    command({vol.Required("type"): "jellyfin_thumbs/home"}, home)
    command({vol.Required("type"): "jellyfin_thumbs/library"}, library)
    command({vol.Required("type"): "jellyfin_thumbs/item", vol.Required("item_id"): _ID}, item)
    command({vol.Required("type"): "jellyfin_thumbs/episodes", vol.Required("item_id"): _ID}, episodes)
    command({vol.Required("type"): "jellyfin_thumbs/play", vol.Required("session_id"): _ID, vol.Required("item_id"): _ID, vol.Optional("position", default=0): pos}, play)
    command({vol.Required("type"): "jellyfin_thumbs/control", vol.Required("session_id"): _ID, vol.Required("command"): vol.In(["PlayPause", "Stop", "Seek"]), vol.Optional("position", default=0): pos}, control)

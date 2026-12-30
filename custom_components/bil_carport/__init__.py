"""Bil i carporten: ser på Reolink-kameraet og melder, når bilen kører ud og ind.

configuration.yaml:
  bil_carport:
    camera: camera.carport_sub
"""
import asyncio
import logging
import time

import voluptuous as vol

from homeassistant.components.camera import async_get_stream_source
from homeassistant.components.camera.helper import get_camera_from_entity_id
from homeassistant.components.ffmpeg import get_ffmpeg_manager
from homeassistant.exceptions import HomeAssistantError
from homeassistant.core import HomeAssistant, callback
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .analyse import Dommer, aftryk

_LOGGER = logging.getLogger(__name__)
DOMAIN, ENTITY = "bil_carport", "binary_sensor.bil_i_carporten"
CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                vol.Optional("camera", default="camera.carport_sub"): cv.entity_id,
                vol.Optional("interval", default=60): vol.All(cv.positive_int, vol.Range(min=10)),
                vol.Optional("udloesere", default=["binary_sensor.carport_vehicle", "binary_sensor.carport_bevaegelse", "binary_sensor.carport_person"]): cv.entity_ids,
            }
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass: HomeAssistant, config) -> bool:
    c = config[DOMAIN]
    store = Store(hass, 1, DOMAIN)
    d = await store.async_load() or {}
    dom = Dommer(d.get("hjemme", True), d.get("med"), d.get("uden"))
    info = {"sidst_ud": d.get("sidst_ud"), "sidst_ind": d.get("sidst_ind"), "seneste": d.get("seneste")}
    vaagn = asyncio.Event()
    info_kilde = [None]
    til = 0.0

    def gem():
        store.async_delay_save(lambda: {"hjemme": dom.hjemme, "med": dom.med, "uden": dom.uden, **info}, 5)

    @callback
    def vis():
        hass.states.async_set(ENTITY, "on" if dom.hjemme else "off", {"friendly_name": "Bil i carporten", "icon": "mdi:car" if dom.hjemme else "mdi:car-off", **info, "lighed": None if dom.score is None else round(dom.score * 20) / 20, "kilde": info_kilde[0]})

    async def fra_ffmpeg():
        """Ét billede fra livestrømmen. Hubbens egne stillbilleder tager over 12 sekunder."""
        src = await async_get_stream_source(hass, c["camera"])
        if not src:
            return None
        cmd = [get_ffmpeg_manager(hass).binary, "-loglevel", "quiet", "-nostdin"]
        if src.startswith("rtsp"):
            cmd += ["-rtsp_transport", "tcp"]
        cmd += ["-i", src, "-an", "-frames:v", "1", "-c:v", "mjpeg", "-f", "image2pipe", "-"]
        p = await asyncio.create_subprocess_exec(*cmd, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            async with asyncio.timeout(20):
                ud, _ = await p.communicate()
        finally:
            if p.returncode is None:
                p.kill()
                await p.wait()
        return ud if ud and len(ud) > 1000 else None

    async def fra_stream():
        stream = await get_camera_from_entity_id(hass, c["camera"]).async_create_stream()
        if not stream:
            return None
        stream.add_provider("hls")
        await stream.start()
        async with asyncio.timeout(25):
            return await stream.async_get_image(wait_for_next_keyframe=True)

    kilder = [("ffmpeg", fra_ffmpeg), ("stream", fra_stream)]

    async def aftryk_nu():
        for k in list(kilder):
            try:
                b = await k[1]()
            except (TimeoutError, OSError, HomeAssistantError) as err:
                _LOGGER.debug("%s gav intet billede: %s", k[0], type(err).__name__)
                b = None
            if b:
                if kilder[0] is not k:  # brug den, der virker, først næste gang
                    kilder.remove(k)
                    kilder.insert(0, k)
                info_kilde[0] = k[0]
                return await hass.async_add_executor_job(aftryk, b)
        raise HomeAssistantError("Fik intet billede fra " + c["camera"])

    async def loop():
        nonlocal til
        fejl = 0
        while True:
            try:
                e = await aftryk_nu()
                n = len(dom.med) + len(dom.uden)
                fra = await hass.async_add_executor_job(dom.se, e, time.time())
                if fra:
                    retning = "ind" if dom.hjemme else "ud"
                    info["seneste"], info["sidst_" + retning] = retning, dt_util.utc_from_timestamp(fra).isoformat()
                    hass.bus.async_fire("bil_carport", {"retning": retning, "tid": info["sidst_" + retning]})
                if fra or n != len(dom.med) + len(dom.uden):
                    gem()
                vis()
                fejl = 0
            except asyncio.CancelledError:
                raise
            except Exception as err:  # noqa: BLE001 - kameraet kan være væk et øjeblik
                fejl += 1
                if fejl == 3:
                    _LOGGER.warning("Kan ikke hente billede af carporten: %s", err)
            vent = 2 if time.time() < til or dom.tvivl else c["interval"]
            vaagn.clear()
            try:
                await asyncio.wait_for(vaagn.wait(), vent)
            except TimeoutError:
                pass

    @callback
    def bevaegelse(ev):
        nonlocal til
        s = ev.data.get("new_state")
        if s and s.state == "on":
            if time.time() > til:
                vaagn.set()
            til = time.time() + 45  # se tættere efter, mens der sker noget

    async def saet(call):
        dom.saet(call.data["hjemme"], await aftryk_nu())
        gem()
        vis()

    hass.services.async_register(DOMAIN, "saet", saet, vol.Schema({vol.Required("hjemme"): cv.boolean}))
    async_track_state_change_event(hass, c["udloesere"], bevaegelse)
    vis()

    @callback
    def start(_=None):
        hass.async_create_background_task(loop(), DOMAIN)

    if hass.is_running:
        start()
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, start)
    return True

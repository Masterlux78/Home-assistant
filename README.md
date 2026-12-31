# Home Assistant – egne kort

Kort til Thomas' Home Assistant-dashboard.

Alle React-kort ligger i én fil, `dist/hjem-react.js`.

## hjem-strom-card (React + EvilCharts)

Strømkort bygget med React 19, Recharts og [EvilCharts](https://evilcharts.com) og pakket som et almindeligt Lovelace-kort (web component med shadow DOM). React ligger med i filen, så der skal ikke installeres noget i Home Assistant.

- Strøm lige nu (tæller blødt op/ned)
- I dag: kWh, pris og elpris nu
- Faner: timeforbrug i dag, 7 dage og live (sidste 6 timer)

### Brug

Ressource (Indstillinger → Dashboards → Ressourcer, type *JavaScript-modul*):

```
https://cdn.jsdelivr.net/gh/Masterlux78/home-assistant@<commit>/dist/hjem-react.js
```

Kort:

```yaml
type: custom:hjem-strom-card
# valgfrit – standard er Watts Live-måleren
power: sensor.watts_live_5005428_positive_active_power
energy: sensor.watts_live_5005428_positive_active_energy
cost: sensor.watts_live_5005428_positive_active_energy_cost
price: sensor.elpriser_inkl_afgifter
```

## hjem-lys-card (React + Liquid Glass UI)

Lyskort med [Liquid Glass UI](https://liquidglass.onemorethink.dev)s glas-kontakter og glas-skydere (WebGL2). Rum som faner, én kontakt og én lysstyrke-skyder pr. lampe, farvet efter lampens farve, og "Sluk rummet".

```yaml
type: custom:hjem-lys-card
rooms:            # valgfrit – standard er husets rum
  - name: Stue
    lights:
      - entity: light.stue
        name: Loftlys
```

## hjem-status-card (React + BoardUI)

Status i huset: fire stat-kort med 24 timers graf (rør ved grafen for at se hver time), et notifikationscenter med
beskeder, reparationer, opdateringer og lave batterier, og en liste over alle batterier med målere – laveste først.

```yaml
type: custom:hjem-status-card
# valgfrit
title: Status i huset
low_battery: 20        # under denne grænse kommer batteriet i beskederne
batteries_shown: 8     # resten vises med "Vis alle"
exclude: [sensor.nogle_batteri]
stats:
  - { entity: sensor.stue_temperature, label: Inde · stuen, unit: "°", decimals: 1 }
  - { entity: sensor.watts_live_5005428_positive_active_power, label: Strøm nu, unit: " W", lowerIsBetter: true }
```

## hjem-styring-card (React + Bencho)

Varmepumpe med rullende tæller (træk i tallet eller hold på + / −) og flydende tænd/sluk-kontakt,
"træk for at bekræfte" til de store handlinger, bølge-skydere til rullegardinerne og små lyde ved tryk (kan slås fra).

```yaml
type: custom:hjem-styring-card
# valgfrit
climate: climate.varmepumpe
covers: [cover.vindue_1, cover.vindue_2]
actions:
  - { label: Sluk alt lys, done: Lyset er slukket, service: light.turn_off, target: { entity_id: all } }
  - { label: Åbn carporten, service: cover.open_cover, target: { entity_id: cover.carport }, when: { entity: cover.carport, state: closed } }
```

## hjem-aktivitet-card (React + Arc UI)

Fire målere (strøm nu, elpris, temperatur og luftfugtighed) med farve og ord for tilstanden, et varmekort med
strømforbruget hver dag det seneste år (tryk på en dag) og en dagbog over i dag: lys, døre og vinduer, gardiner,
personer, støvsuger, varme og låse.

```yaml
type: custom:hjem-aktivitet-card
# valgfrit
energy: sensor.watts_live_5005428_positive_active_energy
log_domains: [light, cover, person, vacuum]
```

## Dynamisk ø (React + beUI)

Øverst på Hjem-dashboardene (`/hjem-nyt` og `/hjem-glas`) sidder en lille sort ø som på en iPhone. I ro viser den
klokken, inde-temperaturen og antal tændte lys. Spiller der musik, viser den lydbølger og titel, og et tryk folder
den ud med cover og knapper. Kører støvsugeren, ses det også. Åbnes en dør eller et vindue, eller kommer nogen hjem,
folder den sig kort ud med en besked. Den kommer automatisk med `hjem-react.js` og kan slås fra med
`window.hjemIslandOff = true`.

## hjem-fly-card (Fly over huset)

Flytracker i Skytile-stil: det nærmeste fly over huset med kort, billede (Planespotters.net, med fotografens navn),
højde, fart, flyselskab, type, registrering og rute med fremdrift. Når et nyt fly dukker op, blinker kortet grønt.
Positionen kommer fra en REST-sensor i Home Assistant, fordi adsb.lol ikke kan hentes direkte fra en browser:

```yaml
rest:
  - resource_template: "https://api.adsb.lol/v2/closest/{{ state_attr('zone.home','latitude') | round(3) }}/{{ state_attr('zone.home','longitude') | round(3) }}/25"
    scan_interval: 10
    sensor:
      - name: "Fly over huset"
        unique_id: hjem_fly_over_huset
        value_template: "{{ value_json.ac[0].hex if (value_json.ac | default([]) | count) > 0 else 'ingen' }}"
        json_attributes_path: "$.ac[0]"
        json_attributes: [hex, flight, r, t, desc, alt_baro, alt_geom, gs, track, baro_rate, lat, lon, dst, dir, squawk, category]
```

```yaml
type: custom:hjem-fly-card
entity: sensor.fly_over_huset
```

## Glas mode

`hjem-react.js` har en lille glasmotor: når den er slået til, får Hjem-siderne Hjem Glas-gradienten som baggrund
(dæmpet om aftenen), og alle mørke flader i Hjem-kortene, pop-ups, den dynamiske ø og søgningen bliver frostet glas.
Grå tekst gøres lysere, så den kan læses. Slå til og fra med en knap, der sender hændelsen `hjem-glas-toggle`
(fx `event: hjem-glas-toggle` på en chip i topbjælken) eller med `hjemGlas.toggle()`. Valget huskes pr. skærm.

### Byg

```
cd react && npm ci && npm run build   # skriver dist/hjem-react.js
```

EvilCharts-komponenterne i `react/src/registry` er MIT-licenseret, © 2026 Gurbinder (se `react/EVILCHARTS-LICENSE`).
Liquid Glass UI i `react/src/liquid-glass` er MIT-licenseret, © 2026 Bilal Abdullah Gürşen (se `react/LIQUIDGLASS-LICENSE`).
BoardUI i `react/src/boardui` er MIT-licenseret, © 2026 Mertcan Dundar Esmergul (se `react/BOARDUI-LICENSE`).
Bencho-blokkene i `react/src/bencho` er MIT-licenseret, © 2026 Lorenzo Cabra (se `react/BENCHO-LICENSE`, inkl. noter om cuelume-lydene).
Arc UI-komponenterne i `react/src/arc` er MIT-licenseret, © 2026 Elia Kuratli (se `react/ARC-LICENSE`).
DynamicIsland i `react/src/beui` er fra beUI, MIT-licenseret, © 2026 Saurabh Chauhan (se `react/BEUI-LICENSE`).

## Himlen over huset (hjem-sky-card)

Radar i "Sky Above"-stil med alle fly i nærheden. Bruger en REST-sensor mod adsb.fi's åbne API (adsb.lol har kun 500 opslag om dagen pr. IP):

```yaml
rest:
  - resource_template: >-
      {% set p = 'person.thomas' if state_attr('person.thomas','latitude') is number else 'zone.home' %}
      https://opendata.adsb.fi/api/v2/lat/{{ state_attr(p,'latitude') | round(3) }}/lon/{{ state_attr(p,'longitude') | round(3) }}/dist/45
    scan_interval: 15
    timeout: 10
    sensor:
      - name: "Fly i luften"
        unique_id: hjem_fly_i_luften
        icon: mdi:radar
        unit_of_measurement: fly
        value_template: "{{ value_json.aircraft | default([]) | count }}"
        json_attributes: [aircraft]

recorder:
  exclude:
    entities:
      - sensor.fly_i_luften
```

```yaml
type: custom:hjem-sky-card
entity: sensor.fly_i_luften
center: person.thomas   # radaren følger telefonen; uden center bruges husets position
```

## Farveskemaer til glas

Knappen "Glas" i topbjælken åbner en vælger med "Fra" og 11 farveskemaer: Solnedgang, Nordlys, Hav, Lava, Skov, Rosé, Citrus, Midnat, Is, Neon og Grafit.
Valget huskes pr. skærm (localStorage `hjem-glas` og `hjem-glas-tema`). Fra konsollen: `hjemGlas.setTheme("hav")`, `hjemGlas.open()`.

## Spotify (hjem-spotify-app)

Spotify-app med Hjem, Søg, Bibliotek, afspiller og valg af højttaler. Kræver Music Assistant med Spotify som musiktjeneste. Brug Music Assistants egne afspillere:

```yaml
type: custom:hjem-spotify-app
players:
  - id: media_player.stue
    name: Stuen
# height: calc(100dvh - 190px)
```

## Jellyfin (hjem-jellyfin-app)

Aktive streams, fortsæt, nyt, søgning, genrer og afspilning på tv'et. Kræver Home Assistants Jellyfin-integration.
Med udvidelsen `custom_components/jellyfin_thumbs` (kopiér til `/config/custom_components`, tilføj `jellyfin_thumbs:` i `configuration.yaml`, og genstart) kommer streams, "Fortsæt", "Nyt" og beskrivelser med. Den genbruger integrationens forbindelse, så der skal ikke bruges en API-nøgle.

```yaml
type: custom:hjem-jellyfin-app
clients: sensor.jellyfin_active_clients
server: http://jellyfin.local:8096   # valgfri: "Denne enhed" åbner Jellyfin her
tvs:
  - id: media_player.stue_tv
    name: Tv i stuen
    power: media_player.stue_google_tv   # valgfri: enhed der tænder tv'et
```

## Skråfoto (hjem-skraafoto-card)

Flyfotos af huset fra fire retninger og lige ned, for hvert år de er taget, med "Før og nu". Kræver en gratis nøgle fra Dataforsyningen, gemt i `secrets.yaml` som `dataforsyningen_token`, og en REST-sensor med listen over billeder (`features` som attribut). Nøglen sendes ikke til browseren.
Listen fylder over 500 KB, så gem hellere de valgte billeder direkte i kortet som `shots` (`year`, `dir`, `url`, `at`, `x`, `y`, `w`, `h`; `x`/`y` er husets plads i billedet). Så er sensoren ikke nødvendig. Safari kan blive afvist af billedserveren; giv derfor hvert billede `img: [[adresse, radius], …]` med udsnit gemt i Home Assistant.

```yaml
type: custom:hjem-skraafoto-card
entity: sensor.skraafoto
```

## Hjem verden (`dist/hjem-verden.js`)

`custom:hjem-verden-card` – ét billede, hvor man kniber fra rummene ud til huset, vejen, byen og hele landet. Bygger videre på `husplan-card` og læser huset fra dashboardet. Satellitkort, nabohuse, skyer, regnradar, fly, strøm, kameraer og en solkurve med skygger. Placeringen læses fra `zone.home`; `angle`, `dx` og `dy` retter huset ind på kortet, og `sat: [øst, syd]` retter satellitbilledet (meter).

### Bil i carporten (`custom_components/bil_carport`)

Ser hvert halve minut på et Reolink-kamera (hvert andet sekund, mens der er bevægelse) og melder `binary_sensor.bil_i_carporten` med `sidst_ud` og `sidst_ind`. Billederne bliver i Home Assistant. Hjem verden kører turen i 3D og viser filmen fra kameraets egne optagelser. `bil_carport.saet` retter den, hvis den tager fejl.

## Min rute (`dist/hjem-rute.js`)

`custom:hjem-rute-card` – start og stop sporing af telefonen og se ruten på et kort. Fletter Home Assistants egen historik for `person.thomas` med præcis GPS, mens siden er åben på telefonen. Ture gemmes pr. bruger i Home Assistant. Garmin-aktiviteter hentes automatisk ind som ture via `garmin_connect`. Ruten rettes altid ind efter veje og stier via routing.openstreetmap.de (gang, cykel og bil); punkterne sendes derfor dertil.

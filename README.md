# Home Assistant – egne kort

Kort til Thomas' Home Assistant-dashboard.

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

### Byg

```
cd react && npm ci && npm run build   # skriver dist/hjem-react.js
```

EvilCharts-komponenterne i `react/src/registry` er MIT-licenseret, © 2026 Gurbinder (se `react/EVILCHARTS-LICENSE`).

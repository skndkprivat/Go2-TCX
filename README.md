# Go2 TCX Converter

Electron-baseret desktop-app til Windows der klargør TCX-filer fra ICG® indoor cykler (via Sauce for Strava) til import i Garmin Connect.

## Problemet

ICG® indoor cykler eksporterer TCX-filer med:
- Målinger kun hvert **10. sekund** (Garmin forventer 1 sekund)
- **Ingen distance** (`DistanceMeters` mangler helt)
- **Speed = 0** på alle trackpoints
- Ingen kalorier, max/gns. hastighed i lap-data

Garmin Connect viser derfor 0 km og ufuldstændig aktivitetsdata.

## Hvad programmet gør

### 1. Interpolation (10s → 1s)
Tilføjer manglende sekund-for-sekund datapunkter via lineær interpolation:

| Felt | Metode |
|------|--------|
| Watts | Lineær interpolation |
| HeartRateBpm | Lineær interpolation |
| AltitudeMeters | Lineær interpolation |
| Speed | Beregnet fra interpolerede watt |

### 2. Distance- og hastigheds-beregning
Da speed-feltet er 0 i kildefilen, beregnes hastighed og distance fra **watt-data** via en cykling-fysik-model:

```
P = Crr·m·g·v + ½·CdA·ρ·v³
```

Standardparametre (kan justeres i `Go2_converter_tcx.js`):
- Ryttervægt: **75 kg**
- CdA (luftmodstand): **0.3**
- Crr (rullemodstand): **0.005**
- Lufttæthed: **1.225 kg/m³**

### 3. Lap-data beregnes automatisk

| Felt | Kilde |
|------|-------|
| `DistanceMeters` | Akkumuleret fra watt-beregning |
| `Calories` | Watt × tid / (4184 × 0.25) |
| `MaximumSpeed` | Max beregnede hastighed |
| `ns3:AvgSpeed` | Gennemsnitlig beregnet hastighed |
| `ns3:AvgWatts` | Gennemsnitlig watt |
| `ns3:MaxWatts` | Max watt |

## Installation

**Første gang:**
```bash
npm install
```
Eller dobbeltklik på `install.bat`

## Brug

**Start GUI:**
```bash
npm start
```
Eller dobbeltklik på `start.bat`

1. Træk din `.tcx` fil til vinduet (eller klik for at vælge)
2. Vent på progress bar
3. Output-fil gemmes automatisk med `_interpolated` suffix

**Eksempel:**
- Input: `ICG®_-_Open_Goal.tcx`
- Output: `ICG®_-_Open_Goal_interpolated.tcx`

## Build til EXE

```bash
npm run build
```
Output findes i `dist/` mappen.

## Tekniske detaljer

- **Platform:** Windows (Electron)
- **XML-håndtering:** xml2js
- **Input-format:** Garmin TCX v2 med ns3:TPX extensions
- **Punkter:** ~412 originale → ~4100 interpolerede (10x)

## Begrænsninger

- Interpolation er lineær — afspejler ikke præcis watt-kurve mellem målinger
- Distance er et estimat baseret på watt (ingen GPS på indoor cykel)
- Kalorie-estimat afviger ~5% fra Riduck-app beregning
- Ryttervægt er fast på 75 kg (justerbar i koden)

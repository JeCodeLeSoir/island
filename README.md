# Séismes Réunion 3D

Visualisation statique Three.js des séismes localisés par l’OVPF autour de La Réunion.

## Architecture

- `app.js` : orchestration de la scène, interactions et cycle de rendu.
- `src/config.js` : constantes partagées et réglages du terrain.
- `src/geo.js` : projection géographique et calculs de distance.
- `src/terrain/TerrainSystem.js` : terrain en tuiles continues, littoral et repères.
- `src/terrain/dem.js` : téléchargement et décodage du MNT Terrarium.
- `src/world/OceanSystem.js` : océan WebGPU inspiré de l’exemple officiel Backdrop Water, avec réfraction dépendante de la profondeur et animation procédurale TSL.
- `src/world/CloudVolumeSystem.js` : texture 3D météo et ray marching TSL transparent.
- `src/data/earthquakes.js` : lecture du catalogue sismique OVPF.
- `src/ui/format.js` : dates françaises dans le fuseau de La Réunion.

Le terrain utilise une grille de 6 × 6 tuiles. Toutes les tuiles échantillonnent les mêmes coordonnées mondiales sur leurs frontières. La grille continue sous l’océan au lieu de supprimer les cellules situées au bord du contour : aucune ouverture ne peut donc apparaître dans le maillage.

## Lancer localement

Les modules ES doivent être servis par HTTP :

```powershell
npx serve .
```

Le site ne nécessite ni build, ni serveur applicatif. Il requiert une connexion internet pour Three.js, le catalogue IPGP/OVPF et le contour officiel de l’API Géo.

## Source et limites

- Source sismique : webservice FDSN de l’IPGP, événements contribués par l’OVPF.
- Géographie : contours WGS-84 de l’API Géo de l’État français.
- Relief : tuiles d’élévation Terrarium Mapzen hébergées dans AWS Open Data, décodées côté navigateur puis converties en maillage Three.js.
- Atmosphère : grille Open-Meteo 5 × 5 reconstruite en trois volumes (nuages bas, moyens et hauts), animés selon le vent local.
- Cyclones : événements tropicaux actifs du flux GeoJSON GDACS, filtrés sur le bassin sud-ouest de l’océan Indien.
- Rendu : Three.js r187 avec `WebGPURenderer` et repli WebGL automatique.
- Océan : adaptation de l’exemple officiel Three.js `webgpu_backdrop_water` (réfraction écran, profondeur et motif procédural TSL, licence MIT).
- Nuages : `Data3DTexture` de densité, bruit Perlin et ray marching TSL en 24 étapes, pilotés par Open-Meteo.
- Actualisation automatique : toutes les 5 minutes.
- Le « temps réel » est du quasi temps réel : les hypocentres sont publiés après validation par un sismologue.

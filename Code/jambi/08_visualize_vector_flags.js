// ============================================================
// 08_visualize_vector_flags.js (JAMBI)
// Visualisasi Interaktif Vektor ASGM (Standar Asset: _Vectors_WaterMask)
// ============================================================

// ============================================================
// 1. KONFIGURASI TAHUN & ASSET
// ============================================================

var selectedYear = '2024'; // Ganti tahun di sini (2019, 2022, 2023, 2024, 2025)

var ASSET_PREFIX = 'projects/asgm-506619/assets/ASGM_Jambi_';
var assetPath    = ASSET_PREFIX + selectedYear + '_Vectors_WaterMask';
var OSM_ROAD_ASSET = 'projects/asgm-506619/assets/Jambi_OSM_Roads_2024';

var ENABLE_SLOPE_FILTER = false; // [TOGGLE]: Set true jika ingin mengaktifkan filter lereng > 12°
var MIN_AREA_HA         = 0.5;   // [STANDAR PAPER]: Minimum luas poligon 2.5 Hektar

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', 'Jambi'));
var aoi = region.geometry();

Map.centerObject(aoi, 9);
Map.setOptions('HYBRID');

var startDate = selectedYear + '-04-01';
var endDate   = selectedYear + '-10-31';

// ============================================================
// 2. LAYER 1: BASEMAP CITRA SENTINEL-2 RGB (ASLI)
// ============================================================

var s2Col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi)
    .filterDate(startDate, endDate)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 30))
    .median();

var rgbVis = {
    bands: ['B4', 'B3', 'B2'],
    min: 0,
    max: 3000,
    gamma: 1.3
};

Map.addLayer(s2Col, rgbVis, '1. 🛰️ Sentinel-2 RGB ' + selectedYear + ' (Basemap Asli)', true);

// ============================================================
// 3. LAYER 2: GOOGLE DYNAMIC WORLD LULC (9 WARNA)
// ============================================================
var dwCol = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
    .filterBounds(aoi)
    .filterDate(startDate, endDate);

var dwMode = dwCol.select('label').reduce(ee.Reducer.mode()).rename('dw_label');

var dwPalette = [
    '#419bdf', // 0: Water
    '#397d49', // 1: Trees
    '#88b053', // 2: Grass
    '#7a87c6', // 3: Flooded Veg
    '#e49635', // 4: Crops (Sawah)
    '#dfc35a', // 5: Shrub
    '#c4281b', // 6: Built Area (Kota)
    '#a59b8f', // 7: Bare ground (Tanah)
    '#b39fe1'  // 8: Snow
];

Map.addLayer(dwMode, { min: 0, max: 8, palette: dwPalette }, 
    '2. 🗺️ Google Dynamic World LULC ' + selectedYear, false);

// ============================================================
// 4. LAYER 3: ESA WORLDCOVER 2021 LULC
// ============================================================
var worldCover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
Map.addLayer(worldCover, {}, '3. 🗺️ ESA WorldCover 2021 LULC (Statis)', false);

// ============================================================
// 5. LAYER 4: DUAL WATER MASK (JRC + ESA KELAS 80)
// ============================================================
var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var jrcWater = jrc.select('occurrence').unmask(0).gt(30);
var esaWater80 = worldCover.eq(80);
var dwWater = dwMode.eq(0);

var combinedWater = jrcWater.or(esaWater80).or(dwWater);
var dualPermanentWater = jrc.select('occurrence').unmask(0).gt(70).or(esaWater80).selfMask();

// Hitung jarak Euclidean ke sungai (meter)
var distToRiver = combinedWater.not()
    .fastDistanceTransform({ neighborhood: 250, units: 'pixels', metric: 'squared_euclidean' })
    .sqrt().multiply(10);

Map.addLayer(dualPermanentWater, { palette: ['0000FF'] }, 
    '4. 💧 Dual Permanent Water Mask (JRC + ESA 80)', false);

// ============================================================
// 6. LAYER 5: JALAN OSM JAMBI 2024 (PRESISI TINGGI)
// ============================================================
var osmRoads = ee.FeatureCollection(OSM_ROAD_ASSET).filterBounds(aoi);

var roadRaster = ee.Image().byte().paint(osmRoads, 1);
var distToRoad = roadRaster.unmask(0)
    .fastDistanceTransform({ neighborhood: 50, units: 'pixels', metric: 'squared_euclidean' })
    .sqrt().multiply(10);

var roadCorridor = distToRoad.lte(25).rename('is_road_corridor');

Map.addLayer(osmRoads.style({ color: 'FFD700', width: 1.5 }), {}, 
    '5. 🛣️ Garis Jalan OSM Jambi 2024 (Presisi Tinggi)', true);

var srtm = ee.Image('USGS/SRTMGL1_003');
var slope = ee.Terrain.slope(srtm.select('elevation')).clip(aoi).rename('slope');

// ============================================================
// 7. PROSES FLAGGING DENGAN OSM ROADS
// ============================================================
var rawVectors = ee.FeatureCollection(assetPath);
var cleanVectors = rawVectors.filter(ee.Filter.gte('area_ha', MIN_AREA_HA));

var flaggedVectors = cleanVectors.map(function (feature) {
    var geom = feature.geometry();

    var roadOverlap = roadCorridor.unmask(0).reduceRegion({
        reducer   : ee.Reducer.mean(),
        geometry  : geom,
        scale     : 10,
        maxPixels : 1e6
    }).get('is_road_corridor');

    var minRiverDist = distToRiver.reduceRegion({
        reducer   : ee.Reducer.min(),
        geometry  : geom,
        scale     : 10,
        maxPixels : 1e6
    }).get('distance');

    var meanSlope = slope.reduceRegion({
        reducer   : ee.Reducer.mean(),
        geometry  : geom,
        scale     : 30,
        maxPixels : 1e6
    }).get('slope');

    var dominantESA = worldCover.unmask(-1).reduceRegion({
        reducer   : ee.Reducer.mode(),
        geometry  : geom,
        scale     : 10,
        maxPixels : 1e6
    }).get('Map');

    var dominantDW = dwMode.unmask(-1).reduceRegion({
        reducer   : ee.Reducer.mode(),
        geometry  : geom,
        scale     : 10,
        maxPixels : 1e6
    }).get('dw_label');

    var roadOverlapNum = ee.Number(ee.Algorithms.If(roadOverlap, roadOverlap, 0));
    var riverDistNum   = ee.Number(ee.Algorithms.If(minRiverDist, minRiverDist, 9999));
    var slopeNum       = ee.Number(ee.Algorithms.If(meanSlope, meanSlope, 0));
    var esaNum         = ee.Number(ee.Algorithms.If(dominantESA, dominantESA, -1));
    var dwNum          = ee.Number(ee.Algorithms.If(dominantDW, dominantDW, -1));

    var isRoadFP  = roadOverlapNum.gt(0.25).and(riverDistNum.gt(80));
    var isSlopeFP = ENABLE_SLOPE_FILTER ? slopeNum.gt(12.0) : ee.Number(0);

    var finalFlag = ee.Algorithms.If(
        isRoadFP, 'PALSU_JALAN',
        ee.Algorithms.If(
            esaNum.eq(50), 'PALSU_KOTA',
            ee.Algorithms.If(
                dwNum.eq(4), 'PALSU_SAWAH',
                ee.Algorithms.If(
                    isSlopeFP, 'PALSU_BUKIT',
                    'TAMBANG_ASLI'
                )
            )
        )
    );

    return feature.set({
        'road_overlap' : roadOverlapNum,
        'dist_to_river': riverDistNum,
        'mean_slope'   : slopeNum,
        'esa_class'    : dominantESA,
        'dw_class'     : dominantDW,
        'status_flag'  : finalFlag
    });
});

// ============================================================
// 8. PISAHKAN POLIGON BERDASARKAN STATUS
// ============================================================

var polyTambang = flaggedVectors.filter(ee.Filter.eq('status_flag', 'TAMBANG_ASLI'));
var polyJalan   = flaggedVectors.filter(ee.Filter.eq('status_flag', 'PALSU_JALAN'));
var polyBukit   = flaggedVectors.filter(ee.Filter.eq('status_flag', 'PALSU_BUKIT'));
var polySawah   = flaggedVectors.filter(ee.Filter.eq('status_flag', 'PALSU_SAWAH'));
var polyKota    = flaggedVectors.filter(ee.Filter.eq('status_flag', 'PALSU_KOTA'));

// TAMPILKAN KE PETA
Map.addLayer(polyTambang.style({ color: '00FF00', fillColor: '00FF0077', width: 1.5 }), 
    {}, '6. 🟢 [TAMBANG ASLI] Sungai & Lembah (Aman)', true);

Map.addLayer(polyJalan.style({ color: 'FF00FF', fillColor: 'FF00FF99', width: 2.0 }), 
    {}, '7. 🟣 [PALSU JALAN] Mengikuti Garis Jalan OSM 2024', true);

if (ENABLE_SLOPE_FILTER) {
    Map.addLayer(polyBukit.style({ color: 'FF0000', fillColor: 'FF000088', width: 1.2 }), 
        {}, '8. 🔴 [PALSU BUKIT] Lereng Sawit Terjal > 12°', false);
}

Map.addLayer(polySawah.style({ color: 'FFA500', fillColor: 'FFA50088', width: 1.2 }), 
    {}, '9. 🟠 [PALSU SAWAH] Sawah Pertanian DW', false);

Map.addLayer(polyKota.style({ color: '00FFFF', fillColor: '00FFFF88', width: 1.2 }), 
    {}, '10. 🏛️ [PALSU KOTA] Pemukiman ESA', false);

// ============================================================
// 9. STATISTIK DI CONSOLE
// ============================================================

print('============================================================');
print('📊 HASIL PEMBERSIHAN TAHUN: ' + selectedYear + ' (Min: ' + MIN_AREA_HA + ' Ha)');
print('Asset: ' + assetPath);
print('------------------------------------------------------------');
print('1. Total Seluruh Poligon (>= ' + MIN_AREA_HA + ' Ha)       :', cleanVectors.size());
print('2. 🟢 TAMBANG EMAS ASLI (Dipertahankan)    :', polyTambang.size(), '(🟢 Hijau)');
print('3. 🟣 PALSU JALAN (Garis Jalan OSM 2024)   :', polyJalan.size(), '(🟣 Magenta)');
if (ENABLE_SLOPE_FILTER) {
    print('4. 🔴 PALSU BUKIT (Sawit Terjal > 12°)     :', polyBukit.size(), '(🔴 Merah)');
}
print('5. 🟠 PALSU SAWAH (Sawah Petani DW)        :', polySawah.size(), '(🟠 Oranye)');
print('6. 🏛️ PALSU KOTA (Pemukiman ESA)           :', polyKota.size(), '(🏛️ Cyan)');
print('============================================================');

// ============================================================
// 10. PANEL LEGENDA (UI)
// ============================================================

var legend = ui.Panel({
    style: {
        position: 'bottom-left',
        padding: '8px 15px',
        backgroundColor: 'rgba(255, 255, 255, 0.94)'
    }
});

legend.add(ui.Label({
    value: 'Status Poligon (' + selectedYear + ', Min ' + MIN_AREA_HA + ' Ha)',
    style: { fontWeight: 'bold', fontSize: '13px', margin: '0 0 6px 0' }
}));

var makeRow = function (color, name) {
    var colorBox = ui.Label({
        style: {
            backgroundColor: color,
            padding: '7px',
            margin: '0 8px 3px 0',
            border: '1px solid black'
        }
    });
    var desc = ui.Label({
        value: name,
        style: { margin: '2px 0 3px 0', fontSize: '11px' }
    });
    return ui.Panel({
        widgets: [colorBox, desc],
        layout: ui.Panel.Layout.Flow('horizontal')
    });
};

legend.add(makeRow('#00FF00', 'TAMBANG ASLI (Sungai & Lembah)'));
legend.add(makeRow('#FF00FF', 'PALSU JALAN (Garis Jalan OSM)'));
if (ENABLE_SLOPE_FILTER) {
    legend.add(makeRow('#FF0000', 'PALSU BUKIT (Sawit Terjal > 12°)'));
}
legend.add(makeRow('#FFA500', 'PALSU SAWAH (Pertanian DW)'));
legend.add(makeRow('#00FFFF', 'PALSU KOTA (Pemukiman ESA)'));
legend.add(makeRow('#FFD700', 'Garis Jalan OSM Jambi 2024'));

Map.add(legend);

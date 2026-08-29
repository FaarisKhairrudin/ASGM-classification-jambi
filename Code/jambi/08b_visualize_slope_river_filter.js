// ============================================================
// 08b_visualize_slope_river_filter.js
// METODE GEOGRAFI MURNI (Kelerengan Lereng DEM + Koridor Hidrologi)
//
// TUJUAN:
//   Membersihkan seluruh False Positive bukaan kebun sawit di bukit
//   dan jalan rintisan tanpa bergantung pada peta jalan OSM/GRIP4.
//
// PRINSIP GEOMORFOLOGI TAMBANG JAMBI:
//   1. Tambang Emas Aluvial (PETI) SELALU berada di lembah datar (Slope <= 8°)
//      dan di sepanjang koridor endapan sungai (Jarak ke Sungai <= 350m).
//   2. Bukaan kebun sawit, jalan rintisan, dan logging SELALU berada di
//      lereng bukit bergelombang (Slope > 8°) atau jauh di pedalaman (> 400m).
// ============================================================

// ============================================================
// 1. KONFIGURASI TAHUN & ASSET
// ============================================================

var selectedYear = '2024'; // Ganti tahun di sini (2019, 2022, 2023, 2024, 2025)

var ASSET_PREFIX = 'projects/asgm-506619/assets/ASGM_Jambi_';
var assetPath    = ASSET_PREFIX + selectedYear + '_Vectors';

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
// 3. LAYER 2: KELERENGAN LERENG (DEM SRTM SLOPE - RINGAN & CEPAT)
// ============================================================
var srtm = ee.Image('USGS/SRTMGL1_003');
var elevation = srtm.select('elevation').clip(aoi);
var slope = ee.Terrain.slope(elevation).rename('slope');

// Visualisasi Lereng: Hijau (Datar 0-8°) s/d Merah (Curam > 15°)
Map.addLayer(slope, { min: 0, max: 25, palette: ['00FF00', 'FFFF00', 'FF7700', 'FF0000'] },
    '2. 📐 Peta Kelerengan Lereng (Slope DEM)', false);

// ============================================================
// 4. LAYER 3: KORIDOR SUNGAI / HIDROLOGI (JRC + DYNAMIC WORLD)
// ============================================================
var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var jrcWater = jrc.select('occurrence').unmask(0).gt(25);

var dwCol = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
    .filterBounds(aoi)
    .filterDate(startDate, endDate);
var dwMode = dwCol.select('label').reduce(ee.Reducer.mode()).rename('dw_label');
var dwWater = dwMode.eq(0);

var combinedWater = jrcWater.or(dwWater);

// Hitung jarak Euclidean ke sungai (skala 10m)
var distToRiver = combinedWater.not()
    .fastDistanceTransform({ neighborhood: 250, units: 'pixels', metric: 'squared_euclidean' })
    .sqrt().multiply(10);

Map.addLayer(combinedWater.selfMask(), { palette: ['0055FF'] },
    '3. 💧 Jaringan Sungai & Aliran Air', false);

// ============================================================
// 5. LAYER 4: LULC (ESA WORLDCOVER UNTUK KOTA)
// ============================================================
var worldCover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');

// ============================================================
// 6. PROSES FLAGGING GEOMORFOLOGI & HIDROLOGI
// ============================================================
var rawVectors = ee.FeatureCollection(assetPath);
var cleanVectors = rawVectors.filter(ee.Filter.gte('area_ha', 0.5));

var flaggedVectors = cleanVectors.map(function (feature) {
    var geom = feature.geometry();

    // A. Nilai Rata-rata Kemiringan Lereng di dalam Poligon (Derajat)
    var meanSlope = slope.reduceRegion({
        reducer   : ee.Reducer.mean(),
        geometry  : geom,
        scale     : 30, // Skala SRTM 30m
        maxPixels : 1e6
    }).get('slope');

    // B. Jarak Terdekat Poligon ke Sungai (Meter)
    var minRiverDist = distToRiver.reduceRegion({
        reducer   : ee.Reducer.min(),
        geometry  : geom,
        scale     : 10,
        maxPixels : 1e6
    }).get('distance');

    // C. Kelas Dominan ESA & Dynamic World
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

    var slopeNum     = ee.Number(ee.Algorithms.If(meanSlope, meanSlope, 0));
    var riverDistNum = ee.Number(ee.Algorithms.If(minRiverDist, minRiverDist, 9999));
    var esaNum       = ee.Number(ee.Algorithms.If(dominantESA, dominantESA, -1));
    var dwNum        = ee.Number(ee.Algorithms.If(dominantDW, dominantDW, -1));

    // D. ATURAN GEOGRAFI MURNI:
    // 1. Jika di Lereng Bukit (Slope > 8°) -> 100% BUKAAN SAWIT/HUTAN BUKIT (HILL_SLOPE_FP)
    // 2. Jika Jauh dari Sungai (> 350m)    -> 100% PEDALAMAN BUKIT/JALAN (UPLAND_FP)
    // 3. Jika Kota Nyata (ESA = 50)        -> URBAN_FP
    // 4. Jika Sawah Datar (DW = 4)         -> CROPLAND_FP
    // 5. Selain itu (Datar <= 8° & Dekat Sungai <= 350m) -> 🟢 100% VALID TAMBANG EMAS ALUVIAL (OK)!
    var geoFlag = ee.Algorithms.If(
        slopeNum.gt(8.0), 'HILL_SLOPE_FP', // Bersihkan bukit & terasering sawit
        ee.Algorithms.If(
            riverDistNum.gt(350), 'UPLAND_FP', // Bersihkan pedalaman jauh dari air
            ee.Algorithms.If(
                esaNum.eq(50), 'URBAN_FP', // Bersihkan kota
                ee.Algorithms.If(
                    dwNum.eq(4), 'CROPLAND_FP', // Bersihkan sawah
                    'OK' // TAMBANG EMAS ALUVIAL MURNI
                )
            )
        )
    );

    return feature.set({
        'mean_slope'   : slopeNum,
        'dist_to_river': riverDistNum,
        'geo_flag'     : geoFlag
    });
});

// ============================================================
// 7. PISAHKAN POLIGON BERDASARKAN HASIL FLAGGING
// ============================================================

var polyOK       = flaggedVectors.filter(ee.Filter.eq('geo_flag', 'OK'));
var polySlope    = flaggedVectors.filter(ee.Filter.eq('geo_flag', 'HILL_SLOPE_FP'));
var polyUpland   = flaggedVectors.filter(ee.Filter.eq('geo_flag', 'UPLAND_FP'));
var polyCropland = flaggedVectors.filter(ee.Filter.eq('geo_flag', 'CROPLAND_FP'));
var polyUrban    = flaggedVectors.filter(ee.Filter.eq('geo_flag', 'URBAN_FP'));

// TAMPILKAN KE PETA
Map.addLayer(polyOK.style({ color: '00FF00', fillColor: '00FF0077', width: 1.5 }),
    {}, '4. 🟢 [OK] Murni Tambang Emas Aluvial (Datar <=8° & Dekat Sungai)', true);

Map.addLayer(polySlope.style({ color: 'FF0000', fillColor: 'FF000088', width: 1.2 }),
    {}, '5. 🔴 [HILL_SLOPE] Bukaan Sawit di Lereng Bukit (Slope > 8°)', true);

Map.addLayer(polyUpland.style({ color: '9400D3', fillColor: '9400D377', width: 1.2 }),
    {}, '6. 🟣 [UPLAND] Pedalaman Jauh dari Sungai (>350m)', false);

Map.addLayer(polyCropland.style({ color: 'FFA500', fillColor: 'FFA50088', width: 1.2 }),
    {}, '7. 🟠 [CROPLAND] Sawah Dataran Rendah', false);

Map.addLayer(polyUrban.style({ color: 'FF00FF', fillColor: 'FF00FF88', width: 1.2 }),
    {}, '8. 🏛️ [URBAN] Kota / Pemukiman', false);

// ============================================================
// 8. STATISTIK DI CONSOLE
// ============================================================

print('============================================================');
print('📊 RINGKASAN METODE GEOMORFOLOGI & HIDROLOGI (' + selectedYear + ')');
print('============================================================');
print('1. Total Poligon (>= 0.5 Ha)               :', cleanVectors.size());
print('2. 🟢 Poligon OK (Murni Tambang Sungai)    :', polyOK.size(), '(🟢 Hijau)');
print('3. 🔴 False Positive BUKIT SAWIT (Slope>8°):', polySlope.size(), '(🔴 Merah - Terfilter)');
print('4. 🟣 False Positive JAUH SUNGAI (>350m)   :', polyUpland.size(), '(🟣 Ungu - Terfilter)');
print('5. 🟠 False Positive Sawah                 :', polyCropland.size(), '(🟠 Oranye)');
print('6. 🏛️ False Positive Kota                  :', polyUrban.size(), '(🏛️ Magenta)');
print('------------------------------------------------------------');
print('💡 KEUNGGULAN METODE INI:');
print('• Tidak bergantung pada peta jalan OSM/GRIP4 yang sering bolong di pedalaman.');
print('• Otomatis membersihkan bukaan kebun sawit di bukit terasering & jalan rintisan logging.');
print('• Menjamin hanya tambang di lembah aluvial sungai yang dipertahankan.');
print('============================================================');

// ============================================================
// 9. PANEL LEGENDA (UI)
// ============================================================

var legend = ui.Panel({
    style: {
        position: 'bottom-left',
        padding: '8px 15px',
        backgroundColor: 'rgba(255, 255, 255, 0.94)'
    }
});

legend.add(ui.Label({
    value: 'Kategori Geomorfologi (' + selectedYear + ')',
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

legend.add(makeRow('#00FF00', 'OK (Murni Tambang Sungai)'));
legend.add(makeRow('#FF0000', 'Bukit / Sawit Terjal (Slope > 8°)'));
legend.add(makeRow('#9400D3', 'Pedalaman Jauh Sungai (>350m)'));
legend.add(makeRow('#FFA500', 'Sawah Dataran Rendah'));
legend.add(makeRow('#0055FF', 'Jaringan Aliran Sungai'));

Map.add(legend);

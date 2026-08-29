// ============================================================
// 00_data_validation.js
// SCRIPT VALIDASI DATA — Jalankan SEBELUM 02_modelling_predict.js
//
// Tujuan:
//   1. Cek keseimbangan kelas training (ASGM vs non-ASGM)
//   2. Preview distribusi fitur-fitur BARU yang akan ditambahkan ke model
//   3. Bandingkan nilai fitur baru di area ASGM vs non-ASGM
//   4. Visualisasi area yang akan di-mask oleh JRC Permanent Water
//
// Urutan Layer di Map (dari bawah ke atas):
//   1. Sentinel-2 RGB True Color (Dasar)
//   2. Fitur-fitur baru (Water, Slope, Elevation, NDTI, Temporal)
//   3. Poligon Training: non-ASGM (Biru) & ASGM (Merah) di PALING ATAS
// ============================================================

// === SETUP ===
var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', 'Jambi'));
var aoi = region.geometry();

var YEAR       = '2022';
var START_DATE = YEAR + '-04-01';
var END_DATE   = YEAR + '-10-31';

Map.centerObject(aoi, 8);

// ============================================================
// [1] CEK CLASS BALANCE — TRAINING DATA
// ============================================================
print('======== [1] CLASS BALANCE CHECK ========');

var asgm = ee.FeatureCollection('projects/ee-faariskhairrudin-483802/assets/asgm_jambi_fixed')
    .map(function(f) { return f.set('label', 1); });
var nonAsgm = ee.FeatureCollection('projects/asgm-484112/assets/nonAsgm_Jambi_ALL')
    .map(function(f) { return f.set('label', 0); });

print('Total Poligon ASGM     (label=1) :', asgm.size());
print('Total Poligon non-ASGM (label=0) :', nonAsgm.size());
print('Rasio non-ASGM / ASGM            :', nonAsgm.size().divide(asgm.size()));
print('Catatan: Rasio 1.25 sangat seimbang dan ideal! (tidak ada class imbalance ekstrim).');

// ============================================================
// [2] LOAD DATA CITRA DASAR (S2 RGB - Layer Dasar Paling Bawah)
// ============================================================
print('======== [2] MEMUAT CITRA S2 ========');

var s2Preview = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi).filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 30))
    .map(function(img) {
        var qa   = img.select('QA60');
        var mask = qa.bitwiseAnd(1 << 10).eq(0).and(qa.bitwiseAnd(1 << 11).eq(0));
        return img.updateMask(mask);
    })
    .median().clip(aoi);

print('Jumlah citra S2 tersedia (CLOUD < 30%):', 
    ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(aoi).filterDate(START_DATE, END_DATE)
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 30)).size()
);

// LAYER 1: BASEMAP SATELIT
Map.addLayer(s2Preview, {bands: ['B4','B3','B2'], min: 0, max: 3000}, '1. S2 RGB (True Color)');

// ============================================================
// [3] PREVIEW FITUR-FITUR BARU (Layer Menengah)
// ============================================================
print('======== [3] PREVIEW FITUR BARU ========');

// ---------------------------------------------------------
// A. JRC Water Occurrence -> dist_to_river & Permanent Water Mask
// ---------------------------------------------------------
var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var waterOccurrence = jrc.select('occurrence').unmask(0);

// River mask: piksel yang >= 30% waktu tergenang air
var riverMask = waterOccurrence.gt(30);

// dist_to_river (meter): perbaikan menggunakan .not()
var distToRiver = riverMask.not()
    .fastDistanceTransform({neighborhood: 1000, units: 'pixels', metric: 'squared_euclidean'})
    .sqrt()
    .multiply(30)
    .unmask(30000)
    .clip(aoi).rename('dist_to_river').toFloat();

// Permanent Water Mask (>70% waktu adalah air)
var permanentWaterMask = waterOccurrence.gt(70);

// ---------------------------------------------------------
// B. Slope & Elevation (DEM SRTM)
// ---------------------------------------------------------
var dem       = ee.Image('USGS/SRTMGL1_003');
var slope     = ee.Terrain.slope(dem).clip(aoi).rename('slope');
var elevation = dem.clip(aoi).rename('elevation');

// ---------------------------------------------------------
// C. Turbid Water & dist_turbid_water
// ---------------------------------------------------------
var ndti  = s2Preview.normalizedDifference(['B4', 'B3']).rename('NDTI');
var mndwi = s2Preview.normalizedDifference(['B3', 'B11']).rename('MNDWI');

// Turbid water: MNDWI > 0 dan NDTI > 0.1
var turbidWater = mndwi.gt(0).and(ndti.gt(0.1));

// dist_turbid_water: perbaikan menggunakan .not()
var distTurbidWater = turbidWater.not()
    .fastDistanceTransform({neighborhood: 200, units: 'pixels', metric: 'squared_euclidean'})
    .sqrt()
    .multiply(10)
    .unmask(2000)
    .clip(aoi).rename('dist_turbid_water').toFloat();

// ---------------------------------------------------------
// D. Temporal Stability: NDVI_stdDev & BSI_stdDev
// ---------------------------------------------------------
print('[3D] Menghitung temporal stdDev NDVI & BSI...');

var s2Collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi).filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 30))
    .map(function(img) {
        var qa   = img.select('QA60');
        var mask = qa.bitwiseAnd(1 << 10).eq(0).and(qa.bitwiseAnd(1 << 11).eq(0));
        var imgM = img.updateMask(mask);
        var ndvi = imgM.normalizedDifference(['B8', 'B4']).rename('NDVI');
        var bsi  = imgM.expression('((B11+B4)-(B8+B2))/((B11+B4)+(B8+B2))', {
            'B11': imgM.select('B11'), 'B4': imgM.select('B4'),
            'B8':  imgM.select('B8'),  'B2': imgM.select('B2')
        }).rename('BSI');
        return ndvi.addBands(bsi);
    });

var ndviStdDev = s2Collection.select('NDVI').reduce(ee.Reducer.stdDev())
    .rename('NDVI_stdDev').unmask(0).clip(aoi).toFloat();
var bsiStdDev  = s2Collection.select('BSI').reduce(ee.Reducer.stdDev())
    .rename('BSI_stdDev').unmask(0).clip(aoi).toFloat();

// --- TAMBAHKAN LAYER FITUR (Ditumpuk di atas Satelit tapi di bawah Poligon) ---
Map.addLayer(waterOccurrence,
    {min: 0, max: 100, palette: ['white','cyan','blue']},
    '2. JRC Water Occurrence (%)', false);

Map.addLayer(distToRiver,
    {min: 0, max: 5000, palette: ['blue','cyan','green','yellow','red']},
    '3. dist_to_river (m) | Biru=Dekat Sungai', false);

Map.addLayer(permanentWaterMask.selfMask(), {palette: ['00BFFF']},
    '4. Permanent Water Mask (>70%) — Eksklusi Sandbar', false);

Map.addLayer(slope,
    {min: 0, max: 30, palette: ['green','yellow','red']},
    '5. slope (derajat) | Hijau=Datar, Merah=Curam', false);

Map.addLayer(elevation,
    {min: 0, max: 500, palette: ['green','yellow','brown']},
    '6. elevation (m)', false);

Map.addLayer(ndti,
    {min: -0.3, max: 0.3, palette: ['blue','white','red']},
    '7. NDTI | Merah=Air Keruh/Tailing', false);

Map.addLayer(turbidWater.selfMask(), {palette: ['FFA500']},
    '8. Turbid Water (MNDWI>0 & NDTI>0.1) — Kolam Tailing', false);

Map.addLayer(distTurbidWater,
    {min: 0, max: 2000, palette: ['orange','yellow','white']},
    '9. dist_turbid_water (m)', false);

Map.addLayer(ndviStdDev,
    {min: 0, max: 0.25, palette: ['white','yellow','red']},
    '10. NDVI_stdDev | Putih=Stabil(Tambang), Merah=Musiman(Sawah)', false);

Map.addLayer(bsiStdDev,
    {min: 0, max: 0.25, palette: ['white','orange','red']},
    '11. BSI_stdDev | Putih=BSI Stabil Tinggi', false);

// ============================================================
// [4] LAYER POLIGON TRAINING (PALING ATAS - SELALU TERLIHAT)
// ============================================================
Map.addLayer(nonAsgm.style({color: '0055FF', fillColor: '0055FF44', width: 2}),
    {}, '12. [non-ASGM] Poligon Training (Biru)');

Map.addLayer(asgm.style({color: 'FF0000', fillColor: 'FF000088', width: 2}),
    {}, '13. [ASGM] Poligon Training (Merah)');

Map.addLayer(region.style({color: 'yellow', fillColor: '00000000', width: 2}),
    {}, '14. Batas Administrasi Jambi');

// ============================================================
// [5] DISTRIBUSI NILAI FITUR BARU: ASGM vs NON-ASGM
// ============================================================
print('======== [4] PERBANDINGAN FITUR BARU PER KELAS ========');
print('Sedang menghitung rata-rata nilai fitur di poligon training...');

var newFeatureStack = distToRiver
    .addBands(slope)
    .addBands(elevation)
    .addBands(distTurbidWater)
    .addBands(ndviStdDev)
    .addBands(bsiStdDev)
    .unmask(0).toFloat();

var statsASGM = newFeatureStack.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: asgm.geometry(),
    scale: 30,
    maxPixels: 1e9,
    tileScale: 4
});
print('[ASGM] Rata-rata nilai fitur :', statsASGM);

var statsNonASGM = newFeatureStack.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: nonAsgm.geometry(),
    scale: 30,
    maxPixels: 1e9,
    tileScale: 4
});
print('[non-ASGM] Rata-rata nilai fitur :', statsNonASGM);

print('---');
print('PANDUAN BACA HASIL STATISTIK:');
print('  1. dist_to_river      -> ASGM harusnya lebih kecil (dekat sungai)');
print('  2. slope              -> ASGM harusnya lebih kecil (di dataran alluvial)');
print('  3. elevation          -> ASGM harusnya lebih kecil (di lembah)');
print('  4. dist_turbid_water  -> ASGM harusnya lebih kecil (dekat kolam tailing)');
print('  5. NDVI_stdDev        -> ASGM harusnya lebih kecil (tambang stabil rusak, sawah fluktuatif)');
print('  6. BSI_stdDev         -> ASGM harusnya lebih kecil (BSI konsisten tinggi)');

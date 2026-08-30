// ============================================================
// 06b_calculate_water_fp_report.js (KALIMANTAN TENGAH)
// Menghitung Luas False Positive Alur Sungai / Air Permanen (2019, 2022 - 2025)
//
// METODE:
//   Mengukur tumpang tindih piksel antara Raster Mentah ASGM Kalteng
//   dengan Dual Permanent Water Mask (JRC Occurrence > 70% OR ESA WorldCover == 80).
//
// KEUNGGULAN:
//   - Eksekusi sangat cepat (< 5 detik) berbasis perhitungan piksel (reduceRegion).
//   - Menghasilkan angka luas (Hektar) noise sungai per tahun & ekspor CSV ke Drive.
// ============================================================

// ============================================================
// 1. KONFIGURASI ASSET RASTER & WILAYAH
// ============================================================

var ASSETS = {
    '2019': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2019_Kalteng_NEW',
    '2022': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2022_Kalteng_NEW',
    '2023': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2023_Kalteng_NEW',
    '2024': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2024_Kalteng_NEW',
    '2025': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2025_Kalteng_NEW'
};

var REGION_NAME = 'Kalimantan Tengah';
var SCALE_ANALYSIS = 10;

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', REGION_NAME));
var aoi = region.geometry();

Map.centerObject(aoi, 7);
Map.setOptions('HYBRID');

// ============================================================
// 2. DUAL PERMANENT WATER MASK (JRC 30m + ESA WorldCover 10m)
// ============================================================

// A. JRC Water (> 70% occurrence)
var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var jrcPermanent = jrc.select('occurrence').unmask(0).gt(70);

// B. ESA WorldCover (Kelas 80 = Permanent Water Bodies 10m)
var esaWorldCover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var esaPermanent = esaWorldCover.eq(80);

// C. Gabungan Masking Air Permanen
var permanentWaterMask = jrcPermanent.or(esaPermanent);

Map.addLayer(permanentWaterMask.selfMask(),
    { palette: ['0000FF'] }, '1. 💧 Dual Permanent Water Mask (JRC + ESA 80)', false);

// ============================================================
// 3. HITUNG LUAS NOISE SUNGAI PER TAHUN
// ============================================================

var years = ['2019', '2022', '2023', '2024', '2025'];
var pixelAreaHa = ee.Image.pixelArea().divide(10000); // Konversi m² ke Hektar

var listWaterFPReport = [];

print('⏳ Menghitung luas False Positive Sungai di Kalimantan Tengah (2019 - 2025)...');

years.forEach(function (yearStr) {
    var rawRaster = ee.Image(ASSETS[yearStr]).select(0).eq(1);

    // Piksel ASGM Mentah yang jatuh di dalam Alur Air Permanen
    var waterFP = rawRaster.and(permanentWaterMask);

    // Hitung Luas Mentah Total (Ha)
    var rawAreaHa = rawRaster.multiply(pixelAreaHa).reduceRegion({
        reducer  : ee.Reducer.sum(),
        geometry : aoi,
        scale    : SCALE_ANALYSIS,
        maxPixels: 1e13
    }).get('classification');

    // Hitung Luas Noise Sungai / Air Permanen (Ha)
    var waterFpAreaHa = waterFP.multiply(pixelAreaHa).reduceRegion({
        reducer  : ee.Reducer.sum(),
        geometry : aoi,
        scale    : SCALE_ANALYSIS,
        maxPixels: 1e13
    }).get('classification');

    var rawAreaNum     = ee.Number(ee.Algorithms.If(rawAreaHa, rawAreaHa, 0));
    var waterFpAreaNum = ee.Number(ee.Algorithms.If(waterFpAreaHa, waterFpAreaHa, 0));
    var pctEliminated  = waterFpAreaNum.divide(rawAreaNum).multiply(100);

    // Visualisasi layer noise sungai per tahun di peta
    Map.addLayer(waterFP.selfMask(), 
        { palette: ['00FFFF'] }, '2. 🌊 Noise Sungai Tereliminasi ' + yearStr, yearStr === '2024');

    listWaterFPReport.push(ee.Feature(null, {
        'Year'              : yearStr,
        'Province'          : REGION_NAME,
        'Status_Flag'       : 'PALSU_AIR_SUNGAI',
        'Water_FP_Area_Ha'  : waterFpAreaNum,
        'Raw_Mine_Area_Ha'  : rawAreaNum,
        'Pct_Eliminated_Pct': pctEliminated,
        'Filter_Method'     : 'Dual Water Mask (JRC Occurrence > 70% OR ESA WorldCover == 80)'
    }));
});

var fcWaterFPReport = ee.FeatureCollection(listWaterFPReport);

// ============================================================
// 4. PREVIEW HASIL DI CONSOLE
// ============================================================

print('============================================================');
print('📊 REKAPITULASI FALSE POSITIVE AIR SUNGAI (KALTENG 2019 - 2025)');
print(fcWaterFPReport);
print('============================================================');

// ============================================================
// 5. EXPORT CSV KE GOOGLE DRIVE
// ============================================================

Export.table.toDrive({
    collection    : fcWaterFPReport,
    description   : 'ASGM_Kalteng_Water_False_Positive_2019_2025',
    folder        : 'ASGM_Kalteng_Report',
    fileNamePrefix: 'ASGM_Kalteng_Water_False_Positive_2019_2025',
    fileFormat    : 'CSV',
    selectors     : ['Year', 'Province', 'Status_Flag', 'Water_FP_Area_Ha', 'Raw_Mine_Area_Ha', 'Pct_Eliminated_Pct', 'Filter_Method']
});

print('✅ TASK CSV NOISE SUNGAI KALTENG SIAP DI TAB TASKS!');

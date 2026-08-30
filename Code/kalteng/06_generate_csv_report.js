// ============================================================
// 06_generate_csv_report.js (KALIMANTAN TENGAH)
// Generate Laporan CSV: Statistik Bersih Tambang & Breakdown FP Kalteng (2022 - 2025)
// ============================================================

// ============================================================
// 1. KONFIGURASI ASSET & WILAYAH (KALIMANTAN TENGAH)
// ============================================================

var ASSET_PREFIX = 'projects/asgm-506619/assets/ASGM_Kalteng_';
var OSM_ROAD_ASSET = 'projects/asgm-506619/assets/Kalteng_OSM_Roads_2024';

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', 'Kalimantan Tengah'));
var aoi = region.geometry();

var ENABLE_SLOPE_FILTER = false; // [TOGGLE]: Set true jika ingin mengaktifkan filter lereng > 12°

var years = ['2022', '2023', '2024', '2025'];

// ============================================================
// 2. LOAD DATASET REFERENSI SPASIAL
// ============================================================

var osmRoads = ee.FeatureCollection(OSM_ROAD_ASSET).filterBounds(aoi);
var roadRaster = ee.Image().byte().paint(osmRoads, 1);
var distToRoad = roadRaster.unmask(0)
    .fastDistanceTransform({ neighborhood: 50, units: 'pixels', metric: 'squared_euclidean' })
    .sqrt().multiply(10);
var roadCorridor = distToRoad.lte(25).rename('is_road_corridor');

var srtm = ee.Image('USGS/SRTMGL1_003');
var slope = ee.Terrain.slope(srtm.select('elevation')).clip(aoi).rename('slope');

var worldCover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var esaWater80 = worldCover.eq(80);

var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var jrcWater = jrc.select('occurrence').unmask(0).gt(30);

// ============================================================
// 3. FUNGSI FLAGGING POLIGON HYBRID KALTENG
// ============================================================

var processYearVectors = function (yearStr) {
    var assetPath = ASSET_PREFIX + yearStr + '_Vectors_WaterMask';
    var rawVectors = ee.FeatureCollection(assetPath)
        .filter(ee.Filter.gte('area_ha', 0.5));

    var startDate = yearStr + '-04-01';
    var endDate   = yearStr + '-10-31';

    var dwCol = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
        .filterBounds(aoi)
        .filterDate(startDate, endDate);
    var dwMode = dwCol.select('label').reduce(ee.Reducer.mode()).rename('dw_label');
    var dwWater = dwMode.eq(0);

    var combinedWater = jrcWater.or(esaWater80).or(dwWater);
    var distToRiver = combinedWater.not()
        .fastDistanceTransform({ neighborhood: 250, units: 'pixels', metric: 'squared_euclidean' })
        .sqrt().multiply(10);

    return rawVectors.map(function (feature) {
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

        var isRoadFP = roadOverlapNum.gt(0.25).and(riverDistNum.gt(80));
        var isSlopeFP = ENABLE_SLOPE_FILTER ? isSlopeFP : ee.Number(0);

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
            'year'       : yearStr,
            'province'   : 'Kalimantan Tengah',
            'status_flag': finalFlag
        });
    });
};

// ============================================================
// 4. AGREGASI STATISTIK (2022 - 2025)
// ============================================================

print('⏳ Menghitung statistik multi-sumber Kalteng (2022 - 2025)...');

var flagCategories = ENABLE_SLOPE_FILTER
    ? ['TAMBANG_ASLI', 'PALSU_JALAN', 'PALSU_SAWAH', 'PALSU_KOTA', 'PALSU_BUKIT']
    : ['TAMBANG_ASLI', 'PALSU_JALAN', 'PALSU_SAWAH', 'PALSU_KOTA'];

var sizeCategories = [
    { label: 'Small (2.5 - 10 Ha)', min: 2.5, max: 10 },
    { label: 'Medium (10 - 55 Ha)', min: 10,  max: 55 },
    { label: 'Large (> 55 Ha)',     min: 55,  max: 1e9 }
];

var listBreakdownReport = [];
var listCleanSizeReport = [];

years.forEach(function (yearStr) {
    var processed = processYearVectors(yearStr);

    // ── A. Breakdown Semua Status Flag ──
    flagCategories.forEach(function (flagName) {
        var subset = processed.filter(ee.Filter.eq('status_flag', flagName));
        var areaHa = subset.aggregate_sum('area_ha');
        var count  = subset.size();

        listBreakdownReport.push(ee.Feature(null, {
            'Province'      : 'Kalimantan Tengah',
            'Year'          : yearStr,
            'Status_Flag'   : flagName,
            'Total_Area_Ha' : areaHa,
            'Total_Polygons': count
        }));
    });

    // ── B. Statistik Tambang Bersih per Ukuran ──
    var cleanMines = processed.filter(ee.Filter.eq('status_flag', 'TAMBANG_ASLI'));

    sizeCategories.forEach(function (sizeCat) {
        var sizeSubset = cleanMines.filter(
            ee.Filter.rangeContains('area_ha', sizeCat.min, sizeCat.max)
        );
        var sizeArea  = sizeSubset.aggregate_sum('area_ha');
        var sizeCount = sizeSubset.size();

        listCleanSizeReport.push(ee.Feature(null, {
            'Province'      : 'Kalimantan Tengah',
            'Year'          : yearStr,
            'Size_Category' : sizeCat.label,
            'Clean_Area_Ha' : sizeArea,
            'Clean_Polygons': sizeCount
        }));
    });
});

var fcBreakdownReport = ee.FeatureCollection(listBreakdownReport);
var fcCleanSizeReport = ee.FeatureCollection(listCleanSizeReport);

// ============================================================
// 5. TAMPILKAN PREVIEW DI CONSOLE
// ============================================================

print('============================================================');
print('📊 LAPORAN 1: BREAKDOWN FALSE POSITIVE KALTENG (2022 - 2025)');
print(fcBreakdownReport);

print('============================================================');
print('📈 LAPORAN 2: STATISTIK UKURAN TAMBANG BERSIH KALTENG (2022 - 2025)');
print(fcCleanSizeReport);
print('============================================================');

// ============================================================
// 6. EXPORT KEDUA TABEL KE GOOGLE DRIVE
// ============================================================

Export.table.toDrive({
    collection    : fcBreakdownReport,
    description   : 'ASGM_Kalteng_False_Positive_Breakdown_2022_2025',
    folder        : 'ASGM_Kalteng_Report',
    fileNamePrefix: 'ASGM_Kalteng_False_Positive_Breakdown_2022_2025',
    fileFormat    : 'CSV',
    selectors     : ['Province', 'Year', 'Status_Flag', 'Total_Area_Ha', 'Total_Polygons']
});

Export.table.toDrive({
    collection    : fcCleanSizeReport,
    description   : 'ASGM_Kalteng_Clean_Mining_Stats_2022_2025',
    folder        : 'ASGM_Kalteng_Report',
    fileNamePrefix: 'ASGM_Kalteng_Clean_Mining_Stats_2022_2025',
    fileFormat    : 'CSV',
    selectors     : ['Province', 'Year', 'Size_Category', 'Clean_Area_Ha', 'Clean_Polygons']
});

print('✅ DUA TASK CSV KALTENG SIAP DI TAB TASKS (2022 - 2025)!');

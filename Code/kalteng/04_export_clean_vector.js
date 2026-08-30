// ============================================================
// 04_export_clean_vector.js (KALIMANTAN TENGAH)
// Ekspor Shapefile (.shp) Vektor ASGM Bersih Kalteng ke Google Drive (2019, 2022 - 2025)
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
var MIN_EXPORT_AREA_HA  = 0.05;  // [STANDAR EKSPOR]: Ekspor Shapefile lengkap dari 0.05 Ha (5 piksel)

var years = ['2019', '2022', '2023', '2024', '2025'];

// ============================================================
// 2. DATASET REFERENSI SPASIAL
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
// 3. LOOP PROSES EKSPOR PER TAHUN
// ============================================================

years.forEach(function (yearStr) {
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

    var flagged = rawVectors.map(function (feature) {
        var geom = feature.geometry();
        var area = ee.Number(feature.get('area_ha'));
        var perim = ee.Number(feature.get('perimeter_m'));
        var compact = ee.Number(feature.get('compactness'));
        var periHa = ee.Number(feature.get('peri_ha_ratio'));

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

        var sizeClass = ee.Algorithms.If(area.gte(55), 'Large (>55 Ha)',
            ee.Algorithms.If(area.gte(10), 'Medium (10-55 Ha)', 'Small (0.05-10 Ha)'));

        return feature.set({
            'status_flag': finalFlag,
            'size_class' : sizeClass,
            'year'       : yearStr,
            'province'   : 'Kalimantan Tengah',
            'area_ha'    : area,
            'perim_m'    : perim,
            'compact'    : compact,
            'peri_ha'    : periHa,
            'mean_slope' : slopeNum,
            'dist_river' : riverDistNum,
            'road_over'  : roadOverlapNum,
            'esa_class'  : esaNum,
            'dw_class'   : dwNum
        });
    });

    // ── EKSPOR SHAPEFILE MURNI TAMBANG ASLI KALTENG ──
    var cleanOnly = flagged.filter(ee.Filter.eq('status_flag', 'TAMBANG_ASLI'));

    Export.table.toDrive({
        collection    : cleanOnly,
        description   : 'Export_ASGM_Clean_Kalteng_' + yearStr,
        folder        : 'ASGM_Kalteng_Clean_SHP',
        fileNamePrefix: 'ASGM_Kalteng_' + yearStr + '_Clean_Mine',
        fileFormat    : 'SHP'
    });

    print('Task Ekspor SHP Kalteng siap untuk tahun: ' + yearStr);
});

print('============================================================');
print('Ekspor Shapefile bersih Kalteng 2019, 2022 - 2025 siap di tab Tasks!');
print('============================================================');

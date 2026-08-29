// ============================================================
// 03_raster_to_vector.js (KALIMANTAN TENGAH)
// Konversi raster klasifikasi → vektor poligon ASGM (SEMUA TAHUN)
//
// STANDAR ASSET OUTPUT:
//   projects/asgm-506619/assets/ASGM_Kalteng_{YEAR}_Vectors_WaterMask
// ============================================================

// ============================================================
// 1. KONFIGURASI ASSET RASTER (KALIMANTAN TENGAH)
// ============================================================

var ASSETS = {
    '2019': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2019_Kalteng_NEW',
    '2022': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2022_Kalteng_NEW',
    '2023': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2023_Kalteng_NEW',
    '2024': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2024_Kalteng_NEW',
    '2025': 'projects/ee-faariskhairrudin-483802/assets/ASGM_Classification_2025_Kalteng_NEW'
};

var REGION_NAME    = 'Kalimantan Tengah';
var SCALE_ANALYSIS = 10;

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', REGION_NAME));
var aoi = region.geometry();

Map.centerObject(aoi, 7);

// ============================================================
// 2. DUAL PERMANENT WATER MASK (JRC 30m + ESA WorldCover 10m)
// ============================================================

var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var jrcPermanent = jrc.select('occurrence').unmask(0).gt(70);

var esaWorldCover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var esaPermanent = esaWorldCover.eq(80);

var permanentWaterMask = jrcPermanent.or(esaPermanent);

Map.addLayer(permanentWaterMask.selfMask(),
    { palette: ['0000FF'] }, 'Dual Permanent Water Mask (JRC + ESA 80)', false);

// ============================================================
// 3. LOOPING PROSES VEKTORISASI & EXPORT KE ASSET
// ============================================================

var years = ['2019', '2022', '2023', '2024', '2025'];

years.forEach(function (yearStr) {
    var assetPath = ASSETS[yearStr];
    var rawClass  = ee.Image(assetPath).select(0);

    // A. Masking Badan Air Permanen
    var maskedClass = rawClass.where(permanentWaterMask, 0);
    var asgmMask    = maskedClass.eq(1).selfMask();

    // B. Konversi Raster ke Vektor (Poligon)
    var vectors = asgmMask.reduceToVectors({
        geometry      : aoi,
        crs           : asgmMask.projection(),
        scale         : SCALE_ANALYSIS,
        geometryType  : 'polygon',
        eightConnected: true,
        labelProperty : 'class',
        reducer       : ee.Reducer.countEvery(),
        maxPixels     : 1e13,
        tileScale     : 16
    });

    // C. Hitung Shape Metrics
    var vectorsWithArea = vectors.map(function (feature) {
        var geom        = feature.geometry();
        var areaM2      = geom.area(1);
        var perimeterM  = geom.perimeter(1);
        var areaHa      = areaM2.divide(10000);
        var compactness = areaM2.multiply(4 * Math.PI).divide(perimeterM.pow(2));
        var periHaRatio = perimeterM.divide(areaHa.max(0.01));

        return feature.set({
            'area_ha'      : areaHa,
            'perimeter_m'  : perimeterM,
            'compactness'  : compactness,
            'peri_ha_ratio': periHaRatio,
            'year'         : yearStr,
            'province'     : 'Kalimantan Tengah',
            'model_ver'    : '45feat_dual_watermask_jrc_esa'
        });
    });

    // D. Export Vektor ke GEE Asset Standar Baru Kalteng
    Export.table.toAsset({
        collection : vectorsWithArea,
        description: 'Vektor_ASGM_Kalteng_' + yearStr + '_WaterMask',
        assetId    : 'projects/asgm-506619/assets/ASGM_Kalteng_' + yearStr + '_Vectors_WaterMask'
    });

    print('Task siap untuk Kalteng tahun ' + yearStr + ' → Cek tab Tasks!');
});

print('============================================================');
print('Script 03 Kalteng siap mengekspor ke: projects/asgm-506619/assets/ASGM_Kalteng_{YEAR}_Vectors_WaterMask');
print('============================================================');

// ============================================================
// 1. CONFIGURATION
// ============================================================

var ASSETS = {
    '2022': 'projects/asgm-484112/assets/ASGM_Classification_2022Jambi_FIX',
    '2023': 'projects/asgm-484112/assets/ASGM_Classification_2023Jambi_FIX',
    '2024': 'projects/asgm-484112/assets/ASGM_Classification_2024Jambi_FIX',
    '2025': 'projects/asgm-484112/assets/ASGM_Classification_2025Jambi_FIX'
};

var REGION_NAME = 'Jambi';
var SCALE_ANALYSIS = 10;

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', REGION_NAME));
var aoi = region.geometry();


// ============================================================
// 2. MAIN PROCESSING FUNCTION (VECTOR METHOD - UPDATE KATEGORI)
// ============================================================

var processYearVector = function (yearStr, assetPath) {

    // A. PREPARE
    var rawClass = ee.Image(assetPath).select(0);
    var asgmMask = rawClass.eq(1).selfMask();

    // B. VECTORIZE (RASTER TO POLYGON)
    // maxPixels: 1e13 membuat dia TIDAK MEMECAH tambang raksasa.
    var vectors = asgmMask.reduceToVectors({
        geometry: aoi,
        crs: asgmMask.projection(),
        scale: SCALE_ANALYSIS,
        geometryType: 'polygon',
        eightConnected: true,
        labelProperty: 'class',
        reducer: ee.Reducer.countEvery(),
        maxPixels: 1e13, // <--- KUNCI: Unlimited size
        tileScale: 16
    });

    // C. CALCULATE AREA
    var vectorsWithArea = vectors.map(function (feature) {
        var areaHa = feature.geometry().area(1).divide(10000);
        return feature.set('area_ha', areaHa);
    });

    // D. CLASSIFY (UPDATE KATEGORI BARU)
    // Kita tambah kategori "Extra Large" buat membuktikan teori kamu
    var categories = [
        { label: 'Small (2.5-5 Ha)', min: 2.5, max: 10 },
        { label: 'Medium (5-10 Ha)', min: 10, max: 20 },
        { label: 'Large (10-25 Ha)', min: 20, max: 1e9 },
    ];

    var featuresList = categories.map(function (cat) {
        var subset = vectorsWithArea.filter(
            ee.Filter.rangeContains('area_ha', cat.min, cat.max)
        );

        return ee.Feature(null, {
            'Year': yearStr,
            'Category': cat.label,
            'Total_Area_Ha': subset.aggregate_sum('area_ha'),
            'Total_Clusters': subset.size()
        });
    });

    return ee.FeatureCollection(featuresList);
};

// // ============================================================
// // 3. EXECUTION & EXPORT
// // ============================================================

// print('Initializing Vector Analysis with Extra Large Category...');

// var col22 = processYearVector('2022', ASSETS['2022']);
// var col23 = processYearVector('2023', ASSETS['2023']);
// var col24 = processYearVector('2024', ASSETS['2024']);
// // var col25 = processYearVector('2025', ASSETS['2025']);

// var finalCollection = col22.merge(col23).merge(col24)
// // .merge(col25);

// print('Preview:', finalCollection.limit(10));

// Export.table.toDrive({
//   collection: finalCollection,
//   description: 'ASGM_Jambi_Vector_ExtraLarge_Stats',
//   fileFormat: 'CSV',
//   selectors: ['Year', 'Category', 'Total_Area_Ha', 'Total_Clusters']
// });

// ============================================================
// EXPORT VEKTOR KE ASSET (AGAR BISA DIVISUALISASI)
// ============================================================

// Pilih tahun yang mau dicek (misal puncak aktivitas)
var yearTarget = '2024';
var assetPath = ASSETS[yearTarget];

// 1. SIAPKAN GAMBAR
var rawClass = ee.Image(assetPath).select(0);
var asgmMask = rawClass.eq(1).selfMask();

// 2. KONVERSI JADI VEKTOR (PAKAI TASK BIAR KUAT)
// Ini sama persis logikanya dengan hitungan CSV
var vectors = asgmMask.reduceToVectors({
    geometry: aoi,
    crs: asgmMask.projection(),
    scale: 10,  // Resolusi 10m
    geometryType: 'polygon',
    eightConnected: true,
    labelProperty: 'class',
    reducer: ee.Reducer.countEvery(),
    maxPixels: 1e13,
    tileScale: 16
});

// 3. HITUNG LUAS PER POLIGON (Supaya bisa diwarnai nanti)
var vectorsWithArea = vectors.map(function (feature) {
    var areaHa = feature.geometry().area(1).divide(10000);
    return feature.set('area_ha', areaHa);
});

// 4. EXPORT KE ASSET (Bukan Drive)
// Nanti hasilnya bakal muncul di tab 'Assets' di kiri
Export.table.toAsset({
    collection: vectorsWithArea,
    description: 'Vektor_ASGM_Jambi_' + yearTarget + '_Clean',
    assetId: 'projects/asgm-484112/assets/ASGM_Jambi_' + yearTarget + '_Vectors',
});

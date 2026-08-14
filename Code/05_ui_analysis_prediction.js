var analysisYear = '2022'; // Tahun untuk labeling dan export

// ASSETS
var assetPath = 'projects/asgm-484112/assets/ASGM_Classification_' + analysisYear + 'Jambi_FIX';


// 1. Setup Area dan Asset
var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', 'Jambi'));
var aoi = region.geometry();

// // Taman Nasional Kerinci Seblat
// var tnks_asli = ee.FeatureCollection("WCMC/WDPA/current/polygons")
//   .filter(ee.Filter.stringContains('NAME', 'Kerinci Seblat'));

// Cloud masking parameters
var CLOUD_FILTER = 60;
var CLD_PRB_THRESH = 50;
var NIR_DRK_THRESH = 0.15;
var CLD_PRJ_DIST = 1;
var BUFFER = 50;

// Import koleksi probabilitas awan
var s2Clouds = ee.ImageCollection('COPERNICUS/S2_CLOUD_PROBABILITY');

// Cloud masking functions
function maskS2Clouds(img) {
    var cldPrb = ee.Image(img.get('s2cloudless')).select('probability');
    var isCloud = cldPrb.gt(CLD_PRB_THRESH);
    return img.updateMask(isCloud.not());
}

function applyTDOM(collection) {
    var infraredSum = collection.map(function (img) {
        var irSum = img.select('B8').add(img.select('B11')).add(img.select('B12')).rename('IR_SUM');
        return img.addBands(irSum);
    });

    var irStats = infraredSum.select('IR_SUM').reduce(ee.Reducer.mean().combine(ee.Reducer.stdDev(), '', true));

    return infraredSum.map(function (img) {
        var irSum = img.select('IR_SUM');
        var zScore = irSum.subtract(irStats.select('IR_SUM_mean'))
            .divide(irStats.select('IR_SUM_stdDev'));
        var shadowMask = zScore.gt(-1.5);
        return img.updateMask(shadowMask);
    });
}

function applyBRDF(image) {
    var solar_zenith = ee.Number(ee.Algorithms.If(
        image.get('MEAN_SOLAR_ZENITH_ANGLE'),
        image.get('MEAN_SOLAR_ZENITH_ANGLE'),
        image.get('SUN_ZENITH')
    ));
    var safe_zenith = ee.Number(ee.Algorithms.If(solar_zenith, solar_zenith, 0));
    var cos_zenith = safe_zenith.multiply(Math.PI / 180).cos();
    return image.divide(cos_zenith).toFloat().copyProperties(image, ['system:time_start', 'system:index']);
}

function getS2Clean(aoi, start_date, end_date) {
    var s2Sr = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(aoi).filterDate(start_date, end_date)
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', CLOUD_FILTER));

    var s2Prb = s2Clouds.filterBounds(aoi).filterDate(start_date, end_date);

    var s2Joined = ee.ImageCollection(ee.Join.saveFirst('s2cloudless').apply({
        primary: s2Sr,
        secondary: s2Prb,
        condition: ee.Filter.equals({ leftField: 'system:index', rightField: 'system:index' })
    }));

    var s2CloudMasked = s2Joined.map(maskS2Clouds);
    var s2Final = applyTDOM(s2CloudMasked);

    return s2Final.map(applyBRDF).median().clip(aoi).toFloat();
}

var asgm2022 = ee.Image(assetPath);

Map.centerObject(asgm2022, 8);

// ============================================================
// BASE LAYER SENTINEL-2 2022
// ============================================================

// Sentinel-2 2022 dengan cloud masking (clean version)

var s2_2022 = getS2Clean(aoi, analysisYear + '-04-01', analysisYear + '-10-31');

// RGB Natural Color (Band 4,3,2) - Cloud Masked
Map.addLayer(s2_2022, {
    bands: ['B4', 'B3', 'B2'],
    min: 0, max: 3000,
    gamma: 1.2
}, 'Sentinel-2 RGB 2022 (Cloud Masked)', true);

var visParams = {
    min: 0, max: 1,
    palette: ['white', 'red'], // 0=white, 1=red
    opacity: 0.7 // Semi-transparent untuk overlay
};

Map.addLayer(asgm2022, visParams, 'Klasifikasi Overlay 2022', false);

var asgmOnly = asgm2022.updateMask(asgm2022.eq(1));
Map.addLayer(asgmOnly, {
    palette: ['#FF0000'],
    opacity: 1.0
}, 'ASGM Raw 2022', true);

// ============================================================
// 3. FUNGSI ANALISIS LIGHTWEIGHT
// ============================================================

function processASGMLight(classifiedImage, roi, year) {
    // 1. Ambil kelas ASGM (nilai 1)
    var asgmRaw = classifiedImage.eq(1).selfMask();

    var MIN_PIXEL_COUNT = 250; // 2.5 Ha threshold
    var nativeScale = 10;

    // 2. Connected pixel count (8-connectivity)
    var pixelCount = asgmRaw.connectedPixelCount({
        maxSize: 1024,
        eightConnected: true
    })
        .reproject({
            crs: classifiedImage.projection(),
            scale: nativeScale
        });

    // 3. Filter noise (minimum 250 pixel = 2.5 Ha)
    var asgmValid = asgmRaw.updateMask(pixelCount.gte(MIN_PIXEL_COUNT));

    // 5. Update Size Category agar sinkron
    var sizeCategory = ee.Image(0)
        .where(pixelCount.gte(MIN_PIXEL_COUNT).and(pixelCount.lt(500)), 1)
        .where(pixelCount.gte(500).and(pixelCount.lt(1024)), 2)
        .where(pixelCount.gte(1024), 3)
        .updateMask(asgmValid)
        .rename('size_category');

    // 5. HISTOGRAM (conservative scale untuk avoid timeout)
    var histogram = sizeCategory.reduceRegion({
        reducer: ee.Reducer.frequencyHistogram(),
        geometry: roi,
        scale: 100, // 300m scale
        maxPixels: 1e13,
        tileScale: 16,
        bestEffort: true
    });

    // 6. CLUSTER COUNT
    // Connected components untuk mendapat unique cluster ID
    var clusters = asgmValid.connectedComponents({
        connectedness: ee.Kernel.plus(1),
        maxSize: 1024 // GEE limit
    });

    // Combine cluster labels dengan size category
    var clusterWithSize = clusters.select('labels').addBands(sizeCategory);

    // Cluster count per kategori (HYBRID APPROACH)
    var clusterCountSmall = clusterWithSize.updateMask(sizeCategory.eq(1)).select('labels').reduceRegion({
        reducer: ee.Reducer.countDistinct(),
        geometry: roi,
        scale: 100, // 150m scale
        maxPixels: 1e13,
        tileScale: 16,
        // bestEffort: true
    });

    var clusterCountMedium = clusterWithSize.updateMask(sizeCategory.eq(2)).select('labels').reduceRegion({
        reducer: ee.Reducer.countDistinct(),
        geometry: roi,
        scale: 100, // 200m scale
        maxPixels: 1e13,
        tileScale: 16,
        // bestEffort: true
    });

    var clusterCountLarge = clusterWithSize.updateMask(sizeCategory.eq(3)).select('labels').reduceRegion({
        reducer: ee.Reducer.countDistinct(),
        geometry: roi,
        scale: 100, // 250m scale
        maxPixels: 1e13,
        tileScale: 16,
        // bestEffort: true
    });

    // Fallback ke COUNT jika histogram gagal
    var totalCount = asgmValid.reduceRegion({
        reducer: ee.Reducer.count(),
        geometry: roi,
        scale: 500, // 500m scale untuk backup
        maxPixels: 1e8,
        tileScale: 16,
        bestEffort: true
    });

    // // 7. Export cluster counts only (avoid risky operations)
    // // ONLY export what we know works - cluster counts
    // var statsFeature = ee.Feature(null, {
    //   'year': year,
    //   'cluster_count_small': clusterCountSmall.get('labels'),
    //   'cluster_count_medium': clusterCountMedium.get('labels'),
    //   'cluster_count_large': clusterCountLarge.get('labels'),
    //   // Static values - no computation risk
    //   'pixels_small_300m_static': 334,
    //   'pixels_medium_300m_static': 1861,
    //   'pixels_large_300m_static': 4094,
    //   'area_small_ha_static': 3006, // 334 * 9
    //   'area_medium_ha_static': 16749, // 1861 * 9
    //   'area_large_ha_static': 36846, // 4094 * 9
    //   'total_area_ha_static': 50631,
    //   'notes': 'Values from console output - scale 300m'
    // });

    // Export.table.toDrive({
    //   collection: ee.FeatureCollection([statsFeature]),
    //   description: 'ASGM_Analysis_' + year + '_Results',
    //   fileFormat: 'CSV'
    // });

    // 8. Print results - PIXEL COUNT vs CLUSTER COUNT
    print('========== ASGM Analysis: ' + year + ' ==========');
    print('PIXEL COUNT (1=Small, 2=Medium, 3=Large*):', histogram);
    print('CLUSTER COUNT:');
    print('  - Small (2.5-5 Ha):', clusterCountSmall);
    print('  - Medium (5-10.24 Ha):', clusterCountMedium);
    print('  - Large* (≥10.24 Ha, maxed clusters):', clusterCountLarge);
    print('Backup Count @500m:', totalCount);

    // 9. Visualisasi dengan konteks (STRONG COLORS)
    Map.addLayer(asgmValid, {
        palette: ['#00FFFF'], // Bright cyan untuk kontras strong dengan red
        opacity: 0.95
    }, '✅ ASGM Valid ' + year, true);

    Map.addLayer(sizeCategory, {
        min: 1, max: 3,
        palette: ['#FF69B4', '#FF9800', '#FFEB3B'], // Hot pink (lebih terang), Orange, Yellow
        opacity: 0.9
    }, '📊 Size: 🔴Small 🟠Medium 🟡Large ' + year, false);

    return {
        'validASGM': asgmValid,
        'sizeCategory': sizeCategory,
        'histogram': histogram,
        'year': year
    };
}

// ============================================================
// 4. JALANKAN ANALISIS
// ============================================================

var result2022 = processASGMLight(asgm2022, aoi, analysisYear);

// Panggil Asset yang sudah jadi tadi
var minesVector = ee.FeatureCollection('projects/asgm-484112/assets/ASGM_Jambi_' + analysisYear + '_Vectors');

// Filter Ukuran
var smallMines = minesVector.filter(ee.Filter.rangeContains('area_ha', 2.5, 10));
var mediumMines = minesVector.filter(ee.Filter.rangeContains('area_ha', 10, 50));
var largeMines = minesVector.filter(ee.Filter.gte('area_ha', 50)); // > 20 Ha (Unlimited)

// Layer 1: Small (Hijau Muda)
Map.addLayer(smallMines, {
    color: '00FF00', // Lime Green
    strokeWidth: 1   // Garis tipis
}, '🟢 Small (2.5 - 10 Ha)');

// Layer 2: Medium (Oranye)
Map.addLayer(mediumMines, {
    color: 'blue', // Orange
    strokeWidth: 2   // Garis sedang
}, '🟠 Medium (10 - 20 Ha)');

// Layer 3: Large (Merah Darah - TEBAL)
// Kita pakai style({width: 3}) biar kelihatan garang
Map.addLayer(largeMines.style({ color: 'FF0000', width: 3, fillColor: 'FF000033' }), {}, '🔴 Large (> 20 Ha)');

// Tampilkan di Peta (Pasti Ringan & Cepat)
Map.addLayer(largeMines, { color: 'red' }, '🔴 Large Mines (>10 Ha)');

// 5. Quick area estimate (fix scale issue)
var areaImage = result2022.validASGM.multiply(ee.Image.pixelArea()).divide(10000); // to Ha
var quickArea = areaImage.reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: aoi,
    scale: 100, // 100m scale (lebih akurat untuk area ASGM)
    maxPixels: 1e13,
    tileScale: 16,
    // bestEffort: true
});

print('Quick Area Estimate (Ha @100m):', quickArea);

// Backup area estimate jika yang atas gagal
var areaBackup = result2022.validASGM.multiply(100).reduceRegion({ // 100m² per pixel
    reducer: ee.Reducer.count(),
    geometry: aoi,
    scale: 200,
    maxPixels: 1e8,
    tileScale: 16,
    bestEffort: true
}).map(function (key, val) {
    return ee.Number(val).multiply(100).divide(10000); // convert to Ha
});

print('Area Backup (Ha @200m):', areaBackup);

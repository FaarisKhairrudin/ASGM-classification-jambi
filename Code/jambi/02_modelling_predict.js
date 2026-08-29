// ============================================================
// 1. AREA DAN PARAMETER DASAR
// ============================================================

var region = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM1_NAME', 'Jambi'));

var tnks_asli = ee.FeatureCollection("WCMC/WDPA/current/polygons")
    .filter(ee.Filter.stringContains('NAME', 'Kerinci Seblat'));

var aoi = region.geometry();

var YEAR = '2022';
var START_DATE = YEAR + '-04-01';
var END_DATE = YEAR + '-10-31';

var CLOUD_FILTER = 60;
var CLD_PRB_THRESH = 50;
var NIR_DRK_THRESH = 0.15;
var CLD_PRJ_DIST = 1;
var BUFFER = 50;

Map.centerObject(aoi, 8);

// ============================================================
// 2. FUNGSI PRE-PROCESSING
// ============================================================

function cosineCorrection(image) {
    var angle = image.select('angle');
    var angleRad = angle.multiply(Math.PI / 180);
    var gamma0 = image.select(['VV', 'VH']).divide(angleRad.cos().pow(2));
    return gamma0.rename(['VV', 'VH']).copyProperties(image, ['system:time_start']);
}

function refinedLee(image) {
    var bands = ['VV', 'VH'];
    var result = bands.map(function (b) {
        var img = image.select([b]);
        var weights = ee.List.repeat(ee.List.repeat(1, 3), 3);
        var kernel = ee.Kernel.fixed(3, 3, weights);
        var mean = img.reduceNeighborhood(ee.Reducer.mean(), kernel);
        var variance = img.reduceNeighborhood(ee.Reducer.variance(), kernel);
        var sample_mean = mean.reduceNeighborhood(ee.Reducer.mean(), kernel);
        var sigm = variance.subtract(sample_mean.pow(2));
        var b_val = sigm.divide(variance.add(sigm));
        return mean.add(b_val.multiply(img.subtract(mean))).rename([b]);
    });
    return ee.Image(ee.Image.cat(result)).toFloat().copyProperties(image, image.propertyNames());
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

var s2Clouds = ee.ImageCollection('COPERNICUS/S2_CLOUD_PROBABILITY');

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
        var zScore = irSum.subtract(irStats.select('IR_SUM_mean')).divide(irStats.select('IR_SUM_stdDev'));
        var shadowMask = zScore.gt(-1.5);
        return img.updateMask(shadowMask);
    });
}

function getS2Clean(aoi, start_date, end_date) {
    var s2Sr = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(aoi).filterDate(start_date, end_date)
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', CLOUD_FILTER));
    var s2Prb = s2Clouds.filterBounds(aoi).filterDate(start_date, end_date);
    var s2Joined = ee.ImageCollection(ee.Join.saveFirst('s2cloudless').apply({
        primary: s2Sr, secondary: s2Prb,
        condition: ee.Filter.equals({ leftField: 'system:index', rightField: 'system:index' })
    }));
    var s2CloudMasked = s2Joined.map(maskS2Clouds);
    var s2Final = applyTDOM(s2CloudMasked);
    return s2Final.map(applyBRDF).median().clip(aoi).toFloat();
}

function maskL8sr(image) {
    var qa = image.select('QA_PIXEL');
    var mask = qa.bitwiseAnd(1 << 3).eq(0).and(qa.bitwiseAnd(1 << 4).eq(0));
    return image.updateMask(mask).toFloat();
}

// ============================================================
// 3. FEATURE ENGINEERING
// ============================================================

function addS2IndicesComplete(img) {
    var nir = img.select('B8'); var red = img.select('B4'); var green = img.select('B3');
    var blue = img.select('B2'); var swir1 = img.select('B11'); var swir2 = img.select('B12');

    var ndwi = img.normalizedDifference(['B3', 'B8']).rename('NDWI');
    var mndwi = img.normalizedDifference(['B3', 'B11']).rename('MNDWI');
    var mswi = img.normalizedDifference(['B12', 'B3']).rename('MSWI');
    var bsi = img.expression('((B11+B4)-(B8+B2))/((B11+B4)+(B8+B2))', {
        'B11': swir1, 'B4': red, 'B8': nir, 'B2': blue
    }).rename('BSI');
    var ndsi = img.normalizedDifference(['B12', 'B4']).rename('NDSI');
    var msavi = img.expression('(2*B8+1-sqrt(pow((2*B8+1),2)-8*(B8-B4)))/2', {
        'B8': nir, 'B4': red
    }).rename('MSAVI');
    var mbsi = img.expression('((B11-B12-B8)/(B11+B12+B8))+0.5', {
        'B11': swir1, 'B12': swir2, 'B8': nir
    }).rename('MBSI');
    var ci = red.subtract(green).divide(red.add(green)).rename('CI');
    var bi = ((red.pow(2).add(green.pow(2)).add(blue.pow(2))).divide(3)).sqrt().rename('BI');
    var ri = red.pow(2).divide(blue.multiply(green.pow(3))).rename('RI');
    var ndsv = img.normalizedDifference(['B7', 'B5']).rename('NDSV');
    var mmfi = img.expression('(B8-B4)/(B8+B4+B2)', {
        'B8': nir, 'B4': red, 'B2': blue
    }).rename('MMFI');

    return img.addBands([ndwi, mndwi, mswi, bsi, ndsi, msavi, mbsi, ci, bi, ri, ndsv, mmfi]);
}

function addL8Indices(img) {
    var nir = img.select('SR_B5'); var red = img.select('SR_B4'); var green = img.select('SR_B3');
    var blue = img.select('SR_B2'); var swir1 = img.select('SR_B6');

    var mswi_l8 = img.normalizedDifference(['SR_B6', 'SR_B3']).rename('MSWI_L8');
    var bsi_l8 = img.expression('((B6+B4)-(B5+B2))/((B6+B4)+(B5+B2))', {
        'B6': swir1, 'B4': red, 'B5': nir, 'B2': blue
    }).rename('BSI_L8');
    var ndsi_l8 = img.normalizedDifference(['SR_B6', 'SR_B4']).rename('NDSI_L8');
    var msavi_l8 = img.expression('(2*B5+1-sqrt(pow((2*B5+1),2)-8*(B5-B4)))/2', {
        'B5': nir, 'B4': red
    }).rename('MSAVI_L8');
    var mbsi_l8 = img.expression('((B6-B5)/(B6+B5))+0.5', {
        'B6': swir1, 'B5': nir
    }).rename('MBSI_L8');
    var ndwi_l8 = img.normalizedDifference(['SR_B3', 'SR_B5']).rename('NDWI_L8');
    var ci_l8 = red.subtract(green).divide(red.add(green)).rename('CI_L8');
    var bi_l8 = ((red.pow(2).add(green.pow(2)).add(blue.pow(2))).divide(3)).sqrt().rename('BI_L8');
    var ndsv_l8 = img.normalizedDifference(['SR_B6', 'SR_B4']).rename('NDSV_L8');

    return img.addBands([mswi_l8, bsi_l8, ndsi_l8, msavi_l8, mbsi_l8, ndwi_l8, ci_l8, bi_l8, ndsv_l8]);
}

// ============================================================
// 3.5 FITUR TAMBAHAN — STATIK (Tidak berubah antar tahun)
// Sumber: DEM SRTM (Slope, Elevasi) & JRC Water (Jarak ke Sungai)
// ============================================================

// --- A. DEM: Slope & Elevasi ---
var dem = ee.Image('USGS/SRTMGL1_003');
var slope = ee.Terrain.slope(dem).clip(aoi).rename('slope').toFloat();
var elevation = dem.rename('elevation').clip(aoi).toFloat();

// --- B. JRC Global Surface Water ---
// Digunakan untuk: (1) fitur dist_to_river, (2) masking output gosong pasir sungai
var jrc = ee.Image('JRC/GSW1_4/GlobalSurfaceWater');
var waterOccurrence = jrc.select('occurrence').unmask(0);

// riverMask: piksel yang >= 30% dari waktu tergenang = sungai/kanal/danau
var riverMask = waterOccurrence.gt(30);

// dist_to_river (meter): jarak setiap piksel ke jaringan sungai terdekat
// Logika: ASGM selalu dekat sungai (dist rendah); kebun/sawah jauh (dist tinggi)
// Membantu RF membedakan FP pertanian yang jauh dari watercourse
// Resolusi JRC = 30m/pixel → multiply(30) untuk konversi ke meter
var distToRiver = riverMask.not()
    .fastDistanceTransform({ neighborhood: 1000, units: 'pixels', metric: 'squared_euclidean' })
    .sqrt()
    .multiply(30)
    .unmask(30000)
    .clip(aoi).rename('dist_to_river').toFloat();

// permanentWaterMask: piksel yang > 70% waktu adalah air = gosong / danau tetap
// Digunakan untuk MASKING OUTPUT, bukan fitur training
// Tujuan: menghilangkan noise prediksi di badan sungai (sandbar/gosong pasir)
// tanpa menghapus deteksi tambang di TEPIAN sungai
var permanentWaterMask = waterOccurrence.gt(70);

// --- C. Fungsi bantu: Temporal Stability (per-tahun) ---
// NDVI_stdDev: Pertanian = fluktuatif (tinggi); Tambang = stabil rendah (rendah)
// BSI_stdDev : Tambang = persistently bare/high BSI (rendah); Pertanian berubah (tinggi)
function computeTemporalFeatures(aoi, start_date, end_date) {
    var s2Col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(aoi).filterDate(start_date, end_date)
        .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 30))
        .map(function (img) {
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
    return {
        ndviStdDev: s2Col.select('NDVI').reduce(ee.Reducer.stdDev())
            .rename('NDVI_stdDev').unmask(0).clip(aoi).toFloat(),
        bsiStdDev: s2Col.select('BSI').reduce(ee.Reducer.stdDev())
            .rename('BSI_stdDev').unmask(0).clip(aoi).toFloat()
    };
}

// --- D. Fungsi bantu: Dynamic Features (per-tahun dari s2Comp) ---
// CI yang sudah ada = (B4-B3)/(B4+B3) = NDTI (tidak perlu tambah lagi)
// Hanya menambahkan JARAK ke air keruh (turbid water = kolam tailing PETI)
function computeDynamicFeatures(s2CompWithIndices, aoi) {
    var mndwiBand = s2CompWithIndices.select('MNDWI');
    var ciBand    = s2CompWithIndices.select('CI'); // CI = NDTI = (B4-B3)/(B4+B3)
    var turbidWater = mndwiBand.gt(0).and(ciBand.gt(0.1));
    return {
        distTurbidWater: turbidWater.not()
            .fastDistanceTransform({ neighborhood: 200, units: 'pixels', metric: 'squared_euclidean' })
            .sqrt()
            .multiply(10)
            .unmask(2000)
            .clip(aoi).rename('dist_turbid_water').toFloat()
    };
}

// ============================================================
// 4. DATA STACKING (51 Covariates = 45 original + 6 baru)
// ============================================================

var s2Full = getS2Clean(aoi, START_DATE, END_DATE);
var s2WithIndices = addS2IndicesComplete(s2Full);
var s2Bands = ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A'];
var s2IndicesBands = ['NDWI', 'MNDWI', 'MSWI', 'BSI', 'MSAVI', 'MBSI', 'NDSI', 'CI', 'BI', 'RI', 'NDSV', 'MMFI'];
var s2Comp = s2WithIndices.select(s2Bands.concat(s2IndicesBands));

var l8Bands = ['SR_B2', 'SR_B3', 'SR_B4', 'SR_B5', 'SR_B6'];
var l8Comp = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
    .filterBounds(aoi).filterDate(START_DATE, END_DATE)
    .map(maskL8sr)
    .map(function (img) { return img.addBands(img.select('SR_B.').multiply(0.0000275).add(-0.2), null, true) })
    .map(applyBRDF)
    .select(l8Bands)
    .median().clip(aoi).toFloat();
l8Comp = addL8Indices(l8Comp);

var s1Comp = ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(aoi).filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .map(cosineCorrection)
    .map(refinedLee)
    .median().clip(aoi).toFloat();

function convertDNtoSigma0(image) {
    var CF = -83;
    var hhSigma0 = image.select('HH').pow(2).log10().multiply(10).add(CF).rename('HH_sigma0');
    var hvSigma0 = image.select('HV').pow(2).log10().multiply(10).add(CF).rename('HV_sigma0');
    return image.addBands([hhSigma0, hvSigma0]);
}

var palsar2022 = ee.ImageCollection('JAXA/ALOS/PALSAR/YEARLY/SAR_EPOCH')
    .filterDate(YEAR + '-01-01', (parseInt(YEAR) + 1) + '-01-01')
    .map(convertDNtoSigma0)
    .median().clip(aoi).toFloat();

var rfdi = s1Comp.select('VV').subtract(s1Comp.select('VH'))
    .divide(s1Comp.select('VV').add(s1Comp.select('VH'))).rename('RFDI');
var ndi_palsar = palsar2022.select('HH_sigma0').subtract(palsar2022.select('HV_sigma0'))
    .divide(palsar2022.select('HH_sigma0').add(palsar2022.select('HV_sigma0'))).rename('NDI_PALSAR');
var dpsvi_s1 = s1Comp.select('VH').divide(s1Comp.select('VV').add(s1Comp.select('VH'))).rename('DPSVI_S1');
var radarIndices = ee.Image.cat([rfdi, ndi_palsar, dpsvi_s1]);

var textures = s1Comp.select('VV').multiply(100).toInt().glcmTexture({ size: 4 })
    .select(['VV_asm', 'VV_contrast', 'VV_var', 'VV_ent']).toFloat();

// --- Hitung fitur baru untuk tahun training ---
var temporalFeatures = computeTemporalFeatures(aoi, START_DATE, END_DATE);
var dynamicFeatures  = computeDynamicFeatures(s2Comp, aoi);

var featureStack = s2Comp
    .addBands(l8Comp)
    .addBands(s1Comp.select(['VV', 'VH']))
    .addBands(palsar2022.select(['HH_sigma0', 'HV_sigma0']))
    .addBands(radarIndices)
    .addBands(textures)
    // === 6 FITUR BARU (Anti-False Positive) ===
    .addBands(dynamicFeatures.distTurbidWater)   // jarak ke kolam air keruh/tailing
    .addBands(temporalFeatures.ndviStdDev)        // stabilitas temporal NDVI
    .addBands(temporalFeatures.bsiStdDev)         // stabilitas temporal BSI
    .addBands(slope)                              // kelerengan (SRTM)
    .addBands(elevation)                          // elevasi (SRTM)
    .addBands(distToRiver)                        // jarak ke jaringan sungai (JRC)
    // ==========================================
    .unmask(0).toFloat();

// ============================================================
// 5. Normalization
// ============================================================

print('Starting Normalization...');

var stats = featureStack.reduceRegion({
    reducer: ee.Reducer.mean().combine({
        reducer2: ee.Reducer.stdDev(),
        sharedInputs: true
    }),
    geometry: aoi,
    scale: 500,
    maxPixels: 1e13,
    tileScale: 16
});

var bandNames = featureStack.bandNames();

var normalizedImages = bandNames.map(function (b) {
    var band = featureStack.select([b]);
    var mean = ee.Number(stats.get(ee.String(b).cat('_mean')));
    var std  = ee.Number(stats.get(ee.String(b).cat('_stdDev')));
    return band.subtract(mean)
        .divide(std.max(1e-6))
        .rename([b])
        .toFloat();
});

var normalizedStack = ee.ImageCollection.fromImages(normalizedImages).toBands().rename(bandNames);

print('Total Covariates (harus ~51):', normalizedStack.bandNames().length());
print('Covariates Names:', normalizedStack.bandNames());

// ============================================================
// 6. TRAINING & EVALUATION
// ============================================================

var asgm = ee.FeatureCollection("projects/ee-faariskhairrudin-483802/assets/asgm_jambi_fixed")
    .map(function (f) { return f.set('label', 1) });

var nonAsgm = ee.FeatureCollection("projects/asgm-484112/assets/nonAsgm_Jambi_ALL")
    .map(function (f) { return f.set('label', 0) });

var withRandom = asgm.merge(nonAsgm).randomColumn('random', 123);
var trainingPolys = withRandom.filter(ee.Filter.lte('random', 0.7));
var testingPolys = withRandom.filter(ee.Filter.gt('random', 0.7));

var trainSamples = normalizedStack.sampleRegions({
    collection: trainingPolys, properties: ['label'], scale: 10, tileScale: 16, geometries: false
});

var testSamples = normalizedStack.sampleRegions({
    collection: testingPolys, properties: ['label'], scale: 10, tileScale: 16, geometries: false
});

print('=== RINGKASAN DATASET ===');
print('Total Seluruh Poligon:', withRandom.size());
print('--- Subset TRAINING (70%) ---');
print('Total Poligon Training:', trainingPolys.size());
print('ASGM (1) di Training:', trainingPolys.filter(ee.Filter.eq('label', 1)).size());
print('Non-ASGM (0) di Training:', trainingPolys.filter(ee.Filter.eq('label', 0)).size());
print('Total Piksel Training:', trainSamples.size());
print('--- Subset VALIDASI/TEST (30%) ---');
print('Total Poligon Validasi:', testingPolys.size());
print('ASGM (1) di Validasi:', testingPolys.filter(ee.Filter.eq('label', 1)).size());
print('Non-ASGM (0) di Validasi:', testingPolys.filter(ee.Filter.eq('label', 0)).size());
print('Total Piksel Validasi:', testSamples.size());
print('==========================');

var rfClassifier = ee.Classifier.smileRandomForest({
    numberOfTrees: 90,
    bagFraction: 0.8,
    seed: 42
});

var classifier = rfClassifier.train({
    features: trainSamples,
    classProperty: 'label',
    inputProperties: normalizedStack.bandNames()
});

var classified = normalizedStack.classify(classifier);

var confusionMatrix = testSamples.classify(classifier).errorMatrix('label', 'classification');
print('Overall Accuracy :', confusionMatrix.accuracy());
print('Confusion Matrix:', confusionMatrix);
print('F1-Score ASGM:', ee.Number(2).multiply(confusionMatrix.consumersAccuracy().get([0, 1]))
    .multiply(confusionMatrix.producersAccuracy().get([1, 0]))
    .divide(confusionMatrix.consumersAccuracy().get([0, 1]).add(confusionMatrix.producersAccuracy().get([1, 0]))));

// --- Feature Importance ---
// Menunjukkan seberapa besar kontribusi setiap band dalam keputusan model RF
// Band dengan nilai tinggi = sangat krusial; bandingkan fitur baru vs lama
print('=== FEATURE IMPORTANCE (urut nilai importance) ===');
print('Importance per band:', classifier.explain().get('importance'));

Map.addLayer(s2Comp, { bands: ['B4', 'B3', 'B2'], min: 0, max: 3000 }, 'Sentinel-2 RGB (Original)');

// ============================================================
// 7. EXPORT DATA FOR PYTHON
// ============================================================

var bandsToExport = normalizedStack.bandNames();
var exportCols = bandsToExport.add('label');

Export.table.toDrive({
    collection: trainSamples.select(exportCols),
    description: 'Training_normalized_Jambi_ALL',
    fileFormat: 'CSV',
    folder: 'ASGM'
});

Export.table.toDrive({
    collection: testSamples.select(exportCols),
    description: 'Validation_normalized_Jambi_ALL',
    fileFormat: 'CSV',
    folder: 'ASGM'
});

// ============================================================
// 8. TIME SERIES PREDICTION (2019-2025)
// ============================================================

var yearColors = {
    '2019': '00FFFF', // Cyan
    '2022': 'FF0000', // Red
    '2023': 'FFA500', // Orange
    '2024': 'FFFF00', // Yellow
    '2025': 'FF00FF'  // Magenta
};

// var yearsToCheck = ['2025', '2024', '2023', '2022'];
var yearsToCheck = ['2019'];

yearsToCheck.forEach(function (yr) {
    var start = yr + '-04-01';
    var end   = yr + '-10-31';

    // --- 1. REPEAT DATA PREP (Sentinel-2) ---
    var s2_yr    = getS2Clean(aoi, start, end);
    var s2Comp_yr = addS2IndicesComplete(s2_yr).select(s2Bands.concat(s2IndicesBands));

    // --- 2. REPEAT DATA PREP (Landsat-8) ---
    var l8Comp_yr = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
        .filterBounds(aoi).filterDate(start, end).map(maskL8sr)
        .map(function (img) { return img.addBands(img.select('SR_B.').multiply(0.0000275).add(-0.2), null, true) })
        .map(applyBRDF).select(l8Bands).median().clip(aoi).toFloat();
    l8Comp_yr = addL8Indices(l8Comp_yr);

    // --- 3. REPEAT DATA PREP (Sentinel-1) ---
    var s1Comp_yr = ee.ImageCollection('COPERNICUS/S1_GRD')
        .filterBounds(aoi).filterDate(start, end).filter(ee.Filter.eq('instrumentMode', 'IW'))
        .map(cosineCorrection).map(refinedLee).median().clip(aoi).toFloat();

    // --- 4. REPEAT DATA PREP (PALSAR) ---
    var palsarCol   = ee.ImageCollection('JAXA/ALOS/PALSAR/YEARLY/SAR_EPOCH')
        .filterDate(yr + '-01-01', yr + '-12-31');
    var palsarCount = palsarCol.size();

    print('PALSAR ' + yr + ' image count:', palsarCount);
    print('PALSAR ' + yr + ' status:', ee.Algorithms.If(
        palsarCount.gt(0),
        'OK - using ' + yr + ' PALSAR',
        'WARNING - no ' + yr + ' PALSAR data, FALLING BACK TO 2022'
    ));

    var palsarRaw = ee.Image(ee.Algorithms.If(
        palsarCount.gt(0),
        palsarCol.median().clip(aoi),
        ee.ImageCollection('JAXA/ALOS/PALSAR/YEARLY/SAR_EPOCH')
            .filterDate('2022-01-01', '2022-12-31').median().clip(aoi)
    ));
    var palsar_yr = convertDNtoSigma0(palsarRaw).toFloat();

    // --- 5. REPEAT INDICES & TEXTURES ---
    var rfdi_yr      = s1Comp_yr.select('VV').subtract(s1Comp_yr.select('VH'))
        .divide(s1Comp_yr.select('VV').add(s1Comp_yr.select('VH'))).rename('RFDI');
    var ndi_palsar_yr = palsar_yr.select('HH_sigma0').subtract(palsar_yr.select('HV_sigma0'))
        .divide(palsar_yr.select('HH_sigma0').add(palsar_yr.select('HV_sigma0'))).rename('NDI_PALSAR');
    var dpsvi_s1_yr  = s1Comp_yr.select('VH').divide(s1Comp_yr.select('VV').add(s1Comp_yr.select('VH'))).rename('DPSVI_S1');
    var radarIndices_yr = ee.Image.cat([rfdi_yr, ndi_palsar_yr, dpsvi_s1_yr]);

    var textures_yr = s1Comp_yr.select('VV').multiply(100).toInt().glcmTexture({ size: 4 })
        .select(['VV_asm', 'VV_contrast', 'VV_var', 'VV_ent']).toFloat();

    // --- 6. HITUNG FITUR BARU (per-tahun) ---
    var temporalFeatures_yr = computeTemporalFeatures(aoi, start, end);
    var dynamicFeatures_yr  = computeDynamicFeatures(s2Comp_yr, aoi);
    // slope, elevation, distToRiver, permanentWaterMask = STATIK → langsung pakai dari atas

    // --- 7. STACK & NORMALIZE ---
    var rawStack_yr = s2Comp_yr
        .addBands(l8Comp_yr)
        .addBands(s1Comp_yr.select(['VV', 'VH']))
        .addBands(palsar_yr.select(['HH_sigma0', 'HV_sigma0']))
        .addBands(radarIndices_yr)
        .addBands(textures_yr)
        // === FITUR BARU — urutan HARUS identik dengan featureStack training ===
        .addBands(dynamicFeatures_yr.distTurbidWater)
        .addBands(temporalFeatures_yr.ndviStdDev)
        .addBands(temporalFeatures_yr.bsiStdDev)
        .addBands(slope)        // statik
        .addBands(elevation)    // statik
        .addBands(distToRiver)  // statik
        // ===================================================================
        .unmask(0).toFloat();

    var standardizedList_yr = bandNames.map(function (b) {
        var band = rawStack_yr.select([b]);
        var mean = ee.Number(stats.get(ee.String(b).cat('_mean')));
        var std  = ee.Number(stats.get(ee.String(b).cat('_stdDev')));
        return band.subtract(mean)
            .divide(std.max(1e-6))
            .rename([b])
            .toFloat();
    });

    var finalStack_yr = ee.ImageCollection
        .fromImages(standardizedList_yr)
        .toBands()
        .rename(bandNames);

    // --- 8. PREDICT & APPLY JRC PERMANENT WATER MASK ---
    var classified_raw_yr = finalStack_yr.classify(classifier);

    // Mask permanent water bodies: gosong pasir, sandbar, danau tetap
    // Menghilangkan noise prediksi di badan sungai TANPA menyentuh tepian sungai
    // (piksel tambang di tepi sungai ≠ piksel yang selalu tergenang air)
    var classified_yr = classified_raw_yr.where(permanentWaterMask, 0);

    var layerColor = yearColors[yr];

    Map.addLayer(
        classified_yr.updateMask(classified_yr.eq(1)),
        { palette: [layerColor] },
        'Prediksi PETI ' + yr + ' (normalized)',
        false
    );

    Export.image.toAsset({
        image: classified_yr.select('classification').rename('asgm').toByte(),
        description: 'ASGM_Classification_' + yr + '_Jambi_FIX',
        assetId: 'projects/asgm-484112/assets/ASGM_Classification_' + yr + 'Jambi_FIX',
        region: aoi,
        scale: 10,
        maxPixels: 1e13
    });
});

print('Processing Layers... Red=2022, Orange=2023, Yellow=2024, Magenta=2025');

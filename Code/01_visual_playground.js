// Jambi
var adm1 = ee.FeatureCollection('FAO/GAUL/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME', 'Indonesia'))
    .filter(ee.Filter.eq('ADM1_NAME', 'Jambi'));

var aoi = adm1.geometry();
Map.centerObject(aoi, 8);
Map.addLayer(adm1.style({ color: 'yellow', fillColor: '00000000' }), {}, 'ADM1 Jambi');

// Periode musim kemarau 2022
var START_DATE = '2022-04-01';
var END_DATE = '2022-10-31';

/**** Sentinel-2 SR + s2cloudless masking ****/
var S2_SR = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var S2_PROB = ee.ImageCollection('COPERNICUS/S2_CLOUD_PROBABILITY');

var CLOUD_PROB_THRESH = 60;   // %
var NIR_DARK_THRESH = 0.15;
var CLD_PRJ_DIST_KM = 1.0;  // km
var BUFFER_M = 50;   // meter

function addCloudProbability(img) {
    var prob = ee.Image(
        S2_PROB.filter(ee.Filter.eq('system:index', img.get('system:index'))).first()
    );
    return img.addBands(prob.rename('cloud_prob'));
}

function maskS2CloudShadow(img) {
    var cloudProb = img.select('cloud_prob');
    var isCloud = cloudProb.gt(CLOUD_PROB_THRESH);

    var nir = img.select('B8').divide(10000);
    var isDark = nir.lt(NIR_DARK_THRESH);

    var shadowAzimuth = ee.Number(90).subtract(ee.Number(img.get('MEAN_SOLAR_AZIMUTH_ANGLE')));

    // maxDistance harus dalam piksel (dan <512)
    var maxDistPx = ee.Number(CLD_PRJ_DIST_KM).multiply(10).toInt(); // 1km -> 10px @100m (sesuai tutorial)

    var cldProj = isCloud
        .directionalDistanceTransform(shadowAzimuth, maxDistPx)
        .reproject({ crs: img.select(0).projection(), scale: 100 })
        .select('distance')
        .mask();

    var isShadow = cldProj.and(isDark);
    var mask = isCloud.or(isShadow).not();

    // Bersihkan patch kecil + dilate (pakai 20m seperti tutorial)
    mask = mask
        .focalMin(2)
        .focalMax(ee.Number(BUFFER_M).multiply(2).divide(20))
        .reproject({ crs: img.select(0).projection(), scale: 20 });

    return img.updateMask(mask);
}

// Tambahkan B11 dan B12 ke list bandsS2
var bandsS2 = ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A', 'B11', 'B12'];

var s2 = S2_SR
    .filterBounds(aoi)
    .filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 40))
    .map(addCloudProbability)
    .map(maskS2CloudShadow)
    .select(bandsS2);

var s2Comp = s2.median().clip(aoi);

/**** Landsat-8 C02 T1 L2: scaling reflectance ****/
function scaleL8SR(img) {
    var optical = img.select('SR_B.').multiply(0.0000275).add(-0.2);
    return img.addBands(optical, null, true);
}

// TAMBAHKAN SR_B6 (SWIR1) dan SR_B7 (SWIR2)
var bandsL8 = ['SR_B2', 'SR_B3', 'SR_B4', 'SR_B5', 'SR_B6', 'SR_B7'];

var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
    .filterBounds(aoi)
    .filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.lt('CLOUD_COVER', 40))
    .map(scaleL8SR)
    .select(bandsL8);

var l8Comp = l8.median().clip(aoi);
var ndviL8 = l8Comp.normalizedDifference(['SR_B5', 'SR_B4']).rename('NDVI_L8');

/**** Sentinel-1 (tanpa Lee filter untuk contoh minimal) ****/
var s1 = ee.ImageCollection('COPERNICUS/S1_GRD')
    .filterBounds(aoi)
    .filterDate(START_DATE, END_DATE)
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH'))
    .select(['VV', 'VH']);

var s1Comp = s1.median().clip(aoi);

var vv = s1Comp.select('VV');
var vh = s1Comp.select('VH');
var ratioVVmVH = vv.subtract(vh).rename('VV_minus_VH');

// ====== ALOS/PALSAR(-2) yearly mosaic (ver. 2.5.0) untuk 2022 ======
var palsar2022 = ee.ImageCollection('JAXA/ALOS/PALSAR/YEARLY/SAR_EPOCH')
    .filterBounds(aoi)
    .filterDate('2022-01-01', '2023-01-01')
    .mosaic()
    .clip(aoi);  // Dataset 2015-2024, band HH/HV, 25 m

// Konversi DN -> gamma0 (dB): 10*log10(DN^2) - 83.0
function palsarDnToDb(img) {
    var hhDb = img.select('HH').pow(2).log10().multiply(10).subtract(83.0).rename('PALSAR_HH_dB');
    var hvDb = img.select('HV').pow(2).log10().multiply(10).subtract(83.0).rename('PALSAR_HV_dB');
    return ee.Image.cat([hhDb, hvDb]);
}

var palsarDb2022 = palsarDnToDb(palsar2022);

// Tambahin ke layer
Map.addLayer(palsarDb2022.select('PALSAR_HH_dB'),
    { min: -25, max: 0 }, 'PALSAR HH (dB)');
Map.addLayer(palsarDb2022.select('PALSAR_HV_dB'),
    { min: -30, max: -5 }, 'PALSAR HV (dB)');


// =========================================
// FUNGSI INDEKS TAMBAHAN SESUAI PAPER (Table 1)
// =========================================

// 1. Indeks Multispektral (Sentinel-2)
function addSpectralIndices(img) {
    // Definisi Band Sentinel-2
    var blue = img.select('B2');
    var green = img.select('B3');
    var red = img.select('B4');
    var nir = img.select('B8');
    var swir1 = img.select('B11');
    var swir2 = img.select('B12'); // Diperlukan untuk indeks tambang tertentu

    // --- A. BARE SOIL INDEX (BSI) ---
    // Paper Ref [2]: Identification of bare soil areas/mining open pit
    // Rumus umum: ((SWIR1 + Red) - (NIR + Blue)) / ((SWIR1 + Red) + (NIR + Blue))
    var bsi = swir1.add(red).subtract(nir.add(blue))
        .divide(swir1.add(red).add(nir.add(blue)))
        .rename('BSI');

    // --- B. NORMALIZED DIFFERENCE SOIL INDEX (NDSI) ---
    // Paper Ref [2]: Enhance contrast between vegetation and mining
    // Rumus: (SWIR1 - NIR) / (SWIR1 + NIR) (Mirip NDBI tapi konteks tanah)
    var ndsi = img.normalizedDifference(['B11', 'B8']).rename('NDSI');

    // --- C. MODIFIED SOIL ADJUSTED VEGETATION INDEX (MSAVI) ---
    // Paper Ref [2]: Enhance contrast between vegetation and mining
    // Rumus: (2 * NIR + 1 - sqrt((2 * NIR + 1)^2 - 8 * (NIR - Red))) / 2
    var msavi = nir.multiply(2).add(1)
        .subtract(nir.multiply(2).add(1).pow(2).subtract(nir.subtract(red).multiply(8)).sqrt())
        .divide(2)
        .rename('MSAVI');

    // --- D. MINE SOLID WASTE INDEX (MSWI) ---
    // Paper Ref [1]: Highlight solid waste (tailings).
    // Rumus (Gao et al): (SWIR2 - NIR) / (SWIR2 + NIR) *Contoh pendekatan umum
    var mswi = img.normalizedDifference(['B12', 'B8']).rename('MSWI');

    return img.addBands([bsi, ndsi, msavi, mswi]);
}

// 2. Indeks Radar (PALSAR & Sentinel-1)
function addRadarIndices(imgPalsar, imgS1) {
    // --- E. RADAR FOREST DEGRADATION INDEX (RFDI) ---
    // Paper Ref [4, 5]: Detection of small-scale deforestation/mining
    // Biasanya dikalkulasi dari data PALSAR (L-Band)
    // Rumus: (HH - HV) / (HH + HV).
    // Karena data Anda sudah dalam dB, kita perlu convert balik ke power atau pakai selisih dB normal.
    // RFDI pada PALSAR (Power):

    var hh = imgPalsar.select('HH'); // Masih Raw DN atau Power sebelum log10 lebih baik,
    // tapi jika input sudah dB, gunakan ekspresi matematika dB.
    // Asumsi: Kita hitung manual dari PALSAR Mosaic (Select HH HV raw/linear if possible)
    // Di kode Anda, Anda punya 'palsarDnToDb'.
    // Kita buat RFDI dari PALSAR Linear (bukan dB) untuk akurasi rumus standar.

    // Karena variabel 'palsar2022' di kode Anda masih DN (sebelum fungsi conversion),
    // lebih baik hitung RFDI dari situ:

    var hh_raw = palsar2022.select('HH');
    var hv_raw = palsar2022.select('HV');
    var rfdi = hh_raw.subtract(hv_raw).divide(hh_raw.add(hv_raw)).rename('RFDI');

    return rfdi;
}


// Aplikasikan fungsi indeks ke Sentinel-2 Composite
s2Comp = addSpectralIndices(s2Comp);

// Hitung RFDI dari PALSAR (menggunakan variable palsar2022 yg masih DN/Raw)
var rfdi = palsar2022.select('HH').subtract(palsar2022.select('HV'))
    .divide(palsar2022.select('HH').add(palsar2022.select('HV')))
    .rename('RFDI');

/**** Feature Stack Update ****/
// Pastikan semua band yang masuk ke sini sesuai dengan Paper
var featureStack = s2Comp
    .select(['B.*', 'NDVI_S2', 'NDWI_S2', 'BSI', 'NDSI', 'MSAVI', 'MSWI']) // Masukkan indeks baru
    .addBands(l8Comp) // Landsat 8
    .addBands([ndviL8])
    .addBands(s1Comp) // Sentinel 1 VV VH
    .addBands([ratioVVmVH]) // Sentinel 1 Ratio
    .addBands(palsarDb2022) // PALSAR dB
    .addBands(rfdi); // PALSAR RFDI

print('Feature stack bands:', featureStack.bandNames());

Map.addLayer(s2Comp, { bands: ['B4', 'B3', 'B2'], min: 0, max: 3000 }, 'S2 RGB (masked)');
// Map.addLayer(ndviS2, {min:-0.2, max:0.8, palette:['brown','yellow','green']}, 'NDVI S2');

print(featureStack);

// // Gabung semua point yang di mark
// var samples = Sungai.merge(TandusTambang).merge(Hutan);

// // Sample image di lokasi point -> menghasilkan tabel training berisi band-band
// var training = featureStack.sampleRegions({
//   collection: samples,
//   properties: ['Class'],   // pastikan namanya sama persis: 'Class'
//   scale: 10,
//   geometries: true
// }); // sampleRegions menambahkan band jadi properti feature

// // buang baris yang null (misal kena mask cloud/shadow)
// training = training.filter(ee.Filter.notNull(s2Comp.bandNames()));

// // split TRAIN/TEST dari 'training' (bukan dari 'samples')
// training = training.randomColumn('rand');
// var train = training.filter(ee.Filter.lte('rand', 0.8));
// var test  = training.filter(ee.Filter.gt('rand', 0.8));

// // Train RF pakai feature table yang sudah punya band properties
// var rf = ee.Classifier.smileRandomForest({
//   numberOfTrees: 100,
//   bagFraction: 0.6,
//   seed: 42
// }).train({
//   features: train,
//   classProperty: 'Class',
//   inputProperties: featureStack.bandNames()
// }); // setiap feature wajib punya semua inputProperties

// // Validasi
// var testClassified = test.classify(rf);
// var cm = testClassified.errorMatrix('Class', 'classification');
// print('Confusion matrix:', cm);
// print('Overall accuracy:', cm.accuracy());

// // Klasifikasi map Jambi
// var classified = featureStack.classify(rf).clip(aoi);
// Map.addLayer(classified, {min: 0, max: 2, palette: ['0000ff','ffcc00','00ff00']}, 'RF classified');

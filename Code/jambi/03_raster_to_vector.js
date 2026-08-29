// ============================================================
// 03_raster_to_vector.js
// Konversi raster klasifikasi → vektor poligon ASGM (SEMUA TAHUN)
//
// PENYEMPURNAAN BARU (Dual Water Masking 10m):
//   1. Menggabungkan JRC Global Surface Water (> 70%) + ESA WorldCover (Kelas 80: Permanent Water)
//      → 100% Membersihkan badan sungai utama dan gosong pasir pada resolusi 10m.
//   2. Full Loop Otomatis untuk tahun 2019, 2022, 2023, 2024, 2025.
//   3. Menghitung Shape Metrics per poligon (area_ha, perimeter_m, compactness, peri_ha_ratio).
//   4. Export otomatis ke GEE Asset untuk setiap tahun.
// ============================================================

// ============================================================
// 1. KONFIGURASI ASSET RASTER
// ============================================================

var ASSETS = {
    '2019': 'users/faarisnew/ASGM_Classification_2019Jambi_FIX',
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

Map.centerObject(aoi, 8);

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
    { palette: ['0000FF'] }, 'Dual Permanent Water Mask (JRC + ESA 80)', false);

// ============================================================
// 3. PALET WARNA VISUALISASI PER TAHUN
// ============================================================

var yearColors = {
    '2019': '00FFFF', // Cyan
    '2022': 'FF0000', // Red
    '2023': 'FFA500', // Orange
    '2024': 'FFFF00', // Yellow
    '2025': 'FF00FF'  // Magenta
};

var years = ['2019', '2022', '2023', '2024', '2025'];

// ============================================================
// 4. LOOPING PROSES VEKTORISASI & EXPORT KE ASSET
// ============================================================

years.forEach(function (yearStr) {
    var assetPath = ASSETS[yearStr];
    var rawClass = ee.Image(assetPath).select(0);

    // A. Masking Badan Air Permanen (JRC + ESA 80)
    var maskedClass = rawClass.where(permanentWaterMask, 0);
    var asgmMask = maskedClass.eq(1).selfMask();

    // B. Tambahkan layer visualisasi di Peta
    Map.addLayer(asgmMask,
        { palette: [yearColors[yearStr]] },
        'Prediksi Vektor ' + yearStr + ' (Masked)',
        yearStr === '2024' // Default tampilkan 2024 saja di peta
    );

    // C. Konversi Raster ke Vektor (Poligon)
    var vectors = asgmMask.reduceToVectors({
        geometry: aoi,
        crs: asgmMask.projection(),
        scale: SCALE_ANALYSIS,
        geometryType: 'polygon',
        eightConnected: true,
        labelProperty: 'class',
        reducer: ee.Reducer.countEvery(),
        maxPixels: 1e13,
        tileScale: 16
    });

    // D. Hitung Luas, Keliling & Shape Metrics per Poligon
    var vectorsWithArea = vectors.map(function (feature) {
        var geom = feature.geometry();
        var areaM2 = geom.area(1);
        var perimeterM = geom.perimeter(1);
        var areaHa = areaM2.divide(10000);
        var compactness = areaM2.multiply(4 * Math.PI).divide(perimeterM.pow(2));
        var periHaRatio = perimeterM.divide(areaHa.max(0.01));

        return feature.set({
            'area_ha': areaHa,
            'perimeter_m': perimeterM,
            'compactness': compactness,
            'peri_ha_ratio': periHaRatio,
            'year': yearStr,
            'model_ver': '45feat_dual_watermask_jrc_esa'
        });
    });

    // E. Export Vektor ke GEE Asset
    Export.table.toAsset({
        collection: vectorsWithArea,
        description: 'Vektor_ASGM_Jambi_' + yearStr + '_WaterMask',
        assetId: 'projects/asgm-506619/assets/ASGM_Jambi_' + yearStr + '_Vectors_WaterMask'
    });

    print('Task siap untuk tahun ' + yearStr + ' → Cek tab Tasks!');
});

print('============================================================');
print('Dual Water Masking (JRC + ESA 80) siap untuk 5 tahun!');
print('Buka tab "Tasks" di panel kanan atas, lalu klik "Run" pada task yang ingin diekspor.');
print('============================================================');

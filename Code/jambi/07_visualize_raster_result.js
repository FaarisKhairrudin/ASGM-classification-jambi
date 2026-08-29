// ============================================================
// VISUALISASI HASIL RASTER PREDIKSI ASGM UNTUK PENGECEKAN
// ============================================================

// 1. Definisikan path ke asset hasil raster Anda
var rasterPath = 'users/faarisnew/ASGM_Classification_2019Jambi_FIX';
var year = 2019; // Sesuaikan dengan tahun yang diprediksi

// 2. Load asset raster hasil klasifikasi
var asgmRaster = ee.Image(rasterPath);

// Kita asumsikan kelas ASGM bernilai 1 (sesuai standar script sebelumnya).
// Gunakan selfMask agar kelas 0 (non-ASGM) menjadi transparan.
var asgmMasked = asgmRaster.select(0).eq(1).selfMask();

// 3. Tambahkan citra satelit (Sentinel-2) sebagai background/konteks
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(asgmRaster.geometry())
    .filterDate(year + '-01-01', year + '-12-31')
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
    .median();

var visParamsS2 = {
    bands: ['B4', 'B3', 'B2'], // True Color (RGB)
    min: 0,
    max: 3000,
    gamma: 1.4
};

// 4. Atur tampilan Peta
// Opsional: set default map ke satelit
Map.setOptions('SATELLITE');
// Fokuskan peta ke area hasil klasifikasi (otomatis menyesuaikan)
Map.centerObject(asgmRaster, 10);

// 5. Tampilkan layer ke Peta
Map.addLayer(s2, visParamsS2, 'Sentinel-2 RGB ' + year, false); // Citra S2 (default sembunyi/false)
Map.addLayer(asgmMasked, { palette: ['red'] }, 'ASGM Prediction (Merah)', true); // Hasil Prediksi

// 6. Cetak informasi ke Console
print('✅ Memuat hasil prediksi dari:', rasterPath);
print('🔍 Tips Pengecekan:');
print('1. Zoom ke area berwarna merah.');
print('2. Nyalakan/matikan layer Sentinel-2 atau gunakan satelit bawaan Google Maps untuk melihat apakah titik merah tersebut benar-benar area tambang terbuka/di pinggir sungai, bukan perumahan atau awan.');

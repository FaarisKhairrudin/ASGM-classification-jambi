# Dokumentasi Pipeline GEE (Pendeteksi PETI - Jambi)

Repositori ini memuat urutan _script_ Google Earth Engine (GEE) yang telah distandardisasi dan dirapikan untuk melakukan permodelan, analisis, hingga penyiapan data polygon _Pertambangan Emas Tanpa Izin (PETI)_ untuk kawasan **Jambi**. 

Penomoran file telah diurutkan berdasarkan alur kerja (pipeline) yang logis, dari tahap eksperimen/persiapan hingga tahap akhir ekspor ke Google Drive.

---

## Urutan Eksekusi & Penjelasan Script

### `01_visual_playground.js` (Eksperimen & Visualisasi)
- **Fungsi:** Script ini adalah _playground_ untuk melakukan eksperimen visualisasi. Mengumpulkan citra komposit (Sentinel-2, Landsat-8, Sentinel-1, ALOS PALSAR) dan melakukan kalkulasi indeks spesifik (BSI, NDSI, MSAVI, MSWI, RFDI) secara individual.
- **Tujuan:** Digunakan untuk memvalidasi algoritma secara kasat mata, mencari kombinasi band/indeks terbaik, dan memastikan filter awan berfungsi dengan baik sebelum masuk ke permodelan utama.

### `02_modelling_predict.js` (Permodelan RF & Prediksi Raster)
- **Fungsi:** Merupakan **otak utama** dari pipeline. Menyiapkan tumpukan 45 kovariat (_feature stack_) dari berbagai satelit, melatih model _Random Forest_ (RF) dengan 90 pohon, dan melakukan uji akurasi.
- **Tujuan:** Memprediksi probabilitas sebaran tambang PETI di Jambi (2022-2025). 
- **Output:** Menghasilkan citra klasifikasi berformat **Raster** yang secara otomatis diekspor dan disimpan ke GEE Asset (contoh: `ASGM_Classification_[Tahun]_Jambi_FIX`).

### `03_raster_to_vector.js` (Konversi Raster ke Vektor)
- **Fungsi:** Memanggil asset **Raster** yang dihasilkan oleh Script `02`, lalu melakukan algoritma _reduceToVectors_ untuk mengelompokkan piksel-piksel berdekatan menjadi bentuk poligon (vektor).
- **Tujuan:** Menghitung luasan per blok (dalam Hektar) sehingga tambang dapat dikategorikan menjadi skala *Small*, *Medium*, atau *Large*.
- **Output:** Menghasilkan _FeatureCollection_ (Vektor) yang disimpan kembali ke dalam GEE Asset Anda (contoh: `ASGM_Jambi_[Tahun]_Vectors`).

### `04_export_clean_vector.js` (Pembersihan & Ekspor untuk Dashboard)
- **Fungsi:** Memanggil asset **Vektor** yang dihasilkan Script `03`. Script ini membuang polygon berukuran sangat kecil (_noise_) di bawah 0.5 Hektar, lalu mengekspor hasil akhirnya yang sudah "bersih".
- **Tujuan:** Mempersiapkan data yang optimal dan ringan untuk di-load ke *Web Dashboard* atau diolah di QGIS.
- **Output:** File `Shapefile` (SHP) yang diekspor langsung ke **Google Drive** (Folder: `ASGM_Jambi_QGIS_v2`).

### `05_ui_analysis_prediction.js` (Analisis UI / Luasan Dinamis)
- **Fungsi:** Script opsional untuk keperluan analisis visual di editor GEE. Memuat baik citra Raster maupun hasil Vektor secara bersamaan.
- **Tujuan:** Melakukan penghitungan dinamis (*pixel count* vs *cluster count*) dan mewarnai peta dengan indikator mencolok (Merah = Large, Oranye = Medium, Hijau = Small) untuk pengecekan cepat tanpa harus mengunduh data.

### `06_generate_csv_report.js` (Rekapitulasi Luasan dalam CSV)
- **Fungsi:** Melakukan agregasi dan pengelompokan data untuk seluruh rentang kategori luas tambang di Jambi, namun hasilnya difokuskan murni dalam bentuk tabel.
- **Tujuan:** Mendapatkan ringkasan statistik (contoh: Total cluster dan Total Hektar di tahun tertentu) untuk keperluan *reporting*.
- **Output:** File tabel (CSV) yang di-ekspor langsung ke Google Drive.

---

## Catatan Tambahan untuk Validasi
Untuk keperluan validasi selanjutnya (seperti membandingkan data prediksi dengan data Excel/Batas Wilayah), disarankan untuk menggunakan **Shapefile keluaran dari langkah `04`**, karena format vektor dan batas areanya sudah bersih (*cleaned*) dan mencerminkan apa yang dipakai oleh *Web Dashboard*.

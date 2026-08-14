# 🛰️ ASGM Classification & Validation - Provinsi Jambi

Repository ini berisi skrip pemrosesan Google Earth Engine (GEE), skrip validasi spasial berbasis Python, serta dataset pendukung untuk klasifikasi dan validasi lokasi Pertambangan Emas Skala Kecil (ASGM / PETI) di Provinsi Jambi (fokus Kabupaten Tebo dan Kabupaten Bungo).

---

## 📁 Struktur Repositori & Fungsi File

### 1. 🟢 Google Earth Engine Scripts (`Code/`)
Kumpulan skrip JavaScript untuk dijalankan di Google Earth Engine Code Editor:

- **`Code/01_visual_playground.js`**: Skrip eksplorasi visual komposit citra Sentinel-2 / Landsat-8 dan indeks spektral (NDVI, NDWI, mNDWI, BSI).
- **`Code/02_modelling_predict.js`**: Skrip klasifikasi Machine Learning (Random Forest) untuk memprediksi lokasi ASGM/PETI di Provinsi Jambi.
- **`Code/03_raster_to_vector.js`**: Konversi hasil raster klasifikasi ASGM menjadi poligon vektor (Shapefile/Asset).
- **`Code/04_export_clean_vector.js`**: Pembersihan poligon ASGM (filtering luasan minimum 0.5 Ha) dan ekspor vektor akhir ke Google Drive / GEE Asset.
- **`Code/05_ui_analysis_prediction.js`**: Antarmuka pengguna (UI Dashboard) interaktif di GEE untuk analisis sebaran dan perubahan area ASGM.
- **`Code/06_generate_csv_report.js`**: Skrip otomatisasi rekapitulasi statistik luasan ASGM per wilayah ke format CSV.
- **`Code/DOKUMENTASI.md`**: Dokumentasi alur kerja dan penjelasan teknis setiap skrip GEE.

---

### 2. 🐍 Python Processing & Validation Scripts (`Data/`)
Skrip Python 3.x (berbasis `GeoPandas`, `Matplotlib`, `Pandas`, dan `OpenPyXL`) untuk pengolahan & validasi spasial lokal:

- **`Data/validate_asgm.py`**: Skrip validasi tumpang susun spasial (*Spatial Overlay*) antara poligon prediksi ASGM 2022 dengan data survei lapangan `DATA PETI.xlsx` per desa.
- **`Data/generate_village_maps_v2.py`**: Skrip untuk mendownload basemap satelit historis **Esri Wayback (2022)** dan meng-generate gambar peta resolusi tinggi (PNG) per desa lengkap dengan garis batas desa dan poligon PETI terdeteksi.
- **`Data/build_excel_tanpa_luas.py`**: Skrip untuk membuat laporan Excel validasi v1 (mengikuti format tabel survei asli + kolom jumlah cluster terdeteksi).
- **`Data/build_excel_dengan_luas.py`**: Skrip untuk membuat laporan Excel validasi v2 (format asli + kolom jumlah cluster + estimasi total luas Ha).

---

### 3. 📊 Dataset & Hasil Validasi (`Data/`)

- **`Data/DATA PETI.xlsx`**: Data survei lapangan awal mengenai titik/lokasi aktivitas PETI di Kabupaten Tebo dan Bungo.
- **`Data/DATA_PETI_Prediksi_v1_tanpa_luas.xlsx`**: Laporan Excel validasi v1.
- **`Data/DATA_PETI_Prediksi_v2_dengan_luas.xlsx`**: Laporan Excel validasi v2.
- **`Data/Hasil_Validasi_PETI_Per_Desa.xlsx`**: Tabel rekapitulasi matriks validasi (TP, FP, FN, TN) per desa.
- **`Data/Batas Wilayah/Batas_Desa_Tebo_Bungo.geojson`**: Layer vektor poligon batas desa/kelurahan resmi (HDX UN OCHA) Kabupaten Tebo dan Bungo (~1 MB).
- **`Data/Batas Wilayah/Batas_Desa_Hasil_Validasi.geojson`**: Layer poligon desa yang dilengkapi atribut statistik hasil validasi.

---

## 🚀 Alur Kerja Singkat

1. **Pemodelan & Prediksi (GEE)**:
   Jalankan `Code/02_modelling_predict.js` ➔ `03` ➔ `04_export_clean_vector.js` untuk mengekspor poligon ASGM.

2. **Validasi Spasial per Desa (Python)**:
   Jalankan `python Data/validate_asgm.py` untuk mengawinkan poligon prediksi dengan data survei `DATA PETI.xlsx`.

3. **Generasi Laporan Excel**:
   Jalankan `python Data/build_excel_tanpa_luas.py` atau `python Data/build_excel_dengan_luas.py`.

4. **Visualisasi Peta Satelit per Desa**:
   Jalankan `python Data/generate_village_maps_v2.py` untuk menghasilkan peta visual satelit 2022 di folder `Data/Peta_Per_Desa_V2/`.

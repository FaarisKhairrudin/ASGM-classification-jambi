# 🛰️ ASGM Classification & Validation - Provinsi Jambi

Repository ini berisi skrip pemrosesan Google Earth Engine (GEE), skrip validasi spasial berbasis Python, serta dataset pendukung untuk klasifikasi dan validasi lokasi Pertambangan Emas Skala Kecil (ASGM / PETI) di Provinsi Jambi (fokus Kabupaten Tebo dan Kabupaten Bungo).

---

## 📁 Struktur Repositori & Penjelasan File

### 1. 🟢 Google Earth Engine Scripts (`Code/`)
Skrip JavaScript untuk dijalankan pada Google Earth Engine (GEE) Code Editor:

- **`Code/01_visual_playground.js`**: Eksplorasi visual komposit citra Sentinel-2 / Landsat-8 dan indeks spektral (NDVI, NDWI, mNDWI, BSI).
- **`Code/02_modelling_predict.js`**: Pemodelan klasifikasi Machine Learning (Random Forest) untuk memprediksi lokasi ASGM/PETI di Provinsi Jambi.
- **`Code/03_raster_to_vector.js`**: Konversi hasil raster klasifikasi ASGM menjadi poligon vektor.
- **`Code/04_export_clean_vector.js`**: Pembersihan poligon ASGM (filtering luasan minimum 0.5 Ha) dan ekspor vektor hasil klasifikasi ke Google Drive / GEE Asset.
- **`Code/05_ui_analysis_prediction.js`**: Antarmuka pengguna (UI Dashboard) interaktif di GEE untuk analisis sebaran dan perubahan area ASGM.
- **`Code/06_generate_csv_report.js`**: Otomatisasi rekapitulasi statistik luasan ASGM per wilayah ke format CSV.
- **`Code/07_visualize_raster_result.js`**: Memvisualisasikan hasil raster dan membandingkannya secara langsung dengan basemap Sentinel-2.
- **`Code/DOKUMENTASI.md`**: Panduan alur kerja dan penjelasan teknis skrip GEE.

---

### 2. 🐍 Python Validation & Map Scripts (`Data/`)
Skrip Python (`GeoPandas`, `Matplotlib`, `Pandas`, `earthengine-api`) untuk validasi dengan data survei (fokus data 2019):

- **`Data/validate_asgm_2019.py`**: Melakukan tumpang susun spasial (*Spatial Overlay*) antara poligon hasil prediksi ASGM 2019 dengan data survei lapangan `DATA PETI.xlsx` per desa untuk mendapatkan evaluasi (TP, FP, FN, TN).
- **`Data/build_excel_2019_tanpa_luas.py`**: Memasukkan hasil prediksi ke format file Excel survei asli ➔ `DATA_PETI_Prediksi_2019_v1_tanpa_luas.xlsx`.
- **`Data/build_excel_2019_dengan_luas.py`**: Memasukkan hasil prediksi beserta perhitungan agregat luasan ➔ `DATA_PETI_Prediksi_2019_v2_dengan_luas.xlsx`.
- **`Data/generate_village_maps_s2.py`**: **[FINAL]** Menghasilkan gambar peta validasi (PNG) per desa dengan format *Side-by-Side* menggunakan basemap **Sentinel-2 dari Google Earth Engine API**. Memastikan tidak ada *temporal mismatch* antara peta background dengan prediksi model AI.
- **`Data/Archive_Old_Scripts/`**: Berisi skrip-skrip iterasi lama (versi Esri Wayback, versi 2022) yang sudah tidak digunakan lagi dalam *pipeline* utama. (Diabaikan oleh git).

---

### 3. 📊 Data Survei PETI & Hasil Validasi (`Data/`)

- **`Data/DATA PETI.xlsx`**: **[Data Utama / Ground Truth]** Data survei lapangan mengenai titik/lokasi dan keberadaan aktivitas PETI di Kabupaten Tebo dan Bungo.
- **`Data/Batas Wilayah/Batas_Desa_Tebo_Bungo.geojson`**: Layer vektor poligon batas desa/kelurahan resmi.
- Data hasil validasi `.xlsx` dan `.geojson` akan otomatis di-generate ke folder ini saat skrip dijalankan.

---

## ⚙️ Prasyarat & Cara Menjalankan

> ⚠️ **PENTING: Membutuhkan SHP Prediksi Model** 
> Skrip Python validasi membutuhkan File Shapefile (SHP) Hasil Prediksi ASGM dari GEE. File ini tidak di-push ke git karena terlalu besar. Ekspor SHP dari `Code/04_export_clean_vector.js` dan letakkan di `Data/ASGM_Jambi_2019/`.

### 📌 Persiapan GEE Python API (Khusus Pembuat Peta `generate_village_maps_s2.py`):

Untuk merender basemap dari Sentinel-2 secara *on-the-fly*, Anda wajib mengaktifkan Google Earth Engine API di komputer lokal Anda:

1. **Install Library:**
   Buka terminal/Command Prompt dan ketik:
   ```bash
   pip install earthengine-api geemap requests geopandas matplotlib
   ```

2. **Otentikasi Akun Google:**
   ```bash
   earthengine authenticate
   ```
   *Klik link yang muncul, login dengan akun Google Earth Engine Anda, dan paste Token Authorization yang diberikan ke terminal.*

3. **Pastikan Project ID Sesuai:**
   Buka file `Data/generate_village_maps_s2.py` dan pastikan nama Project ID Anda benar di bagian konfigurasi:
   ```python
   GEE_PROJECT = 'ee-faariskhairrudin-483802' # Sesuaikan dengan Cloud Project ID Anda
   ```

### 🚀 Alur Eksekusi Skrip 2019:

1. **Jalankan Validasi Spasial**:
   ```bash
   python3 Data/validate_asgm_2019.py
   ```
2. **Generate Laporan Excel**:
   ```bash
   python3 Data/build_excel_2019_tanpa_luas.py
   python3 Data/build_excel_2019_dengan_luas.py
   ```
3. **Generate Gambar Peta Sentinel-2**:
   ```bash
   python3 Data/generate_village_maps_s2.py
   ```
   *Gambar PNG peta per desa akan otomatis diproses dan disimpan di folder `Data/Peta_Per_Desa_2019_S2/`.*

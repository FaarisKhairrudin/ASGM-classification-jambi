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
- **`Code/DOKUMENTASI.md`**: Panduan alur kerja dan penjelasan teknis skrip GEE.

---

### 2. 🐍 Python Validation & Map Scripts (`Data/`)
Skrip Python 3.x (`GeoPandas`, `Matplotlib`, `Pandas`, `OpenPyXL`) untuk pengolahan & validasi spasial lokal:

- **`Data/validate_asgm.py`**: Melakukan tumpang susun spasial (*Spatial Overlay*) antara poligon hasil prediksi ASGM 2022 dengan data survei lapangan `DATA PETI.xlsx` per desa.
- **`Data/generate_village_maps_v2.py`**: Mengunduh basemap satelit historis **Esri Wayback (2022)** dan menghasilkan gambar peta resolusi tinggi (PNG) per desa lengkap dengan garis batas desa dan poligon PETI terdeteksi.
- **`Data/build_excel_tanpa_luas.py`**: Menggabungkan hasil prediksi ke file Excel survei asli (`DATA PETI.xlsx`) ➔ Menghasilkan `DATA_PETI_Prediksi_v1_tanpa_luas.xlsx`.
- **`Data/build_excel_dengan_luas.py`**: Menggabungkan hasil prediksi ➔ Menghasilkan `DATA_PETI_Prediksi_v2_dengan_luas.xlsx` (termasuk kolom estimasi total luas Ha).

---

### 3. 📊 Data Survei PETI & Hasil Validasi (`Data/`)

- **`Data/DATA PETI.xlsx`**: **[Data Utama]** Data survei lapangan mengenai titik/lokasi dan keberadaan aktivitas PETI di Kabupaten Tebo dan Bungo.
- **`Data/DATA_PETI_Prediksi_v1_tanpa_luas.xlsx`**: File Excel gabungan survei + kolom jumlah cluster PETI terdeteksi 2022.
- **`Data/DATA_PETI_Prediksi_v2_dengan_luas.xlsx`**: File Excel gabungan survei + kolom jumlah cluster & total luas (Ha).
- **`Data/Hasil_Validasi_PETI_Per_Desa.xlsx`**: Rekapitulasi matriks validasi (TP, FP, FN, TN) per desa.
- **`Data/Batas Wilayah/Batas_Desa_Tebo_Bungo.geojson`**: Layer vektor poligon batas desa/kelurahan resmi (HDX UN OCHA) Kabupaten Tebo dan Bungo (~1 MB).
- **`Data/Batas Wilayah/Batas_Desa_Hasil_Validasi.geojson`**: Layer poligon desa yang dilengkapi atribut hasil validasi.

---

## ⚙️ Prasyarat & Cara Menjalankan (Versi 2022)

> ⚠️ **PENTING**: Skrip Python validasi dan pembuat peta memerlukan **File Shapefile (SHP) Hasil Prediksi ASGM 2022**. 
>
> File Shapefile ini di-generate dari skrip GEE `Code/04_export_clean_vector.js` (misalnya: `ASGM_Jambi_2022_Clean_V2.shp`). Karena ukurannya besar, file SHP tersebut di-ignore oleh git dan **perlu disediakan secara lokal** di folder komputer Anda.

### 📌 Langkah Menjalankan:

1. **Unduh/Ekspor Shapefile Prediksi 2022**:
   Jalankan skrip GEE `Code/04_export_clean_vector.js` di GEE Code Editor untuk mengekspor Shapefile ASGM 2022 ke Google Drive, lalu unduh ke folder `Data/ASGM_JAMBI_2022_V2/`.

2. **Sesuaikan Path File (Jika Berbeda)**:
   Buka skrip Python (misal `Data/validate_asgm.py` atau `Data/generate_village_maps_v2.py`), pastikan variabel path menunjuk ke lokasi Shapefile 2022 Anda:
   ```python
   asgm_path = "Data/ASGM_JAMBI_2022_V2/ASGM_Jambi_2022_Clean_V2.shp"
   ```

3. **Jalankan Validasi Spasial**:
   ```bash
   python Data/validate_asgm.py
   ```

4. **Generate Laporan Excel Gabungan `DATA PETI`**:
   ```bash
   python Data/build_excel_tanpa_luas.py
   # atau
   python Data/build_excel_dengan_luas.py
   ```

5. **Generate Gambar Peta Satelit per Desa**:
   ```bash
   python Data/generate_village_maps_v2.py
   ```
   *Gambar peta PNG resolusi tinggi akan tersimpan otomatis di folder `Data/Peta_Per_Desa_V2/`.*

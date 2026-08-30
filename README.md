# 🛰️ Spatiotemporal ASGM Classification & Multi-Source Post-Processing (Jambi & Kalimantan Tengah)

Repository ini berisi seluruh arsitektur kode pemrosesan Google Earth Engine (GEE), analisis deret waktu Python, validasi spasial lapangan, serta dokumentasi metodologi untuk pemetaan Pertambangan Emas Tanpa Izin (*Artisanal and Small-scale Gold Mining* / ASGM / PETI) di **Provinsi Jambi** dan **Provinsi Kalimantan Tengah** (periode 2019, 2022–2025).

---

## 📁 Struktur Repositori & Penjelasan Kode Lengkap

### 1. 🟢 Skrip Google Earth Engine - Provinsi Jambi (`Code/jambi/`)
Skrip JavaScript untuk dijalankan di GEE Code Editor:

* **`00_data_validation.js`**: Pengecekan ketersediaan dan integritas citra Sentinel-2 serta aset raster klasifikasi Jambi.
* **`01_visual_playground.js`**: Eksplorasi visual komposit citra Sentinel-2 / Landsat dan indeks spektral (NDVI, NDWI, mNDWI, BSI).
* **`02a_training_model.js`**: Pelatihan model Machine Learning (Random Forest) 45-fitur berbasis sampel 2022.
* **`02b_inference_predict.js`**: Inferensi dan ekspor raster prediksi multitemporal ke GEE Asset.
* **`03_raster_to_vector.js`**: Vektorisasi poligon tambang mentah dengan integrasi **Dual Permanent Water Masking (JRC > 70% + ESA Water 80)** untuk eliminasi alur sungai otomatis sebelum pembentukan vektor.
* **`04_export_clean_vector.js`**: Framework post-processing multi-sumber (OSM Roads 2024, Dynamic World, ESA) dan ekspor Shapefile (`.shp`) murni tambang bersih ($\ge 0.5\text{ Ha}$) ke Google Drive.
* **`05_ui_analysis_prediction.js`**: Antarmuka dashboard visual interaktif di GEE.
* **`06_generate_csv_report.js`**: Otomatisasi perhitungan CSV: breakdown False Positive ($\ge 0.5\text{ Ha}$) dan statistik ukuran tambang bersih (Small: $2.5\text{--}10\text{ Ha}$, Medium: $10\text{--}55\text{ Ha}$, Large: $> 55\text{ Ha}$).
* **`06b_calculate_water_fp_report.js`**: Perhitungan instan luasan noise False Positive Sungai / Badan Air Permanen (JRC > 70% + ESA 80) per tahun (2019, 2022–2025) & ekspor CSV ke Google Drive.
* **`07_visualize_raster_result.js`**: Visualisasi perbandingan raster mentah dengan basemap Sentinel-2.
* **`08_visualize_vector_flags.js`**: Peta inspeksi interaktif 10-layer di GEE dengan pewarnaan flag poligon (Tambang Asli, Palsu Jalan, Palsu Sawah, Palsu Kota).
* **`08b_visualize_slope_river_filter.js`**: Skrip uji visual khusus kelerengan lereng DEM SRTM & jarak sungai.

---

### 2. 🌲 Skrip Google Earth Engine - Kalimantan Tengah (`Code/kalteng/`)
Skrip mirror yang disesuaikan khusus untuk karakteristik DAS Kalimantan Tengah:

* **`03_raster_to_vector.js`**: Vektorisasi poligon Kalteng dengan Dual Water Masking (2019, 2022–2025).
* **`04_export_clean_vector.js`**: Ekspor Shapefile bersih Kalteng ($\ge 0.5\text{ Ha}$) dengan jaringan jalan OSM Kalteng 2024.
* **`06_generate_csv_report.js`**: Generator CSV statistik dan noise breakdown Kalteng.
* **`06b_calculate_water_fp_report.js`**: Perhitungan instan luasan noise False Positive Sungai / Badan Air Kalteng per tahun (2019, 2022–2025).
* **`08_visualize_vector_flags.js`**: Visualisator interaktif GEE untuk wilayah Kalimantan Tengah.

---

### 3. 📊 Analisis Data & Visualisasi Publikasi (`Code/jambi/Analyse/`)
* **`analyse_asgm_jambi_2022_2025.ipynb`**: Jupyter Notebook analisis tren deret waktu (2022–2025), laju pertumbuhan YoY, komposisi ukuran klaster, dan efektivitas eliminasi noise (Bahasa Inggris standar publikasi internasional, format 1-plot-per-cell).
* **`figures/`**: Berisi 6 gambar grafik resolusi tinggi (300 DPI) siap publikasi (`Plot1` s/d `Plot6`).
* **`ASGM_Jambi_Clean_Mining_Stats_2022_2025.csv`**: Data agregat luas tambang bersih per kategori ukuran.
* **`ASGM_Jambi_False_Positive_Breakdown_2022_2025.csv`**: Data rincian pembersihan false positive per sumber.

---

### 4. 📚 Dokumen Metodologi & Handoff Riset (`docs/`)
* **`METODOLOGI_POST_PROCESSING_HYBRID_ASGM_JAMBI.md`**: Dokumen metodologi lengkap 6 Bab (latar belakang kuota GEE 2026, temuan visual noise, seleksi multi-dataset, diagram pipeline, struktur file, dan ruang lingkup temporal).
* **`AGENT_HANDOFF_REPORTING.md`**: Master prompt & memori eksperimen lengkap yang siap di-copy-paste untuk agen penulis laporan/manuskrip jurnal.

---

### 5. 🐍 Skrip Validasi Ground-Truth 2019 (`Data/`)
* **`validate_asgm_2019.py`**: Uji akurasi spasial poligon prediksi baseline 2019 terhadap data koordinat resmi survei lapangan pemerintah (`Validasi_Desa_2019_NEWEST.xlsx`).
* **`generate_village_maps_s2.py`**: Generator peta side-by-side per desa berbasis GEE Python API.

---

## ⚙️ Ringkasan Aturan Multi-Source Post-Processing

| Kategori Noise | Dataset Sumber | Resolusi | Logika / Aturan Filter | Status Flag |
|---|---|:---:|---|:---:|
| **Alur Sungai & Pasir Basah** | JRC Surface Water + ESA 80 | $10\text{--}30\text{m}$ | `JRC Occurrence > 70% OR ESA WorldCover == 80` | Terpotong di Tahap 03 |
| **Jalan Raya & Bahu Jalan** | OpenStreetMap (OSM) 2024 | Vektor Presisi | Buffer $25\text{m} \land \text{Road Overlap} > 25\% \land \text{Dist River} > 80\text{m}$ | `PALSU_JALAN` |
| **Sawah Musiman Bera** | Google Dynamic World | $10\text{m}$ | Dynamic World Mode = Kelas 4 (Crops) | `PALSU_SAWAH` |
| **Area Terbangun / Kota** | ESA WorldCover 2021 | $10\text{m}$ | ESA WorldCover = Kelas 50 (Built-up) | `PALSU_KOTA` |
| **Lereng Bukit Terjal** | NASA DEM SRTM | $30\text{m}$ | `Mean Slope > 12°` *(Default: Non-Aktif / Toggle `false`)* | `PALSU_BUKIT` |
| **Tambang Emas Bersih** | — | — | Lolos dari seluruh aturan noise di atas | 🟢 **`TAMBANG_ASLI`** |

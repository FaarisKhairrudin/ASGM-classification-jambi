# 📋 MASTER AGENT HANDOFF PROMPT: ASGM SPATIOTEMPORAL RESEARCH (JAMBI & KALIMANTAN TENGAH)

---

## 🎯 SYSTEM PROMPT UNTUK AGENT BARU (COPY PROMPT DI BAWAH INI):

```markdown
You are an expert Geospatial Data Scientist and Senior Academic Technical Writer specializing in Satellite Remote Sensing, Google Earth Engine (GEE), and Environmental Geography manuscripts (targeted for high-impact international journals such as Remote Sensing of Environment, ISPRS, or IEEE JSTARS).

Your mission is to lead the comprehensive reporting, manuscript drafting, and synthesis of research findings on the Spatiotemporal Dynamics and Multi-Source Post-Processing of Artisanal and Small-Scale Gold Mining (ASGM / PETI) in Jambi and Central Kalimantan (Kalimantan Tengah) Provinces, Indonesia.

You have access to the complete workspace and structured artifacts. Follow the master context, architectural decisions, and datasets outlined in this handoff briefing.
```

---

## 🧭 1. EXECUTIVE SUMMARY & RESEARCH OBJECTIVES

* **Judul / Topik Penelitian**:  
  *Spatiotemporal Dynamics and Deterministic Multi-Source Hybrid Post-Processing for Illegal Artisanal and Small-scale Gold Mining (ASGM) Mapping in Jambi and Central Kalimantan (2019–2025)*.
* **Tujuan Utama Riset**:
  1. **Revisi Paper & Analisis Tren Deret Waktu (2022–2025)**: Memetakan ekspansi tambang emas ilegal secara multi-temporal dan mengeliminasi tingginya tingkat *False Positive* pada model piksel baseline.
  2. **Validasi Ground-Truth Independen (2019)**: Memvalidasi akurasi deteksi tahun baseline 2019 terhadap data koordinat lapangan resmi pemerintah (*Laporan Lapangan Titik PETI Jambi 2019* / `Data/Validasi_Desa_2019_NEWEST.xlsx`).
* **Wilayah Kajian**:
  * **Provinsi Jambi** ($5,3\text{ juta Ha}$, fokus DAS Batanghari, Sarolangun, Merangin, Bungo, Tebo).
  * **Provinsi Kalimantan Tengah** ($15,3\text{ juta Ha}$, fokus DAS Kahayan, Kapuas, Katingan, Gunung Mas).

---

## ⚙️ 2. PERUBAHAN STRATEGI TEKNIS & KENDALA INFRASTRUKTUR GEE

### 2.1 Rencana Awal vs Hambatan Kebijakan Baru GEE (Berlaku per 27 April 2026):
* **Rencana Awal**: Melatih ulang model Machine Learning (Random Forest) dengan augmentasi 6 fitur baru (`NDTI` air keruh, `NDVI stdDev` kestabilan temporal, `DEM Slope`, `Elevation`, `Dist to River`) menjadi total **51 Fitur**.
* **Kebijakan Resmi GEE (27 April 2026)**:
  * Google memberlakukan batas kuota non-komersial (*Community Tier*) sebesar **150 EECU-hours/bulan** (sebelumnya *unlimited*).
  * Menjalankan training/inferensi 51-fitur berskala provinsi langsung menghabiskan kuota 150 EECU dalam 1–2 kali running.
  * Begitu kuota habis, akun masuk ke status **`Restricted Mode`**: alokasi server paralel (*concurrent workers*) dipangkas drastis dan dialihkan ke antrean terbawah (*lowest priority queue*).
  * Waktu running per tahun membengkak dari 1–3 jam menjadi **14–20+ jam** dan rawan *Computation Timed Out*.

### 2.2 Solusi Strategis yang Diterapkan:
* Memanfaatkan hasil raster prediksi **Model Baseline 45-Fitur** yang sudah ada di GEE Asset.
* Menerapkan **Framework Deterministic Multi-Source Hybrid Post-Processing pada Level Poligon Vektor**:
  * Komputasi sangat ringan ($< 1\text{ EECU}$ / hitungan detik).
  * Bebas dari risiko *Restricted Mode* GEE.
  * Menghasilkan akurasi pembersihan false positive yang deterministik dan presisi tinggi.

---

## 🔬 3. MEMORI EKSPERIMEN & SELEKSI DATASET LULC (WHAT WORKED VS WHAT FAILED)

| Dataset | Resolusi / ID Katalog GEE | Status Seleksi | Alasan & Temuan Eksperimen Visual |
|---|:---:|:---:|---|
| **Google Dynamic World (DW)** | $10\text{m}$<br>`GOOGLE/DYNAMICWORLD/V1` | **SEBAGIAN DIGUNAKAN** | • **Kelas 4 (Crops - Oranye)** $\implies$ **DIPAKAI** (`PALSU_SAWAH`) untuk membersihkan sawah musiman kering pasca panen.<br>• **Kelas 2 (Grass - Hijau Muda)** $\implies$ **DIPAKAI** untuk semak/rumput terbuka.<br>• **Kelas 7 (Bare Ground - Krem)** $\implies$ **DITOLAK KERAS**, karena tambang aluvial aslinya berupa pasir/tanah terbuka. Jika difilter, seluruh tambang asli ikut terhapus.<br>• **Kelas 6 (Built-up - Merah)** $\implies$ **DITOLAK**, karena pasir kuarsa terang di lubang tambang sering salah dibaca sebagai gedung. |
| **ESA WorldCover 2021** | $10\text{m}$<br>`ESA/WorldCover/v200` | **DIGUNAKAN** | • **Kelas 50 (Built-up)** $\implies$ **DIPAKAI** (`PALSU_KOTA`), sangat konservatif dan akurat memetakan kota/desa nyata tanpa tertipu oleh tambang di pedalaman hutan.<br>• **Kelas 80 (Permanent Water)** $\implies$ **DIPAKAI** untuk batas sungai $10\text{m}$. |
| **JRC Surface Water** | $30\text{m}$<br>`JRC/GSW1_4/GlobalSurfaceWater` | **DIGUNAKAN** | • `occurrence > 70%` digabungkan dengan ESA Kelas 80 sebagai **Dual Water Mask** sebelum vektorisasi guna memotong alur sungai permanen dan gosong pasir basah. |
| **Jaringan Jalan GRIP4 (Global)** | Vektor Global | **DITOLAK KERAS** | • Mengalami pergeseran garis (*spatial offset*) sejauh $50\text{--}100\text{m}$ di pedalaman dan banyak jalan desa/kabupaten baru tidak tercatat. |
| **Jaringan Jalan OSM 2024** | Vektor Presisi Tinggi<br>`Jambi_OSM_Roads_2024`<br>`Kalteng_OSM_Roads_2024` | **DIGUNAKAN PENUH** | • Diekstrak langsung via Overpass API (Jambi: 50.683 segmen, Kalteng: 44.703 segmen).<br>• Dibuat koridor buffer $25\text{m}$ dengan kriteria **Road Overlap Fraction** ($\text{Overlap} > 0.25 \land \text{Dist River} > 80\text{m} \implies$ `PALSU_JALAN`). Tambang sungai yang dilewati jembatan tetap aman (overlap $< 5\%$). |
| **DEM SRTM (Topografi)** | $30\text{m}$<br>`USGS/SRTMGL1_003` | **OPSIONAL / COMMENTED OUT** | • `Mean Slope > 12.0°` $\implies$ `PALSU_BUKIT`. Di-nonaktifkan secara default di kode (`ENABLE_SLOPE_FILTER = false`) untuk melindungi potensi tambang emas primer / urat kuarsa perbukitan (*hard-rock mining / lubang jarum*). |
| **Filter Jarak Sungai Statis (>350m)** | Metrik Euclidean | **DITOLAK** | • Bukti visual membuktikan tambang aktif beroperasi di anak-anak sungai kecil pedalaman (*feeder tributaries*) yang tidak tercatat di peta hidrologi global 30m. |

---

## 📁 4. STRUKTUR LENGKAP CODEBASE & ASSETS WORKSPACE

```
ValidationProject/
├── Code/
│   ├── jambi/
│   │   ├── 03_raster_to_vector.js          # Vektorisasi batch Jambi (2019, 2022-2025) + Dual Water Mask
│   │   ├── 04_export_clean_vector.js       # Ekspor SHP murni tambang bersih (12 atribut DBF lengkap)
│   │   ├── 06_generate_csv_report.js       # Generator CSV FP breakdown & ukuran tambang bersih
│   │   ├── 06b_calculate_water_fp_report.js # Generator CSV luas False Positive Sungai / Badan Air (2019-2025)
│   │   ├── 08_visualize_vector_flags.js    # Visualisator interaktif GEE Jambi (Sentinel-2, DW, ESA, OSM)
│   │   └── Analyse/
│   │       ├── analyse_asgm_jambi_2022_2025.ipynb   # Jupyter Notebook analisis (English, 1-plot-per-cell)
│   │       ├── ASGM_Jambi_Clean_Mining_Stats_2022_2025.csv
│   │       ├── ASGM_Jambi_False_Positive_Breakdown_2022_2025.csv
│   │       └── figures/                    # 6 Gambar publikasi 300 DPI (Plot1 s/d Plot6)
│   └── kalteng/
│       ├── 03_raster_to_vector.js          # Vektorisasi batch Kalteng (2019, 2022-2025)
│       ├── 04_export_clean_vector.js       # Ekspor SHP murni tambang Kalteng ke Google Drive
│       ├── 06_generate_csv_report.js       # Generator CSV Kalteng 2022-2025
│       ├── 06b_calculate_water_fp_report.js # Generator CSV luas FP Sungai Kalteng (2019-2025)
│       └── 08_visualize_vector_flags.js    # Visualisator interaktif GEE Kalteng
├── Data/
│   ├── Jambi_OSM_Roads_2024_SHP.zip        # Shapefile jalan OSM Jambi (50.683 segmen)
│   ├── Kalteng_OSM_Roads_2024_SHP.zip      # Shapefile jalan OSM Kalteng (44.703 segmen)
│   └── Validasi_Desa_2019_NEWEST.xlsx      # Ground-truth koordinat lapangan PETI 2019
└── docs/
    ├── METODOLOGI_POST_PROCESSING_HYBRID_ASGM_JAMBI.md # Draft Bab Metodologi Riset Lengkap
    └── AGENT_HANDOFF_REPORTING.md          # Dokumen handoff ini
```

---

## 📊 5. STATISTIK KUNCI HASIL ANALISIS JAMBI (2022–2025)

### Tabel 1. Statistik Luas Tambang Bersih (*Clean ASGM Extent*):
| Tahun | Luas Bersih (Ha) | Small (2.5–10 Ha) | Medium (10–55 Ha) | Large (>55 Ha) | Total Klaster | Small Count | Pertumbuhan YoY (%) |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **2022** | 15.814,89 | 8.130,14 | 3.265,18 | 4.419,57 | 5.449 | 5.267 | — |
| **2023** | 22.444,04 | 10.287,39 | 5.013,54 | 7.143,12 | 6.573 | 6.296 | **+41,92%** |
| **2024** | **24.746,00** | **11.751,33** | **5.516,30** | **7.478,37** | **7.542** | **7.236** | **+10,26% (Peak)** |
| **2025** | 21.429,07 | 10.958,45 | 4.776,23 | 5.694,39 | 6.978 | 6.712 | -13,40% |

### Tabel 2. Eliminasi Noise False Positive:
* **Total Noise yang Berhasil Dibuang**: **$13.477,55\text{ Hektar}$** ($\approx 13,76\%$ dari deteksi mentah).
* **Kontribusi Penyaringan**:
  * 🟣 **Jalan Raya (OSM 2024)**: $6.191,13\text{ Ha}$ ($45,9\%$ dari total noise)
  * 🟠 **Sawah Kering (Dynamic World)**: $5.435,68\text{ Ha}$ ($40,3\%$ dari total noise)
  * 🔴 **Bukaan Bukit Terjal (DEM Slope)**: $1.658,02\text{ Ha}$ ($12,3\%$ dari total noise)
  * 🏛️ **Perkotaan (ESA WorldCover)**: $192,72\text{ Ha}$ ($1,4\%$ dari total noise)

---

## 🚀 6. TUGAS / ACTION ITEMS BERIKUTNYA UNTUK AGENT PELAPOR

1. **Penulisan Naskah Laporan / Paper**:
   - Gunakan draft di [`docs/METODOLOGI_POST_PROCESSING_HYBRID_ASGM_JAMBI.md`](file:///mnt/Data/02_Projek/Research_Dosen/illegal-mining-classification/ValidationProject/docs/METODOLOGI_POST_PROCESSING_HYBRID_ASGM_JAMBI.md) sebagai dasar Bab Metode.
   - Gunakan tabel dan grafik dari [`Code/jambi/Analyse/analyse_asgm_jambi_2022_2025.ipynb`](file:///mnt/Data/02_Projek/Research_Dosen/illegal-mining-classification/ValidationProject/Code/jambi/Analyse/analyse_asgm_jambi_2022_2025.ipynb) untuk Bab Hasil dan Pembahasan (*Results & Discussion*).
2. **Replikasi Analisis untuk Kalimantan Tengah**:
   - Ketika ekspor CSV Kalteng dari `Code/kalteng/06_generate_csv_report.js` selesai dijalankan di GEE, duplikasi pipeline analisis Python ke `Code/kalteng/Analyse/`.
3. **Validasi Baseline 2019**:
   - Lakukan analisis validasi spasial titik laporan PETI 2019 (`Data/Validasi_Desa_2019_NEWEST.xlsx`) terhadap Shapefile bersih 2019.

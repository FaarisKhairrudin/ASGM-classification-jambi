import os, io, warnings, requests, time
import geopandas as gpd
import matplotlib
matplotlib.use('Agg')   # Non-interactive backend
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from PIL import Image

warnings.filterwarnings('ignore')

# =============================================================
# KONFIGURASI — GANTI TAHUN DI SINI
# =============================================================
YEAR = 2019   # <-- Ganti ke 2022 jika ingin generate peta 2022
GEE_PROJECT = 'ee-faariskhairrudin-483802'

CONFIGS = {
    # 2019: {
    #     'asgm_path':       'Data/ASGM_Jambi_2019/ASGM_Jambi_2019_Clean_v2.shp',
    #     'geojson_path':    'Data/Batas Wilayah/Batas_Desa_Hasil_Validasi_2019.geojson',
    #     'output_dir':      'Data/Peta_Per_Desa_2019_S2_WhiteBg',
    # },
        2019: {
        'asgm_path':       'Data/ASGM_Jambi_QGIS_NEWEST_2019/ASGM_JAMBI_2019_NEWEST.shp',
        'geojson_path':    'Data/Batas Wilayah/Batas_Desa_Hasil_Validasi_2019.geojson',
        'output_dir':      'Data/Peta_Per_Desa_2019_S2_WhiteBg_method_2',
    },    
    2022: {
        'asgm_path':       'Data/ASGM_JAMBI_2022_V2/ASGM_Jambi_2022_Clean_V2.shp',
        'geojson_path':    'Data/Batas Wilayah/Batas_Desa_Hasil_Validasi.geojson',
        'output_dir':      'Data/Peta_Per_Desa_2022_S2_WhiteBg',
    },
}

CFG        = CONFIGS[YEAR]
ASGM_COLOR = '#FF6B00'

import ee
try:
    ee.Initialize(project=GEE_PROJECT, opt_url='https://earthengine-highvolume.googleapis.com')
except Exception as e:
    pass

# =============================================================
# FUNGSI FETCH SENTINEL-2 VIA GEE DENGAN RETRY
# =============================================================
def fetch_s2_basemap(xmin, ymin, xmax, ymax, year, max_retries=5):
    geom = ee.Geometry.Rectangle([xmin, ymin, xmax, ymax])

    # Ambil koleksi Sentinel-2 sepanjang tahun, filter awan < 20%
    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED") \
           .filterBounds(geom) \
           .filterDate(f'{year}-01-01', f'{year}-12-31') \
           .filterMetadata('CLOUDY_PIXEL_PERCENTAGE', 'less_than', 20)

    # Buat komposit median & visualisasi True Color
    img = s2.median().visualize(min=0, max=3000, bands=['B4', 'B3', 'B2'])

    for attempt in range(max_retries):
        try:
            url = img.getThumbURL({
                'region': geom,
                'dimensions': 1200,  # Max pixel dimensi panjang
                'format': 'png'
            })

            r = requests.get(url, timeout=60)
            if r.status_code == 200:
                return Image.open(io.BytesIO(r.content)).convert('RGB')
            elif r.status_code == 429: # Too Many Requests
                print(f"      [429 Quota] Menunggu {5 * (attempt + 1)} detik sebelum retry...")
                time.sleep(5 * (attempt + 1))
            else:
                raise Exception(f"GEE HTTP {r.status_code}: {r.text}")
        except Exception as e:
            if "429" in str(e):
                print(f"      [429 Quota] Menunggu {5 * (attempt + 1)} detik sebelum retry...")
                time.sleep(5 * (attempt + 1))
            elif attempt == max_retries - 1:
                raise e
            else:
                time.sleep(2)
    raise Exception("Gagal mendapatkan gambar setelah beberapa kali retry.")

# =============================================================
# WORKER — PROSES 1 DESA TP (SIDE-BY-SIDE)
# =============================================================
def process_tp(village_row, asgm_gdf_path, cfg, year):
    kab, kec, desa = village_row['kab'], village_row['kec'], village_row['desa']
    total_klaster  = village_row['total_klaster']
    total_luas     = village_row['total_luas_ha']
    geometry       = village_row['geometry']

    kab_dir   = os.path.join(cfg['output_dir'], kab)
    os.makedirs(kab_dir, exist_ok=True)
    safe_name = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
    save_path = os.path.join(kab_dir, f"{safe_name}.png")

    bounds = geometry.bounds
    minx, miny, maxx, maxy = bounds
    dx = max((maxx - minx) * 0.15, 0.005)
    dy = max((maxy - miny) * 0.15, 0.005)
    xmin, xmax, ymin, ymax = minx - dx, maxx + dx, miny - dy, maxy + dy

    try:
        sat_img = fetch_s2_basemap(xmin, ymin, xmax, ymax, year)
    except Exception as e:
        return f"[SKIP-GEE] {desa}: {e}"

    try:
        gdf_asgm = gpd.read_file(asgm_gdf_path)
        if gdf_asgm.crs.to_epsg() != 4326:
            gdf_asgm = gdf_asgm.to_crs("EPSG:4326")
        asgm_clipped = gpd.clip(gdf_asgm, geometry)
    except Exception:
        asgm_clipped = gpd.GeoDataFrame(geometry=[], crs="EPSG:4326")

    panel_w = 9.0
    panel_h = 9.0
    fig_w   = panel_w * 2 + 0.3

    fig, (ax_l, ax_r) = plt.subplots(1, 2, figsize=(fig_w, panel_h + 1.5), dpi=130,
                                      gridspec_kw={'wspace': 0.04})
    fig.patch.set_facecolor('white') # BACKGROUND PUTIH

    village_gdf = gpd.GeoDataFrame({'geometry': [geometry]}, crs="EPSG:4326")

    for ax, show_asgm, label in [
        (ax_l, False, f'Sentinel-2 {year} (Raw Median)'),
        (ax_r, True,  f'Sentinel-2 {year} + Prediksi PETI'),
    ]:
        ax.imshow(sat_img, extent=[xmin, xmax, ymin, ymax], aspect='auto', origin='upper')
        # Batas desa diubah warnanya jadi biru tua agar terlihat jelas
        village_gdf.plot(ax=ax, facecolor='none', edgecolor='#00FFFF', linewidth=2.0, linestyle='--')
        if show_asgm and len(asgm_clipped) > 0:
            asgm_clipped.plot(ax=ax, facecolor=ASGM_COLOR, edgecolor='black', linewidth=0.3, alpha=0.85)
        ax.set_xlim(xmin, xmax); ax.set_ylim(ymin, ymax); ax.axis('off')
        ax.text(0.5, 0.99, label, transform=ax.transAxes, fontsize=9,
                fontweight='bold', color='black', ha='center', va='top',
                bbox=dict(boxstyle='round,pad=0.3', facecolor='white', edgecolor='black', alpha=0.88))

    ax_r.text(0.02, 0.03,
        f"📊 STATISTIK DETEKSI {year}:\n"
        f"• Total Klaster  : {total_klaster}\n"
        f"• Total Luas     : {total_luas:.2f} Ha\n"
        f"• Status Survei : TERCATAT PETI (EXCEL)\n"
        f"• Evaluasi       : True Positive (TP)",
        transform=ax_r.transAxes, fontsize=8.5, verticalalignment='bottom', color='black',
        bbox=dict(boxstyle='round,pad=0.5', facecolor='white', edgecolor='black', alpha=0.88))

    ax_r.legend(handles=[
        mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Batas Desa'),
        mpatches.Patch(color=ASGM_COLOR, label=f'PETI Terdeteksi {year}'),
    ], loc='lower right', fontsize=8.5, framealpha=0.88, facecolor='white', labelcolor='black', edgecolor='black')

    fig.suptitle(
        f"PETA DETEKSI PETI (ASGM) - DESA {desa.upper()}\n"
        f"Kec. {kec}  |  Kab. {kab}  |  Prov. Jambi  |  Basemap: Sentinel-2 {year} (GEE)",
        fontsize=11, fontweight='bold', color='black', y=0.99,
        bbox=dict(boxstyle='round,pad=0.5', facecolor='white', edgecolor='none', alpha=0.95))

    plt.tight_layout(rect=[0, 0, 1, 0.93])
    plt.savefig(save_path, bbox_inches='tight', dpi=130, facecolor='white')
    plt.close(fig)
    time.sleep(1.5) # Jeda antar desa agar tidak kena limit
    return f"OK: {desa}"

# =============================================================
# WORKER — PROSES 1 DESA FN (SINGLE PANEL RAW)
# =============================================================
def process_fn(village_row, cfg, year):
    kab, kec, desa = village_row['kab'], village_row['kec'], village_row['desa']
    geometry = village_row['geometry']

    fn_dir    = os.path.join(cfg['output_dir'], f"{kab}_Tidak_Terdeteksi")
    os.makedirs(fn_dir, exist_ok=True)
    safe_name = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
    save_path = os.path.join(fn_dir, f"{safe_name}.png")

    bounds = geometry.bounds
    minx, miny, maxx, maxy = bounds
    dx = max((maxx - minx) * 0.15, 0.005)
    dy = max((maxy - miny) * 0.15, 0.005)
    xmin, xmax, ymin, ymax = minx - dx, maxx + dx, miny - dy, maxy + dy

    try:
        sat_img = fetch_s2_basemap(xmin, ymin, xmax, ymax, year)
    except Exception as e:
        return f"[SKIP-GEE] {desa}: {e}"

    panel_h = 10.0
    panel_w = 12.0
    fig, ax = plt.subplots(figsize=(panel_w, panel_h + 1.5), dpi=130)
    fig.patch.set_facecolor('white')

    ax.imshow(sat_img, extent=[xmin, xmax, ymin, ymax], aspect='auto', origin='upper')
    village_gdf = gpd.GeoDataFrame({'geometry': [geometry]}, crs="EPSG:4326")
    village_gdf.plot(ax=ax, facecolor='none', edgecolor='#00FFFF', linewidth=2.0, linestyle='--')
    ax.set_xlim(xmin, xmax); ax.set_ylim(ymin, ymax); ax.axis('off')

    ax.text(0.02, 0.03,
        f"⚠️  TIDAK TERDETEKSI OLEH MODEL {year}\n"
        f"• Status Survei : TERCATAT PETI (EXCEL)\n"
        f"• Evaluasi       : False Negative (FN)\n"
        f"• Kemungkinan   : Area < 0.5 Ha / tertutup awan",
        transform=ax.transAxes, fontsize=9, verticalalignment='bottom', color='black',
        bbox=dict(boxstyle='round,pad=0.5', facecolor='#FFF0F0', edgecolor='red', alpha=0.92))

    ax.legend(handles=[mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Batas Desa')],
              loc='lower right', fontsize=8.5, framealpha=0.88, facecolor='white', labelcolor='black', edgecolor='black')

    fig.suptitle(
        f"PETA DETEKSI PETI (ASGM) - DESA {desa.upper()} [TIDAK TERDETEKSI]\n"
        f"Kec. {kec}  |  Kab. {kab}  |  Prov. Jambi  |  Basemap: Sentinel-2 {year} (GEE)",
        fontsize=11, fontweight='bold', color='black', y=0.99,
        bbox=dict(boxstyle='round,pad=0.5', facecolor='white', edgecolor='none', alpha=0.95))

    plt.tight_layout(rect=[0, 0, 1, 0.93])
    plt.savefig(save_path, bbox_inches='tight', dpi=130, facecolor='white')
    plt.close(fig)
    time.sleep(1.5) # Jeda antar desa agar tidak kena limit
    return f"OK: {desa}"

# =============================================================
# MAIN
# =============================================================
if __name__ == '__main__':
    print(f"=== GENERASI PETA SATELIT SENTINEL-2 {YEAR} (BACKGROUND PUTIH) ===")
    print(f"   Menggunakan GEE Project: {GEE_PROJECT}")
    os.makedirs(CFG['output_dir'], exist_ok=True)

    gdf_desa = gpd.read_file(CFG['geojson_path'])
    if gdf_desa.crs.to_epsg() != 4326:
        gdf_desa = gdf_desa.to_crs("EPSG:4326")

    def to_row(village):
        return {
            'kab':           str(village.get('adm2_name', '')).strip(),
            'kec':           str(village.get('adm3_name', '')).strip(),
            'desa':          str(village.get('adm4_name', '')).strip(),
            'total_klaster': int(village.get('total_klaster', 0)),
            'total_luas_ha': float(village.get('total_luas_ha', 0.0)),
            'geometry':      village.geometry,
        }

    tp_rows = [to_row(v) for _, v in gdf_desa[gdf_desa['hasil_validasi'].str.startswith('TP', na=False)].iterrows()]
    fn_rows = [to_row(v) for _, v in gdf_desa[gdf_desa['hasil_validasi'].str.startswith('FN', na=False)].iterrows()]

    print(f"1. {len(tp_rows)} desa TP → side-by-side | {len(fn_rows)} desa FN → raw 1 panel")
    print(f"2. Mulai secara sekuensial (1 per satu) untuk menghindari limit GEE...\n")

    # Ambil list file yang sudah pernah di-generate supaya bisa di-resume!
    def is_done(kec, desa):
        safe_name = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
        for root, dirs, files in os.walk(CFG['output_dir']):
            if f"{safe_name}.png" in files:
                return True
        return False

    # --- TP ---
    done_tp = 0
    for i, row in enumerate(tp_rows, 1):
        if is_done(row['kec'], row['desa']):
            done_tp += 1
            continue # Skip yang sudah sukses di-generate sebelumnya

        result = process_tp(row, CFG['asgm_path'], CFG, YEAR)
        done_tp += 1
        print(f"   ✓ [TP] {done_tp}/{len(tp_rows)} selesai | {result}")

    # --- FN ---
    done_fn = 0
    for i, row in enumerate(fn_rows, 1):
        if is_done(row['kec'], row['desa']):
            done_fn += 1
            continue

        result = process_fn(row, CFG, YEAR)
        done_fn += 1
        print(f"   ✓ [FN] {done_fn}/{len(fn_rows)} selesai | {result}")

    print(f"\n=== SELESAI ===")
    print(f"   TP : {done_tp} peta → '{CFG['output_dir']}/[KAB]/'")
    print(f"   FN : {done_fn} peta → '{CFG['output_dir']}/[KAB]_Tidak_Terdeteksi/'")

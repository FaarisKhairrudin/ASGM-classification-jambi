import os
import io
import math
import requests
import numpy as np
import geopandas as gpd
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from PIL import Image
import warnings

warnings.filterwarnings('ignore')

print("=== GENERASI PETA SATELIT 2022 PER DESA (VERSI PERBAIKAN) ===")

# =============================================================
# KONFIGURASI
# =============================================================
RELEASE_2022 = '17825'   # Esri Wayback: 2022-08-10
ZOOM = 14                # Zoom level untuk resolusi detail desa
TILE_URL = "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{release}/{z}/{y}/{x}"

geojson_path = "Data/Batas Wilayah/Batas_Desa_Hasil_Validasi.geojson"
asgm_path = "Data/ASGM_JAMBI_2022_V2/ASGM_Jambi_2022_Clean_V2.shp"
output_base_dir = "Data/Peta_Per_Desa_V2"

os.makedirs(output_base_dir, exist_ok=True)

color_map = {'Small': '#FFEB3B', 'Medium': '#FF9800', 'Large': '#F44336'}

# =============================================================
# FUNGSI KONVERSI TILE / MERCATOR
# =============================================================
def lon2tile(lon, zoom):
    return int((lon + 180.0) / 360.0 * (2**zoom))

def lat2tile(lat, zoom):
    lat_r = math.radians(lat)
    return int((1.0 - math.log(math.tan(lat_r) + 1.0 / math.cos(lat_r)) / math.pi) / 2.0 * (2**zoom))

def tile2lon(x, zoom):
    return x / (2**zoom) * 360.0 - 180.0

def tile2lat(y, zoom):
    n = math.pi - 2.0 * math.pi * y / (2**zoom)
    return math.degrees(math.atan(math.sinh(n)))

# =============================================================
# FUNGSI DOWNLOAD & STITCH TILES MENJADI BASEMAP
# =============================================================
def fetch_basemap_tiles(xmin, ymin, xmax, ymax, zoom=14, release=RELEASE_2022):
    """
    Download tiles Esri Wayback untuk BBOX yang diberikan,
    lalu stitch dan crop menjadi satu gambar presisi.
    """
    tx_min = lon2tile(xmin, zoom)
    tx_max = lon2tile(xmax, zoom)
    ty_min = lat2tile(ymax, zoom)  # TMS: y_min di atas (latitude besar = tile y kecil)
    ty_max = lat2tile(ymin, zoom)

    n_cols = tx_max - tx_min + 1
    n_rows = ty_max - ty_min + 1

    # Buat kanvas kosong
    canvas = Image.new('RGB', (n_cols * 256, n_rows * 256))

    session = requests.Session()
    session.headers.update({'User-Agent': 'Mozilla/5.0 AsgmValidator/1.0'})

    for row_i, ty in enumerate(range(ty_min, ty_max + 1)):
        for col_i, tx in enumerate(range(tx_min, tx_max + 1)):
            url = TILE_URL.format(release=release, z=zoom, y=ty, x=tx)
            try:
                r = session.get(url, timeout=8)
                if r.status_code == 200 and 'image' in r.headers.get('content-type', ''):
                    tile_img = Image.open(io.BytesIO(r.content)).convert('RGB')
                    canvas.paste(tile_img, (col_i * 256, row_i * 256))
            except Exception:
                pass  # Biarkan blank jika tile gagal

    # Hitung extent tiles yang diunduh (sudut kiri atas, kanan bawah)
    tile_xmin = tile2lon(tx_min, zoom)
    tile_xmax = tile2lon(tx_max + 1, zoom)
    tile_ymax = tile2lat(ty_min, zoom)
    tile_ymin = tile2lat(ty_max + 1, zoom)

    # Crop piksel sesuai bbox yang diinginkan (precision crop)
    px_total_w = n_cols * 256
    px_total_h = n_rows * 256

    tile_lon_range = tile_xmax - tile_xmin
    tile_lat_range = tile_ymax - tile_ymin

    left   = int((xmin - tile_xmin) / tile_lon_range * px_total_w)
    right  = int((xmax - tile_xmin) / tile_lon_range * px_total_w)
    top    = int((tile_ymax - ymax) / tile_lat_range * px_total_h)
    bottom = int((tile_ymax - ymin) / tile_lat_range * px_total_h)

    left   = max(0, min(left, px_total_w))
    right  = max(0, min(right, px_total_w))
    top    = max(0, min(top, px_total_h))
    bottom = max(0, min(bottom, px_total_h))

    if right > left and bottom > top:
        canvas = canvas.crop((left, top, right, bottom))

    return canvas, (xmin, xmax, ymin, ymax)

# =============================================================
# FUNGSI HITUNG ASPECT RATIO GEOGRAFIS
# =============================================================
def geo_aspect_ratio(xmin, ymin, xmax, ymax):
    """Hitung rasio lebar/tinggi gambar dalam meter (memperhitungkan distorsi Mercator)."""
    mid_lat = (ymin + ymax) / 2.0
    width_m  = (xmax - xmin) * 111320.0 * math.cos(math.radians(mid_lat))
    height_m = (ymax - ymin) * 111320.0
    return width_m / height_m if height_m > 0 else 1.0

# =============================================================
# LOAD DATA
# =============================================================
print(f"1. Membaca data poligon desa hasil validasi...")
gdf_desa = gpd.read_file(geojson_path)

print(f"2. Membaca poligon ASGM terdeteksi...")
gdf_asgm = gpd.read_file(asgm_path)

if gdf_desa.crs.to_epsg() != 4326:
    gdf_desa = gdf_desa.to_crs("EPSG:4326")
if gdf_asgm.crs.to_epsg() != 4326:
    gdf_asgm = gdf_asgm.to_crs("EPSG:4326")

# Filter hanya desa True Positive (TP)
target_desas = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('TP', na=False)].copy()
print(f"   -> {len(target_desas)} desa TP yang akan dibuatkan petanya.")

# =============================================================
# MAIN LOOP - BUAT PETA PER DESA
# =============================================================
print("3. Mulai generasi peta per desa dengan basemap 2022...\n")
success_count = 0

for idx, village in target_desas.iterrows():
    kab  = str(village.get('adm2_name', 'KABUPATEN')).strip()
    kec  = str(village.get('adm3_name', 'KECAMATAN')).strip()
    desa = str(village.get('adm4_name', 'DESA')).strip()

    total_klaster = int(village.get('total_klaster', 0))
    total_luas    = float(village.get('total_luas_ha', 0.0))

    # Folder per Kabupaten
    kab_dir = os.path.join(output_base_dir, kab)
    os.makedirs(kab_dir, exist_ok=True)

    safe_name  = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
    save_path  = os.path.join(kab_dir, f"{safe_name}.png")

    # Bounding box desa + buffer 15%
    bounds = village.geometry.bounds
    minx, miny, maxx, maxy = bounds
    dx = max((maxx - minx) * 0.15, 0.005)
    dy = max((maxy - miny) * 0.15, 0.005)
    xmin, xmax = minx - dx, maxx + dx
    ymin, ymax = miny - dy, maxy + dy

    # --- 1. CLIP ASGM terhadap geometri desa (bukan bbox!) ---
    try:
        asgm_clipped = gpd.clip(gdf_asgm, village.geometry)
    except Exception:
        asgm_clipped = gpd.GeoDataFrame(geometry=[], crs="EPSG:4326")

    # --- 2. DOWNLOAD BASEMAP TILES 2022 ---
    try:
        sat_img, extent = fetch_basemap_tiles(xmin, ymin, xmax, ymax, zoom=ZOOM, release=RELEASE_2022)
    except Exception as e:
        print(f"   [Skip] Gagal unduh tile untuk {desa}: {e}")
        continue

    # --- 3. HITUNG UKURAN FIGURE PROPORSIONAL ---
    ratio = geo_aspect_ratio(xmin, ymin, xmax, ymax)
    fig_h = 10.0
    fig_w = fig_h * ratio
    # Clamp agar tidak terlalu lebar/sempit
    fig_w = max(7.0, min(fig_w, 16.0))

    # --- 4. PLOT ---
    fig, ax = plt.subplots(figsize=(fig_w, fig_h), dpi=150)

    # Basemap Satelit 2022
    ax.imshow(sat_img, extent=[xmin, xmax, ymin, ymax], aspect='auto', origin='upper')

    # Batas Desa
    village_gdf = gpd.GeoDataFrame([village], crs="EPSG:4326")
    village_gdf.plot(ax=ax, facecolor='none', edgecolor='#00FFFF', linewidth=2.5, linestyle='--')

    # Poligon PETI (hanya yang di dalam desa - hasil clip)
    if len(asgm_clipped) > 0:
        for size_cls, group in asgm_clipped.groupby('size_class'):
            color = color_map.get(size_cls, '#FFD700')
            group.plot(ax=ax, facecolor=color, edgecolor='black', linewidth=0.4, alpha=0.85)

    ax.set_xlim(xmin, xmax)
    ax.set_ylim(ymin, ymax)
    ax.axis('off')

    # Header Banner
    title_text = (
        f"PETA DETEKSI PETI (ASGM) - DESA {desa.upper()}\n"
        f"Kec. {kec}  |  Kab. {kab}  |  Prov. Jambi  |  Basemap: Esri 2022-08-10"
    )
    fig.suptitle(title_text, fontsize=12, fontweight='bold', color='white', y=0.97,
                 bbox=dict(boxstyle='round,pad=0.5', facecolor='#1B2A4A', edgecolor='none', alpha=0.95))

    # Panel Statistik
    stats_text = (
        f"📊 STATISTIK DETEKSI 2022:\n"
        f"• Total Klaster  : {total_klaster} Klaster\n"
        f"• Total Luas     : {total_luas:.2f} Hektar\n"
        f"• Status Survei : TERCATAT PETI (EXCEL)\n"
        f"• Evaluasi       : True Positive (TP)"
    )
    ax.text(0.02, 0.03, stats_text, transform=ax.transAxes, fontsize=9,
            verticalalignment='bottom', color='white',
            bbox=dict(boxstyle='round,pad=0.5', facecolor='black', edgecolor='#00FFFF', alpha=0.88))

    # Legenda
    legend_patches = [
        mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Batas Desa'),
        mpatches.Patch(color='#FFEB3B', label='PETI Small (2.5–10 Ha)'),
        mpatches.Patch(color='#FF9800', label='PETI Medium (10–55 Ha)'),
        mpatches.Patch(color='#F44336', label='PETI Large (>55 Ha)'),
    ]
    ax.legend(handles=legend_patches, loc='lower right', fontsize=8.5,
              framealpha=0.88, facecolor='black', labelcolor='white',
              edgecolor='#00FFFF')

    plt.tight_layout()
    plt.savefig(save_path, bbox_inches='tight', dpi=150)
    plt.close(fig)

    success_count += 1
    if success_count % 10 == 0 or success_count == len(target_desas):
        print(f"   ✓ {success_count} / {len(target_desas)} peta selesai...")

print(f"\n=== SELESAI: {success_count} peta disimpan di '{output_base_dir}' ===")

import os, io, warnings, requests, time
import geopandas as gpd
import matplotlib
matplotlib.use('Agg')   # Non-interactive backend
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from PIL import Image
from concurrent.futures import ThreadPoolExecutor, as_completed

warnings.filterwarnings('ignore')

YEAR = 2019
GEE_PROJECT = 'ee-faariskhairrudin-483802'
BASE_DIR = "/mnt/Data/02_Projek/Research_Dosen/illegal-mining-classification/ValidationProject"

ASGM_PATH    = os.path.join(BASE_DIR, "data_hasil_final/jambi/ASGM_Jambi_Clean_SHP/ASGM_Jambi_2019_Clean_Mine.shp")
GEOJSON_PATH = os.path.join(BASE_DIR, "data_hasil_final/jambi/validasi_2019/Batas_Desa_Hasil_Validasi_2019_Clean.geojson")
OUTPUT_DIR   = os.path.join(BASE_DIR, "data_hasil_final/jambi/validasi_2019/Peta_Per_Desa_2019_Sentinel2")
ASGM_COLOR   = '#FF6B00' # Orange Gold

import ee
try:
    ee.Initialize(project=GEE_PROJECT, opt_url='https://earthengine-highvolume.googleapis.com')
    print("✅ GEE Connected Successfully!")
except Exception as e:
    print(f"⚠️ GEE Init: {e}")

# Spatial Indexing for Fast Clipping
gdf_asgm = gpd.read_file(ASGM_PATH)
if gdf_asgm.crs.to_epsg() != 4326:
    gdf_asgm = gdf_asgm.to_crs("EPSG:4326")
sindex_asgm = gdf_asgm.sindex

def fetch_s2_basemap(xmin, ymin, xmax, ymax, year=YEAR, max_retries=5):
    geom = ee.Geometry.Rectangle([xmin, ymin, xmax, ymax])

    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED") \
           .filterBounds(geom) \
           .filterDate(f'{year}-01-01', f'{year}-12-31') \
           .filterMetadata('CLOUDY_PIXEL_PERCENTAGE', 'less_than', 25)

    img = s2.median().visualize(min=0, max=3000, bands=['B4', 'B3', 'B2'])

    for attempt in range(max_retries):
        try:
            url = img.getThumbURL({
                'region': geom,
                'dimensions': 1000,
                'format': 'png'
            })

            r = requests.get(url, timeout=45)
            if r.status_code == 200:
                return Image.open(io.BytesIO(r.content)).convert('RGB')
            elif r.status_code == 429:
                time.sleep(3 * (attempt + 1))
            else:
                time.sleep(2)
        except Exception as e:
            time.sleep(2 * (attempt + 1))
            if attempt == max_retries - 1:
                raise e
    raise Exception("Failed to fetch Sentinel-2 image from GEE.")

def render_village_map(row, is_tp=True):
    kab  = str(row.get('KABUPATEN', row.get('adm2_name', ''))).strip()
    kec  = str(row.get('KECAMATAN', row.get('adm3_name', ''))).strip()
    desa = str(row.get('DESA', row.get('adm4_name', ''))).strip()
    geom = row.geometry

    bounds = geom.bounds
    minx, miny, maxx, maxy = bounds
    dx = max((maxx - minx) * 0.12, 0.005)
    dy = max((maxy - miny) * 0.12, 0.005)
    xmin, xmax, ymin, ymax = minx - dx, maxx + dx, miny - dy, maxy + dy

    # Fetch satellite basemap
    try:
        sat_img = fetch_s2_basemap(xmin, ymin, xmax, ymax, YEAR)
    except Exception as e:
        return f"❌ [SKIP-GEE] {desa}: {e}"

    # Fast spatial clipping
    possible_matches_index = list(sindex_asgm.intersection(geom.bounds))
    possible_matches = gdf_asgm.iloc[possible_matches_index]
    asgm_clipped = gpd.clip(possible_matches, geom) if not possible_matches.empty else gpd.GeoDataFrame()

    safe_name = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
    if is_tp:
        out_path = os.path.join(OUTPUT_DIR, kab)
    else:
        out_path = os.path.join(OUTPUT_DIR, f"{kab}_Undetected")
    os.makedirs(out_path, exist_ok=True)
    save_path = os.path.join(out_path, f"{safe_name}.png")

    fig, (ax_l, ax_r) = plt.subplots(1, 2, figsize=(16, 8), dpi=140, gridspec_kw={'wspace': 0.04})
    fig.patch.set_facecolor('white')

    v_gdf = gpd.GeoDataFrame({'geometry': [geom]}, crs="EPSG:4326")

    # Panel Left & Right
    for ax, show_asgm, label in [
        (ax_l, False, f'Sentinel-2 {YEAR} (True Color Composite)'),
        (ax_r, True,  f'Sentinel-2 {YEAR} + Predicted ASGM Footprint'),
    ]:
        ax.imshow(sat_img, extent=[xmin, xmax, ymin, ymax], aspect='auto', origin='upper')
        v_gdf.plot(ax=ax, facecolor='none', edgecolor='#00FFFF', linewidth=2.2, linestyle='--')
        if show_asgm and len(asgm_clipped) > 0:
            asgm_clipped.plot(ax=ax, facecolor=ASGM_COLOR, edgecolor='black', linewidth=0.4, alpha=0.9)
        ax.set_xlim(xmin, xmax)
        ax.set_ylim(ymin, ymax)
        ax.axis('off')
        ax.text(0.5, 0.98, label, transform=ax.transAxes, fontsize=10,
                fontweight='bold', color='#0f172a', ha='center', va='top',
                bbox=dict(boxstyle='round,pad=0.35', facecolor='white', edgecolor='#94a3b8', alpha=0.95))

    # Clean Legend Only (No text statistic box)
    if is_tp:
        legend_handles = [
            mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Village Boundary'),
            mpatches.Patch(facecolor=ASGM_COLOR, edgecolor='black', label=f'Predicted ASGM ({YEAR})'),
        ]
    else:
        legend_handles = [
            mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Village Boundary (Target)'),
        ]

    ax_r.legend(handles=legend_handles, loc='lower right', fontsize=9.5, framealpha=0.95, 
                facecolor='white', labelcolor='#0f172a', edgecolor='#cbd5e1')

    # Main Title in Academic English
    title_suffix = " [UNDETECTED]" if not is_tp else ""
    fig.suptitle(
        f"ASGM Validation Map — Village: {desa.upper()}{title_suffix}\n"
        f"Sub-district: {kec} | Regency: {kab} | Jambi Province | Basemap: Sentinel-2 {YEAR} (GEE)",
        fontsize=12, fontweight='bold', color='#0f172a', y=0.98)

    plt.tight_layout(rect=[0, 0, 1, 0.93])
    plt.savefig(save_path, bbox_inches='tight', dpi=140, facecolor='white')
    plt.close(fig)
    return f"✅ OK: {desa}"

if __name__ == '__main__':
    print(f"=== GENERATING CLEAN ENGLISH SENTINEL-2 VILLAGE MAPS ({YEAR}) ===")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    gdf_desa = gpd.read_file(GEOJSON_PATH)
    if gdf_desa.crs.to_epsg() != 4326:
        gdf_desa = gdf_desa.to_crs("EPSG:4326")

    tp_rows = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('TP', na=False)]
    fn_rows = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('FN', na=False)]

    print(f"Total Targets: {len(tp_rows)} True Positive (TP) Villages, {len(fn_rows)} Undetected (FN) Villages.")
    
    # Process TP with multi-threading
    print("\n--- 1. Rendering True Positive (TP) Villages ---")
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(render_village_map, row, True) for _, row in tp_rows.iterrows()]
        done = 0
        for f in as_completed(futures):
            res = f.result()
            done += 1
            if done % 10 == 0 or done == len(tp_rows):
                print(f"   [TP] Progress: {done}/{len(tp_rows)} villages completed.")

    # Process FN with multi-threading
    print("\n--- 2. Rendering Undetected (FN) Villages ---")
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(render_village_map, row, False) for _, row in fn_rows.iterrows()]
        done_fn = 0
        for f in as_completed(futures):
            res = f.result()
            done_fn += 1
            if done_fn % 10 == 0 or done_fn == len(fn_rows):
                print(f"   [FN] Progress: {done_fn}/{len(fn_rows)} villages completed.")

    print("\n🎉 ALL CLEAN ENGLISH VILLAGE MAPS GENERATED SUCCESSFULLY!")
    print(f"📁 Output Saved to: {OUTPUT_DIR}")

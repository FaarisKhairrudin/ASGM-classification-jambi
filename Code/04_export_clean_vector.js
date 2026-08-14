// 1. Daftar tahun
var years = [2022, 2023, 2024, 2025];

// 2. Loop melalui setiap asset yang sudah ada
years.forEach(function (year) {

    // Path asset sesuai struktur yang Anda berikan
    var assetPath = "projects/asgm-484112/assets/ASGM_Jambi_" + year + "_Vectors";
    var minesVector = ee.FeatureCollection(assetPath);

    // Filter & Klasifikasi dalam satu fungsi map
    var cleanVectors = minesVector.map(function (feature) {
        var area = ee.Number(feature.get('area_ha'));

        // Memberikan label kategori berdasarkan luas
        var category = ee.Algorithms.If(area.gte(50), 'Large',
            ee.Algorithms.If(area.gte(10), 'Medium', 'Small'));

        return feature.set({
            'size_class': category,
            'export_yr': year
        });
    }).filter(ee.Filter.gte('area_ha', 0.5)); // Hapus yang < 0.5 Ha

    // 3. Ekspor hasil filter ke Drive
    Export.table.toDrive({
        collection: cleanVectors,
        description: 'Export_ASGM_Final_' + year + '_0.5Ha',
        folder: 'ASGM_Jambi_QGIS_v2',
        fileNamePrefix: 'ASGM_Jambi_' + year + '_Clean_0.5',
        fileFormat: 'SHP'
    });

    print('Siap diekspor: ASGM Jambi ' + year);
});

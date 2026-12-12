const fs = require('fs');
const path = require('path');

const ALLOWED_GEOJSON_FILES = new Set([
  'data/boundaries/Division_outer.geojson',
  'data/boundaries/Range_Json.geojson',
  'data/boundaries/Round_File.geojson',
  'data/boundaries/Beat_Boundary.geojson',
  'data/boundaries/Comparment_Modify1.geojson',
  'data/boundaries/Central_Chanda_Village.geojson',
  'data/boundaries/Village_file_1.geojson',
  'data/boundaries/firewatchtower.geojson',
  'data/boundaries/Jogapur_Safari_Route.geojson',
  'data/boundaries/karwa_Safari_Route_Demo.geojson',
  'data/boundaries/FDCM.geojson',
  'data/boundaries/Kanhargaon WLS.geojson',
  'data/boundaries/Tendu_Unit.geojson',
  'data/boundaries/Stream_Network.geojson',
  'data/boundaries/Waterbody.geojson',
  'data/boundaries/Waterbody_cc.geojson',
  'data/boundaries/Range office Headquarters.geojson',
  'data/boundaries/Round_Office_Headquarters.sbx.geojson',
  'data/boundaries/Rest House.geojson',
  'data/boundaries/Soil_Depth.geojson',
  'data/boundaries/Soil_Erosion.geojson',
  'data/boundaries/Soil_Slope.geojson',
  'data/boundaries/Soil_Productivity.geojson',
  'data/boundaries/Soil_Texture.geojson',
  'data/boundaries/AWC_Coupe.geojson',
  'data/boundaries/FDWC_Coupe.geojson',
  'data/boundaries/SCI_Coupe.geojson',
  'data/boundaries/IWC_Coupe.geojson',
  'data/boundaries/OTPL_Coupe.geojson',
  'data/boundaries/IWC.geojson',
  'data/boundaries/FWC.geojson',
  'data/boundaries/SCL.geojson',
  'data/boundaries/OTPL.geojson'
]);

module.exports = async (req, res) => {
  const reqUrl = new URL(req.url, 'http://localhost');
  const fileName = decodeURIComponent(reqUrl.searchParams.get('file') || '');
  if (!ALLOWED_GEOJSON_FILES.has(fileName)) {
    res.statusCode = 404;
    res.end('GeoJSON file not found');
    return;
  }

  const filePath = path.join(process.cwd(), fileName);
  if (!fs.existsSync(filePath)) {
    res.statusCode = 404;
    res.end('GeoJSON file not found');
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(fs.readFileSync(filePath));
};

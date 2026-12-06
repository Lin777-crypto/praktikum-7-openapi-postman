// Kelompok 7 — Rekayasa API (F09252013) | Universitas Tadulako
// Linolian (F5512520060) | Abdul Aziz (F5512520065) | Abdullah Hanif (F5512520055)
// Ryan Prasetya (F5512520053) | Yusuf Satrio Yudho (F5512520070)
// Praktikum 6 — Versioning API dan Pengelolaan Source Code dengan Git
console.log('Kelompok 7 — Linolian (F5512520060) | Abdul Aziz (F5512520065) | Abdullah Hanif (F5512520055) | Ryan Prasetya (F5512520053) | Yusuf Satrio Yudho (F5512520070)');

// ============================================================
// PEMANGGILAN MODULE DAN KONSTANTA
// ============================================================
const http   = require('http');
const fs     = require('fs/promises');
const path   = require('path');
const crypto = require('crypto');
const { buildSchema, graphql } = require('graphql');

const PORT       = 7777;
const DATA_FILE  = path.join(__dirname, 'data', 'destinations.json');
const REGION_FILE= path.join(__dirname, 'data', 'regions.json');
const KEY_FILE   = path.join(__dirname, 'data', 'api-keys.json');
const USER_FILE  = path.join(__dirname, 'data', 'users.json');

// Baca TOKEN_SECRET dari file .env
const TOKEN_SECRET = process.env.TOKEN_SECRET;
const MASA_TOKEN   = 3600; // detik (1 jam)
const V1_BERAKHIR  = '2027-06-30T00:00:00Z'; // Tanggal berakhirnya layanan v1

if (!TOKEN_SECRET) {
  console.error('TOKEN_SECRET belum diatur. Jalankan: node --env-file=.env server.js');
  process.exit(1);
}

// ============================================================
// HELPER RESPONS
// ============================================================
function kirimJSON(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function kirimError(res, statusCode, pesan) {
  kirimJSON(res, statusCode, { error: pesan });
}

// ============================================================
// HELPER DATA
// ============================================================
async function bacaData() {
  const isi = await fs.readFile(DATA_FILE, 'utf8');
  return JSON.parse(isi);
}

async function simpanData(data) {
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}

async function bacaRegions() {
  const isi = await fs.readFile(REGION_FILE, 'utf8');
  return JSON.parse(isi);
}

// ============================================================
// HELPER REQUEST
// ============================================================
function buatError(statusCode, pesan) {
  const err = new Error(pesan);
  err.statusCode = statusCode;
  return err;
}

async function bacaBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (body === '') return null;
  try {
    return JSON.parse(body);
  } catch {
    throw buatError(400, 'Body harus berupa JSON yang valid');
  }
}

// ============================================================
// KEAMANAN — API KEY
// ============================================================
async function periksaApiKey(req) {
  const kunci = req.headers['x-api-key'];
  if (!kunci) {
    throw buatError(401, 'API key tidak disertakan. Kirim melalui header x-api-key');
  }
  const isi     = await fs.readFile(KEY_FILE, 'utf8');
  const pemilik = JSON.parse(isi).find((k) => k.key === kunci);
  if (!pemilik) {
    throw buatError(401, 'API key tidak dikenal');
  }
  return pemilik;
}

// ============================================================
// KEAMANAN — PASSWORD & TOKEN
// ============================================================
function samaAman(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function passwordCocok(password, user) {
  const hash = crypto.scryptSync(password, user.salt, 32).toString('hex');
  return samaAman(hash, user.passwordHash);
}

function keBase64Url(data) {
  return Buffer.from(JSON.stringify(data)).toString('base64url');
}

function tandaTangan(teks) {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(teks).digest('base64url');
}

function buatToken(user) {
  const header  = keBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = keBase64Url({
    sub:      String(user.id),
    username: user.username,
    role:     user.role,
    exp:      Math.floor(Date.now() / 1000) + MASA_TOKEN
  });
  const ttd = tandaTangan(`${header}.${payload}`);
  return `${header}.${payload}.${ttd}`;
}

function bacaToken(token) {
  const bagian = token.split('.');
  if (bagian.length !== 3) {
    throw buatError(401, 'Format token tidak valid');
  }
  const [header, payload, ttd] = bagian;
  if (!samaAman(ttd, tandaTangan(`${header}.${payload}`))) {
    throw buatError(401, 'Tanda tangan token tidak cocok');
  }
  const isi = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (isi.exp < Math.floor(Date.now() / 1000)) {
    throw buatError(401, 'Token sudah kedaluwarsa, silakan login kembali');
  }
  return isi;
}

function bacaPengguna(req) {
  const nilai = req.headers['authorization'];
  if (!nilai || !nilai.startsWith('Bearer ')) return null;
  return bacaToken(nilai.slice(7));
}

function wajibLogin(pengguna) {
  if (!pengguna) {
    throw buatError(401, 'Anda belum login. Kirim token melalui header Authorization');
  }
  return pengguna;
}

// Eksperimen 1: viewer ditambahkan — POST/PUT hanya admin & editor, DELETE hanya admin
function wajibRole(pengguna, roleYangBoleh) {
  wajibLogin(pengguna);
  if (!roleYangBoleh.includes(pengguna.role)) {
    throw buatError(403, `Role ${pengguna.role} tidak berhak melakukan tindakan ini`);
  }
  return pengguna;
}

// ============================================================
// EKSPERIMEN 3 — PEMBATASAN PERCOBAAN LOGIN
// catatan kegagalan login disimpan di memori (tidak di file)
// ============================================================
const gagalLogin   = new Map(); // username -> { jumlah, blokSampai }
const BATAS_GAGAL  = 3;
const DURASI_BLOK  = 60 * 1000; // 60 detik dalam ms

function cekRateLimit(username) {
  const catatan = gagalLogin.get(username);
  if (!catatan) return;
  if (catatan.blokSampai && Date.now() < catatan.blokSampai) {
    const sisaDetik = Math.ceil((catatan.blokSampai - Date.now()) / 1000);
    throw buatError(429, `Terlalu banyak percobaan login gagal. Coba lagi dalam ${sisaDetik} detik`);
  }
}

function catatGagal(username) {
  const catatan = gagalLogin.get(username) || { jumlah: 0, blokSampai: null };
  catatan.jumlah++;
  if (catatan.jumlah >= BATAS_GAGAL) {
    catatan.blokSampai = Date.now() + DURASI_BLOK;
    catatan.jumlah     = 0; // reset agar bisa dihitung ulang setelah blok berakhir
  }
  gagalLogin.set(username, catatan);
}

function resetGagal(username) {
  gagalLogin.delete(username);
}

// ============================================================
// LOGIKA VERSIONING — BENTUK V1 DAN V2
// ============================================================
async function bentukKeluar(versi, item) {
  if (versi === 'v2') {
    return item;
  }

  const regions = await bacaRegions();
  const region = regions.find((r) => r.id === item.regionId);
  return {
    id: item.id,
    name: item.name,
    region: region ? region.name : null,
    category: item.category
  };
}

async function bentukMasuk(versi, input) {
  if (versi === 'v2' || input === null || typeof input !== 'object') {
    return input;
  }

  const regions = await bacaRegions();
  const region = regions.find((r) => r.name === input.region);
  if (!region) {
    throw buatError(400, 'region wajib diisi dengan nama region yang tersedia');
  }
  return {
    name: input.name,
    category: input.category,
    regionId: region.id
  };
}

// ============================================================
// LOGIKA DESTINASI
// ============================================================
async function periksaDestinasi(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw buatError(400, 'Data destinasi harus berupa object');
  }
  const kurang = ['name', 'category'].filter(
    (field) => typeof input[field] !== 'string' || input[field].trim() === ''
  );
  if (kurang.length > 0) {
    throw buatError(400, `Field wajib belum diisi: ${kurang.join(', ')}`);
  }
  const regionId = Number(input.regionId);
  const regions  = await bacaRegions();
  if (!regions.some((r) => r.id === regionId)) {
    throw buatError(400, 'regionId wajib diisi dengan id region yang tersedia');
  }
  return {
    name:     input.name.trim(),
    category: input.category.trim(),
    regionId: regionId
  };
}

async function buatDestinasi(input) {
  const bersih = await periksaDestinasi(input);
  const data   = await bacaData();
  const idBaru = data.length === 0 ? 1 : Math.max(...data.map((d) => d.id)) + 1;
  const item   = { id: idBaru, ...bersih };
  data.push(item);
  await simpanData(data);
  return item;
}

// ============================================================
// HANDLER REST — DESTINATIONS
// ============================================================
async function daftarDestinasi(req, res, url, versi) {
  let data = await bacaData();
  const kategori = url.searchParams.get('category');
  if (kategori) {
    data = data.filter((item) => item.category === kategori);
  }

  // Eksperi 1: Filter regionId (hanya v2)
  if (versi === 'v2') {
    const regionId = Number(url.searchParams.get('regionId'));
    if (Number.isInteger(regionId) && regionId > 0) {
      data = data.filter((item) => item.regionId === regionId);
    }
  }

  const hasil = [];
  for (const item of data) {
    hasil.push(await bentukKeluar(versi, item));
  }
  kirimJSON(res, 200, hasil);
}

async function detailDestinasi(req, res, id, versi) {
  const data = await bacaData();
  const item = data.find((d) => d.id === id);
  if (!item) return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);
  kirimJSON(res, 200, await bentukKeluar(versi, item));
}

async function tambahDestinasi(req, res, versi) {
  // Pemeriksaan token - wajib login untuk tambah destinasi
  const pengguna = await bacaPengguna(req);
  if (!pengguna) {
    return kirimError(res, 401, 'Token tidak disertakan atau tidak sah');
  }
  
  const input = await bentukMasuk(versi, await bacaBody(req));
  const item = await buatDestinasi(input);
  res.setHeader('Location', `/${versi}/destinations/${item.id}`);
  kirimJSON(res, 201, await bentukKeluar(versi, item));
}

async function ubahDestinasi(req, res, id, versi) {
  const body = await bacaBody(req);
  const data = await bacaData();
  const index = data.findIndex((d) => d.id === id);
  if (index === -1) return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);

  const bersih = await periksaDestinasi(await bentukMasuk(versi, body));
  data[index] = { id: id, ...bersih };
  await simpanData(data);
  kirimJSON(res, 200, await bentukKeluar(versi, data[index]));
}

async function hapusDestinasi(req, res, id) {
  // Pemeriksaan token & role - hanya admin yang boleh hapus
  try {
    const pengguna = await bacaPengguna(req);
    if (!pengguna) {
      return kirimError(res, 401, 'Token tidak disertakan atau tidak sah');
    }
    
    console.log('DEBUG hapusDestinasi - pengguna:', pengguna); // DEBUG
    
    if (pengguna.role !== 'admin') {
      return kirimError(res, 403, 'Anda tidak memiliki akses untuk menghapus destinasi');
    }
    
    const data  = await bacaData();
    const index = data.findIndex((d) => d.id === id);
    if (index === -1) return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);
    data.splice(index, 1);
    await simpanData(data);
    res.writeHead(204);
    res.end();
  } catch (err) {
    console.error('ERROR hapusDestinasi:', err);
    kirimError(res, 401, 'Token tidak valid atau error: ' + err.message);
  }
}

// ============================================================
// HANDLER REST — REGIONS
// ============================================================
async function tanganiRegions(req, res, segmen) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
  }
  const regions = await bacaRegions();
  if (segmen.length === 1) return kirimJSON(res, 200, regions);
  const item = regions.find((r) => r.id === Number(segmen[1]));
  if (!item) return kirimError(res, 404, `Region dengan id ${segmen[1]} tidak ditemukan`);
  kirimJSON(res, 200, item);
}

// ============================================================
// HANDLER REST — LOGIN
// ============================================================
async function tanganiLogin(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return kirimError(res, 405, 'Endpoint /login hanya menerima method POST');
  }
  const input   = await bacaBody(req);
  const lengkap = input !== null
    && typeof input.username === 'string'
    && typeof input.password === 'string';
  if (!lengkap) {
    return kirimError(res, 400, 'Body harus memuat username dan password');
  }

  // Eksperimen 3: periksa rate limit sebelum proses login
  cekRateLimit(input.username);

  const isi  = await fs.readFile(USER_FILE, 'utf8');
  const user = JSON.parse(isi).find((u) => u.username === input.username);

  if (!user || !passwordCocok(input.password, user)) {
    // catat kegagalan (hanya jika username dikenali atau tidak — tetap dicatat)
    catatGagal(input.username);
    return kirimError(res, 401, 'Username atau password salah');
  }

  // Login berhasil — reset catatan gagal
  resetGagal(input.username);

  kirimJSON(res, 200, {
    token:    buatToken(user),
    tokenType: 'Bearer',
    expiresIn: MASA_TOKEN
  });
}

// ============================================================
// EKSPERIMEN 2 — ENDPOINT GET /me
// mengembalikan id, username, role, dan sisa masa berlaku token
// ============================================================
async function tanganiMe(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return kirimError(res, 405, 'Endpoint /me hanya menerima method GET');
  }
  const pengguna = wajibLogin(bacaPengguna(req));
  const sekarang = Math.floor(Date.now() / 1000);
  kirimJSON(res, 200, {
    id:             pengguna.sub,
    username:       pengguna.username,
    role:           pengguna.role,
    sisaDetik:      pengguna.exp - sekarang
  });
}

// ============================================================
// GRAPHQL — SCHEMA
// ============================================================
const schema = buildSchema(`
  type Destination {
    id: ID!
    name: String!
    category: String
    region: Region
  }

  type Region {
    id: ID!
    name: String!
    latitude: Float
    longitude: Float
    weather: Weather
  }

  type Weather {
    temperature: Float
    windSpeed:   Float @deprecated(reason: "Use windSpeedKmh instead")
    windSpeedKmh: Float
    time:        String
  }

  type Query {
    destinations: [Destination]
    destination(id: ID!): Destination
  }

  type Mutation {
    createDestination(
      name:     String!
      category: String!
      regionId: ID!
    ): Destination

    # Eksperimen 4: mutation updateDestination dan deleteDestination
    updateDestination(
      id:       ID!
      name:     String!
      category: String!
      regionId: ID!
    ): Destination

    deleteDestination(id: ID!): Boolean
  }
`);

// ============================================================
// GRAPHQL — FUNGSI PELENGKAP
// ============================================================
async function ambilCuaca(region) {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${region.latitude}&longitude=${region.longitude}`
    + '&current=temperature_2m,wind_speed_10m'
    + '&timezone=Asia/Makassar';
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Open-Meteo menjawab dengan status ${res.status}`);
  const hasil = await res.json();
  return {
    temperature: hasil.current.temperature_2m,
    windSpeed:   hasil.current.wind_speed_10m,
    windSpeedKmh: hasil.current.wind_speed_10m,
    time:        hasil.current.time
  };
}

function lengkapiRegion(region) {
  return { ...region, weather: () => ambilCuaca(region) };
}

function lengkapiDestinasi(item) {
  return {
    ...item,
    region: async () => {
      const regions = await bacaRegions();
      const region  = regions.find((r) => r.id === item.regionId);
      return region ? lengkapiRegion(region) : null;
    }
  };
}

// ============================================================
// GRAPHQL — RESOLVER
// ============================================================
const resolver = {};

resolver.destinations = async () => {
  const data = await bacaData();
  return data.map(lengkapiDestinasi);
};

resolver.destination = async ({ id }) => {
  const data = await bacaData();
  const item = data.find((d) => d.id === Number(id));
  if (!item) throw new Error(`Destinasi dengan id ${id} tidak ditemukan`);
  return lengkapiDestinasi(item);
};

// createDestination — wajib login, role admin atau editor
resolver.createDestination = async (args, context) => {
  wajibRole(context.pengguna, ['admin', 'editor']);
  const item = await buatDestinasi(args);
  return lengkapiDestinasi(item);
};

// Eksperimen 4: updateDestination — wajib login, role admin atau editor
resolver.updateDestination = async ({ id, ...input }, context) => {
  wajibRole(context.pengguna, ['admin', 'editor']);
  const data  = await bacaData();
  const index = data.findIndex((d) => d.id === Number(id));
  if (index === -1) throw new Error(`Destinasi dengan id ${id} tidak ditemukan`);
  const bersih    = await periksaDestinasi(input);
  data[index]     = { id: Number(id), ...bersih };
  await simpanData(data);
  return lengkapiDestinasi(data[index]);
};

// Eksperimen 4: deleteDestination — wajib login, role admin saja
resolver.deleteDestination = async ({ id }, context) => {
  wajibRole(context.pengguna, ['admin']);
  const data  = await bacaData();
  const index = data.findIndex((d) => d.id === Number(id));
  if (index === -1) throw new Error(`Destinasi dengan id ${id} tidak ditemukan`);
  data.splice(index, 1);
  await simpanData(data);
  return true;
};

// ============================================================
// GRAPHQL — HANDLER
// ============================================================
async function tanganiGraphQL(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return kirimError(res, 405, 'Endpoint /graphql hanya menerima method POST');
  }
  const pengguna = bacaPengguna(req);
  const body     = await bacaBody(req);
  if (body === null || typeof body.query !== 'string') {
    return kirimError(res, 400, 'Body harus berupa JSON yang memiliki field query');
  }
  const hasil = await graphql({
    schema:       schema,
    source:       body.query,
    rootValue:    resolver,
    contextValue: { pengguna }
  });
  kirimJSON(res, 200, hasil);
}

// ============================================================
// ROUTER
// ============================================================
async function router(req, res) {
  const url    = new URL(req.url, 'http://localhost');
  const segmen = url.pathname.split('/').filter(Boolean);

  // Lapisan 1: periksa API key untuk semua request
  const aplikasi = await periksaApiKey(req);
  console.log(`  aplikasi: ${aplikasi.client}`);

  // Endpoint /login
  if (segmen[0] === 'login' && segmen.length === 1) {
    return tanganiLogin(req, res);
  }

  // Eksperimen 2: endpoint /me
  if (segmen[0] === 'me' && segmen.length === 1) {
    return tanganiMe(req, res);
  }

  // Endpoint /graphql
  if (segmen[0] === 'graphql' && segmen.length === 1) {
    return tanganiGraphQL(req, res);
  }

  // Alamat REST bisa diawali versi (/v1/..., /v2/...) atau gunakan header x-api-version
  let versi = segmen[0];
  let alamat = segmen;

  if (versi !== 'v1' && versi !== 'v2') {
    // Coba baca dari header x-api-version
    const headerVer = req.headers['x-api-version'];
    if (headerVer === '1' || headerVer === '2') {
      versi = 'v' + headerVer;
      alamat = segmen;  // Semua segmen adalah alamat (tidak ada versi di URL)
    } else {
      return kirimError(res, 400, 'Gunakan /v1/... atau /v2/... atau header x-api-version: 1|2');
    }
  } else {
    alamat = segmen.slice(1);  // Versi ada di URL, skip yang pertama
  }

  // Tambahkan header Sunset jika menggunakan v1
  if (versi === 'v1') {
    res.setHeader('Sunset', new Date(V1_BERAKHIR).toUTCString());
  }

  // Endpoint /v2/regions (v1 tidak punya endpoint ini)
  if (versi === 'v2' && alamat[0] === 'regions' && alamat.length <= 2) {
    return tanganiRegions(req, res, alamat);
  }

  if (alamat[0] !== 'destinations' || alamat.length > 2) {
    return kirimError(res, 404, 'Endpoint tidak ditemukan');
  }

  // Endpoint koleksi: /v1/destinations dan /v2/destinations
  if (alamat.length === 1) {
    if (req.method === 'GET') return daftarDestinasi(req, res, url, versi);
    if (req.method === 'POST') {
      wajibRole(bacaPengguna(req), ['admin', 'editor']);
      return tambahDestinasi(req, res, versi);
    }
    res.setHeader('Allow', 'GET, POST');
    return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
  }

  // Endpoint item: /v1/destinations/:id dan /v2/destinations/:id
  const id = Number(alamat[1]);
  if (!Number.isInteger(id) || id < 1) {
    return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
  }

  if (req.method === 'GET') return detailDestinasi(req, res, id, versi);
  if (req.method === 'PUT') {
    wajibRole(bacaPengguna(req), ['admin', 'editor']);
    return ubahDestinasi(req, res, id, versi);
  }
  if (req.method === 'DELETE') {
    wajibRole(bacaPengguna(req), ['admin']);
    return hapusDestinasi(req, res, id);
  }
  res.setHeader('Allow', 'GET, PUT, DELETE');
  return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
}

// ============================================================
// SERVER
// ============================================================
const server = http.createServer(async (req, res) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  try {
    await router(req, res);
  } catch (err) {
    if (err.statusCode) {
      return kirimError(res, err.statusCode, err.message);
    }
    console.error(err);
    kirimError(res, 500, 'Terjadi kesalahan pada server');
  }
});

server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});

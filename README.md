# Praktikum 7: Dokumentasi OpenAPI dan Pengujian API dengan Postman

**Mata Kuliah:** Rekayasa API (F09252013)  
**Universitas:** Tadulako — Jurusan Teknologi Informasi  
**Tahun Ajaran:** 2026

---

## 👥 Tim Kelompok 7

| **Nama** | **Stambuk** | **Peran** |
|---|---|---|
| Linolian | F5512520060 | Koordinator & OpenAPI Setup |
| Abdul Aziz | F5512520065 | Test Case & Postman |
| Abdullah Hanif | F5512520055 | Dokumentasi & Analisis |
| Ryan Prasetya | F5512520053 | Validasi & Testing |
| Yusuf Satrio Yudho | F5512520070 | QA & Pelaporan |

---

## 📋 Deskripsi Praktikum

Praktikum 7 mengintegrasikan **dokumentasi REST API** sesuai standar **OpenAPI Specification 3.0.3** dengan **pengujian otomatis** menggunakan Postman Collection Runner. Tujuannya memastikan dokumentasi API selalu sinkron dengan implementasi sesungguhnya.

### Objek Studi

**API Wisata Sulawesi Tengah (v2)** — REST API untuk data destinasi wisata dengan fitur:
- ✅ Autentikasi (API key)
- ✅ Otorisasi (token JWT)
- ✅ Role-Based Access Control (editor vs admin)
- ✅ Error handling (401, 403, 404, dsb)

---

## 📁 Struktur Repository

```
praktikum-7-github/
├── README.md                          ← File ini
├── openapi.yaml                       ← Dokumentasi OpenAPI 3.0.3
├── server.js                          ← Implementasi API (Node.js)
├── data/
│   ├── destinations.json              ← Data destinasi (5 item)
│   ├── users.json                     ← Data user (editor + admin)
│   └── api-keys.json                  ← Daftar API key valid
└── package.json                       ← Dependencies
```

---

## 🚀 Quick Start

### 1. Clone Repository

```bash
git clone https://github.com/[username]/praktikum-7-openapi-postman.git
cd praktikum-7-openapi-postman
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Jalankan Server

```bash
node server.js
```

Jika berhasil, output:
```
Kelompok 7 — Linolian (F5512520060) | Abdul Aziz (F5512520065) | ...
Server berjalan di http://localhost:7777
```

### 4. Testing di Postman/Bruno

**Import dari openapi.yaml:**
1. Buka Postman → Import
2. Pilih `openapi.yaml`
3. Postman otomatis membuat collection

Atau **import collection yang sudah jadi** (download dari folder lokal yang terpisah).

### 5. Validasi di Swagger Editor

1. Buka https://editor.swagger.io
2. File → Import File
3. Pilih `openapi.yaml`
4. Panel kanan menampilkan dokumentasi visual

---

## ✅ Test Case (8 Total)

| TC | Nama | Method | Endpoint | Expected Status | Type |
|----|------|--------|----------|---|---|
| TC1 | Daftar Destinasi | GET | /v2/destinations | 200 | ✅ Positif |
| TC2 | Destinasi Tidak Ditemukan | GET | /v2/destinations/9999 | 404 | ⚠️ Negatif |
| TC3 | Login Editor | POST | /login | 200 | ✅ Positif |
| TC4 | Tambah Tanpa Token | POST | /v2/destinations | 401 | ⚠️ Negatif |
| TC5 | Tambah Dengan Token | POST | /v2/destinations | 201 | ✅ Positif |
| TC6 | Hapus Oleh Editor | DELETE | /v2/destinations/{id} | 403 | ⚠️ Negatif |
| TC7 | Login Admin | POST | /login | 200 | ✅ Positif |
| TC8 | Hapus Oleh Admin | DELETE | /v2/destinations/{id} | 204 | ✅ Positif |

**Hasil:** 13 assertion lolos ✅

---

## 🔐 Kredensial Testing

### API Key (Valid)
```
sulteng-mobile-7f3a9c21
sulteng-web-b84d1e06
```

### User Accounts

| Username | Password | Role |
|---|---|---|
| `editor` | `kaledo2026` | Editor (read, create) |
| `admin` | `admin2026` | Admin (all operations) |

---

## 📚 Endpoint Utama

| Method | Endpoint | Deskripsi |
|---|---|---|
| `POST` | `/login` | Login dan dapatkan token |
| `GET` | `/v2/destinations` | Daftar semua destinasi |
| `GET` | `/v2/destinations/{id}` | Detail destinasi |
| `POST` | `/v2/destinations` | Tambah destinasi (perlu token) |
| `DELETE` | `/v2/destinations/{id}` | Hapus destinasi (admin only) |

---

## 📖 Dokumentasi Lengkap

**File `openapi.yaml` mencakup:**
- 6 operasi (1 login + 5 destinasi)
- 2 skema keamanan (API key + Bearer token)
- 4 schema data lengkap
- Error handling untuk semua status code

---

## 👨‍💻 Kontribusi

| Anggota | Kontribusi |
|---|---|
| **Linolian** | Setup server.js, openapi.yaml, koordinasi |
| **Abdul Aziz** | Test case setup, Postman collection |
| **Abdullah Hanif** | Dokumentasi, analisis, laporan |
| **Ryan Prasetya** | Validasi & debugging |
| **Yusuf Satrio Yudho** | QA & testing |

---

## 📄 Lisensi

Praktikum ini adalah bagian dari **Mata Kuliah Rekayasa API** di Universitas Tadulako. Kode dan dokumentasi dapat digunakan untuk keperluan akademik.

---

## 📞 Kontak

- **Koordinator Kelompok 7:** Linolian (F5512520060)
- **Dosen Pengampu:** Rizka Ardiansyah, S.Kom., M.Kom.

---

**Repository:** https://github.com/[username]/praktikum-7-openapi-postman


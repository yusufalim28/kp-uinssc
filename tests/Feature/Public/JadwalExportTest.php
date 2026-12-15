<?php

use App\Models\Dosen;
use App\Models\Fakultas;
use App\Models\JadwalPraktikum;
use App\Models\MataKuliah;
use App\Models\ProgramStudi;
use App\Models\RuangPraktikum;
use App\Models\TahunAkademik;

test('export pdf berhasil mengunduh file pdf termasuk untuk jadwal tanpa kelas', function () {
    $ta = TahunAkademik::factory()->create(['is_aktif' => true]);
    $fakultas = Fakultas::factory()->create();
    $prodi = ProgramStudi::factory()->create(['fakultas_id' => $fakultas->id]);
    $ruang = RuangPraktikum::factory()->create(['fakultas_id' => $fakultas->id, 'status' => 'aktif']);
    $dosen = Dosen::factory()->create();
    $mk = MataKuliah::factory()->create(['program_studi_id' => $prodi->id]);

    JadwalPraktikum::factory()->create([
        'mata_kuliah_id' => $mk->id,
        'kelas_id' => null,
        'dosen_id' => $dosen->id,
        'ruang_praktikum_id' => $ruang->id,
        'tahun_akademik_id' => $ta->id,
        'status' => 'aktif',
    ]);

    $response = $this->get(route('jadwal.export.pdf', [
        'tahun_akademik_id' => $ta->id,
        'program_studi_id' => $prodi->id,
    ]));

    $response->assertSuccessful();
    expect($response->headers->get('content-type'))->toContain('application/pdf');
});

test('export excel berhasil mengunduh file xlsx termasuk untuk jadwal tanpa kelas', function () {
    $ta = TahunAkademik::factory()->create(['is_aktif' => true]);
    $fakultas = Fakultas::factory()->create();
    $prodi = ProgramStudi::factory()->create(['fakultas_id' => $fakultas->id]);
    $ruang = RuangPraktikum::factory()->create(['fakultas_id' => $fakultas->id, 'status' => 'aktif']);
    $dosen = Dosen::factory()->create();
    $mk = MataKuliah::factory()->create(['program_studi_id' => $prodi->id]);

    JadwalPraktikum::factory()->create([
        'mata_kuliah_id' => $mk->id,
        'kelas_id' => null,
        'dosen_id' => $dosen->id,
        'ruang_praktikum_id' => $ruang->id,
        'tahun_akademik_id' => $ta->id,
        'status' => 'aktif',
    ]);

    $response = $this->get(route('jadwal.export.excel', [
        'tahun_akademik_id' => $ta->id,
        'program_studi_id' => $prodi->id,
    ]));

    $response->assertSuccessful();
});

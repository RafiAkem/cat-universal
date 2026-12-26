// Plain explanations of what parts do. Shown when someone taps a part on a board.
import type { PartType } from './circuit'

export type Info = { ref: string; name: string; note: string; what: string; purpose: string; links?: { pin: string; to: string }[]; now?: string }
export const kinds: Record<PartType, string> = {
  resistor: 'Resistor menahan arus supaya tidak terlalu besar. Boleh dipasang terbalik.',
  capacitor: 'Kapasitor menyimpan listrik sebentar, untuk menstabilkan tegangan atau mengatur waktu.',
  led: 'LED menyala saat arus mengalir dari A ke K. Tidak menyala kalau terbalik.',
  diode: 'Dioda hanya mengalirkan arus satu arah, dari A ke K.',
  npn: 'Transistor bekerja seperti saklar. Arus kecil di B menyalakan arus yang lebih besar dari C ke E.',
  ne555: 'NE555 adalah IC pengatur waktu. Biasanya dipakai untuk membuat kedipan atau jeda.',
  optocoupler: 'Optocoupler meneruskan sinyal lewat cahaya, jadi kedua sisinya tidak tersambung listrik.',
  connector: 'Konektor adalah tempat menyambung kabel dari luar papan.',
  pnp: 'Transistor PNP bekerja seperti saklar di sisi plus. Menyala saat B ditarik ke arah ground.',
  nmos: 'MOSFET bekerja seperti saklar. Tegangan di G menyalakan arus dari D ke S, tanpa menghabiskan arus.',
  zener: 'Dioda zener menahan tegangan di nilai tertentu. Dipasang terbalik, K ke arah plus.',
  schottky: 'Dioda schottky mengalirkan arus satu arah dan hanya memakan sedikit tegangan.',
  rectifier: 'Dioda 1N4007 mengalirkan arus satu arah dan kuat sampai 1 A.',
  regulator: 'Regulator mengubah tegangan yang lebih tinggi menjadi 5 V yang stabil.',
  opamp: 'LM358 berisi dua penguat. Dipakai untuk memperbesar atau membandingkan tegangan.',
  fastopto: 'Optocoupler cepat meneruskan data lewat cahaya, jadi kedua sisinya tidak tersambung listrik.',
  trimmer: 'Trimpot adalah resistor yang bisa diputar, untuk menyetel rangkaian.',
  ft232: 'FT232RL menghubungkan komputer lewat USB dengan sinyal serial TTL, yaitu TXD dan RXD.',
  button: 'Tombol menyambungkan A dan B selama ditekan.',
}
const fast = 'Optocoupler cepat. Meneruskan data lewat cahaya, jadi komputer dan radio tidak tersambung listrik.'
const jumper = 'Jumper adalah saklar kecil. Tutupnya menyambung dua pin.'
const R = kinds.resistor, C = kinds.capacitor, Q = kinds.npn, U = kinds.optocoupler, J = kinds.connector
/** The fixed CAT board, from the netlist in hardware/universal.circuit.tsx: [what it is, what it does here]. */
export const board: Record<string, [string, string]> = {
  J1: [J, 'Ke modul USB serial di komputer: 5 V, GND, TXD, RXD, RTS, dan DTR.'], J2: [J, 'Ke kabel radio. Pin 1 sampai 8 sama dengan P2.'],
  P1: [J, 'Sinyal dari papan. Sambungkan ke P2 dengan kabel jumper sesuai radio.'], P2: [J, 'Pin radio 1 sampai 8. Setiap pin diteruskan ke J2.'],
  JP1: [jumper, 'Memilih logika data ke radio: N normal, I terbalik.'], JP2: [jumper, 'Memilih logika data dari radio: N normal, I terbalik.'],
  JP3: [jumper, 'Menggabungkan DATA IN dan DATA OUT untuk radio satu kabel seperti Icom CI-V.'], JP4: [jumper, 'Menyambungkan pull-up 5 V ke DATA IN. Lepas untuk radio 3,3 V.'],
  U1: [fast, 'Meneruskan data dari komputer ke radio.'], U2: [fast, 'Meneruskan data dari radio ke komputer.'],
  U3: [U, 'Menarik PTT radio ke ground saat program menyalakan RTS.'], U4: [U, 'Menarik KEY radio ke ground saat program menyalakan DTR.'],
  PS1: ['Modul daya terisolasi. Membuat 5 V baru yang terpisah dari 5 V komputer.', 'Memberi daya ke sisi radio.'],
  Q1: [Q, 'Menyalakan LED di dalam U1 mengikuti TXD komputer.'], Q2: [Q, 'Membalik data ke radio untuk pilihan I di JP1.'], Q3: [Q, 'Mengirim data ke pin DATA IN radio.'],
  Q4: [Q, 'Menerima data dari pin DATA OUT radio.'], Q5: [Q, 'Membalik data dari radio untuk pilihan I di JP2.'], Q6: [Q, 'Menyalakan LED di dalam U2 mengikuti data radio.'],
  D1: [kinds.diode, 'Melindungi Q4 dari tegangan negatif di DATA OUT.'],
  C1: [C, 'Menstabilkan 5 V di sisi komputer.'], C2: [C, 'Menstabilkan 5 V di sisi radio.'], C3: [C, 'Cadangan daya 5 V di sisi komputer.'], C4: [C, 'Cadangan daya 5 V di sisi radio.'],
  R1: [R, 'Membatasi arus dari TXD ke Q1.'], R2: [R, 'Membatasi arus LED di dalam U1.'], R3: [R, 'Menahan keluaran U1 di 5 V saat tidak aktif.'],
  R4: [R, 'Membatasi arus ke Q2.'], R5: [R, 'Menahan keluaran Q2 di 5 V saat tidak aktif.'], R6: [R, 'Membatasi arus dari JP1 ke Q3.'], R7: [R, 'Pull-up 5 V untuk DATA IN, lewat JP4.'],
  R8: [R, 'Membatasi arus dari DATA OUT ke Q4.'], R9: [R, 'Menjaga Q4 tetap mati saat tidak ada sinyal.'], R10: [R, 'Menahan RXD komputer di 5 V saat tidak aktif.'],
  R11: [R, 'Membatasi arus LED di dalam U3 untuk PTT.'], R12: [R, 'Membatasi arus LED di dalam U4 untuk KEY.'], R13: [R, 'Menahan keluaran Q4 di 5 V saat tidak aktif.'],
  R14: [R, 'Membatasi arus ke Q5.'], R15: [R, 'Menahan keluaran Q5 di 5 V saat tidak aktif.'], R16: [R, 'Membatasi arus dari JP2 ke Q6.'], R17: [R, 'Membatasi arus LED di dalam U2.'],
}

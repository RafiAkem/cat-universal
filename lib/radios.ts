export type Signal = 'GND1' | 'DIN' | 'DOUT' | 'PTT' | 'LINK1' | 'LINK2'
export type Jumpers = [number, number, number, number]
export type Radio = {
  id: string; name: string; models: string; plug: string; baud: number; format: string
  patch: { from: Signal; pin: number; note: string }[]
  jumpers: Jumpers; ascii: boolean; ptt: string; warn: string
  command: string; reply: string; sources: { label: string; url: string }[]
}
export const signalName: Record<Signal, string> = { GND1: 'GND', DIN: 'DATA IN', DOUT: 'DATA OUT', PTT: 'PTT', LINK1: 'LINK', LINK2: 'LINK' }
export const wireColor: Record<Signal, string> = { GND1: '#2b2f36', DIN: '#d9622b', DOUT: '#12806f', PTT: '#b42318', LINK1: '#c79a1e', LINK2: '#c79a1e' }

export const radios: Radio[] = [
  {
    id: 'kenwood', name: 'Kenwood ACC1', models: 'TS-450, TS-690, TS-850', plug: 'DIN 6 pin, soket ACC1', baud: 4800, format: '8N2', ascii: true,
    patch: [
      { from: 'GND1', pin: 1, note: 'Ground' }, { from: 'DOUT', pin: 2, note: 'TXD radio' }, { from: 'DIN', pin: 3, note: 'RXD radio' },
      { from: 'LINK1', pin: 4, note: 'CTS radio' }, { from: 'LINK2', pin: 5, note: 'RTS radio' },
    ],
    jumpers: [1, 1, 0, 1], ptt: 'Soket ACC1 tidak punya pin PTT. Pakai perintah CAT, atau sambungkan PTT ke soket lain setelah tegangannya diukur.',
    warn: 'Kenwood yang punya port RS-232 DB9 atau USB tidak perlu papan ini.', command: 'Tanya frekuensi', reply: '7.074.000 Hz',
    sources: [{ label: 'Manual Kenwood TS-450/690', url: 'https://manuals.jvckenwood.com/download/files/B62-0098-00_01.pdf' }, { label: 'Pinout TS-850', url: 'https://coilgun.info/hamradio/cat-control.htm' }],
  },
  {
    id: 'yaesu6', name: 'Yaesu 6 pin', models: 'FT-890, FT-900', plug: 'Mini-DIN 6 pin, soket CAT', baud: 4800, format: '8N2', ascii: false,
    patch: [
      { from: 'GND1', pin: 1, note: 'Ground' }, { from: 'DOUT', pin: 2, note: 'Serial out' }, { from: 'DIN', pin: 3, note: 'Serial in' }, { from: 'PTT', pin: 4, note: 'PTT' },
    ],
    jumpers: [0, 0, 0, 1], ptt: 'RTS dari program menyalakan PTT lewat pin 4.',
    warn: 'Soket 6 pin bertulisan DATA atau PACKET bukan soket CAT.', command: 'Data uji 5 byte', reply: 'Data uji 5 byte',
    sources: [{ label: 'Catatan pinout CAT Yaesu', url: 'https://qsl.net/w/w7lk/misc%20pdf%20files/Ham%20Radio%20PDFs/All_YAESU_mods.pdf' }, { label: 'Kabel FT-890/900', url: 'https://forum.digirig.net/t/cables-for-yaesu-ft-890-yaesu-ft-900/1189.md' }],
  },
  {
    id: 'yaesu8', name: 'Yaesu 8 pin', models: 'FT-817, FT-857, FT-897', plug: 'Mini-DIN 8 pin, soket ACC atau CAT/LINEAR', baud: 38400, format: '8N2', ascii: false,
    patch: [{ from: 'GND1', pin: 3, note: 'Ground' }, { from: 'DOUT', pin: 4, note: 'TXD radio' }, { from: 'DIN', pin: 5, note: 'RXD radio' }],
    jumpers: [0, 0, 0, 1], ptt: 'Pakai perintah CAT untuk PTT. TX GND di pin 2 adalah output radio, jangan dipakai sebagai input PTT.',
    warn: 'Pin 1 berisi 13,8 V. Jangan disambungkan ke papan.', command: 'Tanya frekuensi', reply: '14.074.000 Hz, USB',
    sources: [{ label: 'Manual Yaesu FT-817', url: 'https://yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FT-817_OM.pdf' }, { label: 'Pinout FT-8x7', url: 'https://f6czv.fr/wp-content/uploads/2020/07/FT-8x7-interface-box.pdf' }],
  },
  {
    id: 'icom', name: 'Icom CI-V', models: 'Icom dengan soket REMOTE', plug: 'Mono 3,5 mm, soket REMOTE', baud: 19200, format: '8N1', ascii: false,
    patch: [{ from: 'DOUT', pin: 1, note: 'Ujung plug (tip)' }, { from: 'GND1', pin: 2, note: 'Badan plug (sleeve)' }],
    jumpers: [0, 0, 1, 0], ptt: 'Soket REMOTE hanya membawa data. Pakai perintah CI-V jika radio mendukung, atau soket PTT terpisah.',
    warn: 'Komputer ikut menerima perintahnya sendiri. Itu normal untuk CI-V.', command: 'Tanya frekuensi (alamat 58)', reply: '14.074.000 Hz',
    sources: [{ label: 'Cara kerja CI-V', url: 'https://plicht.de/ci-v/principle-of-operation' }],
  },
]
export const jumperInfo = [
  { name: 'JP1', label: 'Data ke radio', help: 'Sebagian radio membaca data secara terbalik.', options: [['N', 'normal'], ['I', 'terbalik']] },
  { name: 'JP2', label: 'Data dari radio', help: 'Sebagian radio mengirim data secara terbalik.', options: [['N', 'normal'], ['I', 'terbalik']] },
  { name: 'JP3', label: 'Satu kabel data', help: 'Dipasang hanya untuk radio dengan satu jalur data, seperti Icom CI-V.', options: [['Lepas', ''], ['Pasang', '']] },
  { name: 'JP4', label: 'Pull-up 5\u00a0V', help: 'Menahan jalur data ke radio di 5 V. Lepas untuk radio 3,3 V.', options: [['Lepas', ''], ['Pasang', '']] },
]
/** Spells out a serial format such as 8N2 the way radio menus show it. */
export const spellFormat = (f: string) => { const m = f.match(/^([5-9])([NEO])([12])$/); return m && `${m[1]} bit data, parity ${{ N: 'none', E: 'even', O: 'odd' }[m[2]]}, ${m[3]} stop bit` }

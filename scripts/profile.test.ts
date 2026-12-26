import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, matchBuiltIn, type Extracted, type Pin } from '../lib/profile.ts'
import { radios } from '../lib/radios.ts'
const src = 'TTL level. Negative logic. 4800 bps. Pin 1 GND. Pin 2 TXD output. Pin 3 RXD input. Pin 4 CTS input. Pin 5 RTS output. Pin 6 +13.8 V. Idle high.'
const pin = (p: number, role: Pin['role'], quote: string): Pin => ({ pin: p, label: quote.split(' ')[2] ?? '', role, direction_stated: true, quote })
const base = (): Extracted => ({ radio: 'X', plug: 'DIN', pins: [pin(1, 'ground', 'Pin 1 GND'), pin(2, 'data_from_radio', 'Pin 2 TXD output'), pin(3, 'data_to_radio', 'Pin 3 RXD input'), pin(4, 'handshake_to_radio', 'Pin 4 CTS input'), pin(5, 'handshake_from_radio', 'Pin 5 RTS output')], pin_numbers_printed: true, socket_purpose: 'control', level: 'ttl_5v', level_quote: 'TTL level', logic: 'inverted', logic_quote: 'Negative logic', wiring: 'two_wire', baud: 4800, baud_quote: '4800 bps', format: '8N2' })
const stop = (name: string, change: (x: Extracted) => void, want: RegExp, s: string | null = src) => test(name, () => { const x = base(); change(x); const r = evaluate(x, s); assert.equal(r.ok, false); assert.equal(r.radio, null); assert.match(r.problems.join(' '), want) })
test('matches the verified Kenwood profile', () => { const r = evaluate(base(), src), k = radios[0]; assert.deepEqual(r.problems, []); assert.deepEqual(r.radio!.jumpers, k.jumpers); assert.deepEqual(r.radio!.patch.map((p) => [p.from, p.pin]).sort(), k.patch.map((p) => [p.from, p.pin]).sort()) })
test('one wire bus', () => { const x = base(); x.wiring = 'one_wire'; x.logic = 'normal'; x.logic_quote = 'Idle high'; x.pins = [x.pins[0], pin(2, 'data_bidirectional', 'Pin 2 TXD output')]; assert.deepEqual(evaluate(x, src).radio!.jumpers, [0, 0, 1, 0]) })
test('wire count follows from the pins', () => { const x = base(); x.wiring = 'unknown'; assert.equal(evaluate(x, src).ok, true); x.pins.splice(2, 1); assert.equal(evaluate(x, src).ok, false) })
test('mono plug needs no printed numbers, but tip and sleeve must not be swapped', () => {
  const s = src + ' Tip: CI-V data. Sleeve: ground.', x = base(); x.pin_numbers_printed = false; x.plug = '3.5 mm mono plug'; x.wiring = 'one_wire'; x.logic = 'normal'; x.logic_quote = 'Idle high'
  x.pins = [{ ...pin(1, 'data_bidirectional', 'Tip: CI-V data'), label: 'Tip' }, { ...pin(2, 'ground', 'Sleeve: ground'), label: 'Sleeve' }]
  assert.equal(evaluate(x, s).ok, true); x.pins[0].pin = 2; x.pins[1].pin = 1; assert.equal(evaluate(x, s).ok, false)
})
test('image source leaves quotes for the user', () => { const r = evaluate(base(), null); assert.equal(r.ok, true); assert(r.facts.every((f) => f.found === null)) })
stop('made up quote', (x) => { x.pins[1].quote = 'Pin 2 data output line' }, /Kutipan/)
stop('empty quote', (x) => { x.logic_quote = '' }, /Kutipan/)
stop('high voltage pin', (x) => { x.pins[2] = pin(6, 'data_to_radio', 'Pin 6 +13.8 V') }, /di atas 5 V/)
stop('duplicate pin', (x) => { x.pins[2].pin = 2 }, /dua kali/)
stop('ambiguous direction', (x) => { x.pins[1].direction_stated = false }, /Arah data/)
stop('unnumbered drawing', (x) => { x.pin_numbers_printed = false }, /Nomor pin/, null)
stop('audio socket', (x) => { x.socket_purpose = 'audio' }, /soket audio/)
stop('unknown socket', (x) => { x.socket_purpose = 'unknown' }, /kontrol komputer/)
stop('rs232', (x) => { x.level = 'rs232' }, /RS-232/)
stop('usb', (x) => { x.level = 'usb' }, /USB/)
stop('3.3 V', (x) => { x.level = 'ttl_3v3' }, /3,3 V/)
stop('unknown logic', (x) => { x.logic = 'unknown' }, /Logika/)
stop('missing ground', (x) => { x.pins.shift() }, /ground/)
stop('pin out of range', (x) => { x.pins[1].pin = 9 }, /di luar konektor/)
stop('missing baud', (x) => { x.baud = null }, /Baud/)
stop('contradicting wiring', (x) => { x.wiring = 'one_wire' }, /bertentangan/, null)
test('built-in match', () => { assert.equal(matchBuiltIn('Interface CAT untuk Yaesu FT-857, ada PTT', radios)?.id, 'yaesu8'); assert.equal(matchBuiltIn('kenwood ts 850', radios)?.id, 'kenwood'); assert.equal(matchBuiltIn('FT-8900', radios), null); assert.equal(matchBuiltIn('FT-991A', radios), null) })

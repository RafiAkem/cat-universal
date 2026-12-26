import { bc547, cny17, d4148 } from "./parts"

// Universal isolated CAT interface for radios with TTL-level CAT ports.
// Pin mapping: patch wires from P1 (signals) to P2 (radio pins).
// JP1/JP2: data polarity (N normal, I inverted). JP3: one-wire bus. JP4: pull-up.
const n137 = `
.subckt N137M A K GND VO VE VCC
DL A KI DIR
VS KI K 0
BX X 0 V = 1/(1+exp(-(I(VS)-0.003)/0.0002))
RX X Y 1k
CX Y 0 50p
SO VO GND Y 0 SWO
RVE VE VCC 20k
RVC VCC GND 700
.model DIR D(IS=1e-17 N=1.6 RS=3)
.model SWO SW(VT=0.5 VH=0.05 RON=25 ROFF=10Meg)
.ends N137M
`
const dcdc = `
.subckt B0505M GNDI VIN GNDO VO
RI VIN GNDI 100
VS X GNDO 5
RS X VO 1
.ends B0505M
`
const Fast = (p: any) => (
  <chip footprint="dip8" manufacturerPartNumber="6N137" noConnect={["NC1", "NC4"]}
    pinLabels={{ pin1: "NC1", pin2: "A", pin3: "K", pin4: "NC4", pin5: "GND", pin6: "VO", pin7: "VE", pin8: "VCC" }}
    spiceModel={<spicemodel source={n137} />} {...p} />
)
const Slow = (p: any) => (
  <chip footprint="dip6" manufacturerPartNumber="CNY17-4" noConnect={["NC", "B"]}
    pinLabels={{ pin1: "A", pin2: "K", pin3: "NC", pin4: "E", pin5: "C", pin6: "B" }}
    spiceModel={<spicemodel source={cny17} />} {...p} />
)
const Q = (p: any) => (
  <chip footprint="to92_inline_p2.54mm_id0.8mm_od1.5mm" manufacturerPartNumber="BC547B" pinLabels={{ pin1: "C", pin2: "B", pin3: "E" }}
    spiceModel={<spicemodel source={bc547.replace("TR=10n", "TR=100n")} />} {...p} />
)
const R = (p: any) => <resistor footprint="axial_p10.16mm_id0.8mm_od1.6mm" {...p} />
const C = (p: any) => <capacitor footprint="axial_p5mm_id0.8mm_od1.6mm" {...p} />
const H = (p: any) => <pinheader footprint={`pinrow${p.pinCount}`} {...p} />

const wires: [string, string][] = [
  // PC side
  ["J1.VCC", "net.V5P"], ["J1.GND", "net.GND"], ["C1.pin1", "net.V5P"], ["C1.pin2", "net.GND"], ["C3.pin1", "net.V5P"], ["C3.pin2", "net.GND"],
  ["PS1.VIN", "net.V5P"], ["PS1.GNDI", "net.GND"],
  ["J1.TXD", "R1.pin1"], ["R1.pin2", "Q1.B"], ["Q1.E", "net.GND"], ["Q1.C", "U1.K"], ["R2.pin1", "net.V5P"], ["R2.pin2", "U1.A"],
  ["U2.VCC", "net.V5P"], ["U2.VE", "net.V5P"], ["U2.GND", "net.GND"], ["U2.VO", "J1.RXD"], ["R10.pin1", "net.V5P"], ["R10.pin2", "J1.RXD"],
  ["R11.pin1", "net.V5P"], ["R11.pin2", "U3.A"], ["U3.K", "J1.RTS"], ["R12.pin1", "net.V5P"], ["R12.pin2", "U4.A"], ["U4.K", "J1.DTR"],
  // Radio side supply
  ["PS1.VO", "net.V5R"], ["PS1.GNDO", "net.RCOM"], ["C2.pin1", "net.V5R"], ["C2.pin2", "net.RCOM"], ["C4.pin1", "net.V5R"], ["C4.pin2", "net.RCOM"],
  // PC to radio
  ["U1.VCC", "net.V5R"], ["U1.VE", "net.V5R"], ["U1.GND", "net.RCOM"], ["U1.VO", "JP1.N"], ["R3.pin1", "net.V5R"], ["R3.pin2", "U1.VO"],
  ["R4.pin1", "U1.VO"], ["R4.pin2", "Q2.B"], ["Q2.E", "net.RCOM"], ["Q2.C", "JP1.I"], ["R5.pin1", "net.V5R"], ["R5.pin2", "Q2.C"],
  ["JP1.COM", "R6.pin1"], ["R6.pin2", "Q3.B"], ["Q3.E", "net.RCOM"], ["Q3.C", "net.DIN"], ["R7.pin1", "net.V5R"], ["R7.pin2", "JP4.A"], ["JP4.B", "net.DIN"],
  // Radio to PC
  ["R8.pin1", "net.DOUT"], ["R8.pin2", "Q4.B"], ["R9.pin1", "Q4.B"], ["R9.pin2", "net.RCOM"], ["D1.cathode", "Q4.B"], ["D1.anode", "net.RCOM"],
  ["Q4.E", "net.RCOM"], ["Q4.C", "JP2.N"], ["R13.pin1", "net.V5R"], ["R13.pin2", "Q4.C"], ["R14.pin1", "Q4.C"], ["R14.pin2", "Q5.B"],
  ["Q5.E", "net.RCOM"], ["Q5.C", "JP2.I"], ["R15.pin1", "net.V5R"], ["R15.pin2", "Q5.C"], ["JP2.COM", "R16.pin1"], ["R16.pin2", "Q6.B"],
  ["Q6.E", "net.RCOM"], ["Q6.C", "U2.K"], ["R17.pin1", "net.V5R"], ["R17.pin2", "U2.A"],
  // Radio connector and patch field
  ["JP3.A", "net.DIN"], ["JP3.B", "net.DOUT"], ["P1.DIN", "net.DIN"], ["P1.DOUT", "net.DOUT"], ["P1.PTT", "U3.C"], ["P1.KEY", "U4.C"],
  ["P1.GND1", "net.RCOM"], ["P1.GND2", "net.RCOM"], ["U3.E", "net.RCOM"], ["U4.E", "net.RCOM"], ["P1.LINK1", "P1.LINK2"],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`P2.R${i}`, `J2.R${i}`] as [string, string]),
]
const sel = (s: string) => (s.startsWith("net.") ? s : `.${s.replace(".", " > .")}`)
const pins8 = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `R${i}`)

export default () => (
  <board width="100mm" height="72mm" minTraceWidth="0.35mm">
    <H name="J1" pinCount={6} pinLabels={["VCC", "GND", "TXD", "RXD", "RTS", "DTR"]} pcbX={-46} pcbY={2} pcbRotation={-90} />
    <R name="R1" resistance="4.7k" pcbX={-37} pcbY={31} />
    <R name="R2" resistance="390" pcbX={-24.5} pcbY={31} />
    <Q name="Q1" pcbX={-31} pcbY={24} />
    <Fast name="U1" pcbX={-14} pcbY={23} />
    <R name="R10" resistance="2.2k" pcbX={-29} pcbY={14} />
    <C name="C1" capacitance="100nF" pcbX={-26} pcbY={6} />
    <Fast name="U2" pcbX={-14} pcbY={9} pcbRotation={180} />
    <R name="R11" resistance="1k" pcbX={-29} pcbY={-3} />
    <Slow name="U3" pcbX={-14} pcbY={-5} />
    <R name="R12" resistance="1k" pcbX={-29} pcbY={-15} />
    <Slow name="U4" pcbX={-14} pcbY={-17} />
    <C name="C3" capacitance="10uF" polarized footprint="axial_p2.5mm_id0.8mm_od1.6mm" pcbX={-29} pcbY={-28} />
    <chip name="PS1" footprint="pinrow4" manufacturerPartNumber="B0505S-1W" pinLabels={{ pin1: "GNDI", pin2: "VIN", pin3: "GNDO", pin4: "VO" }}
      pcbX={-14} pcbY={-30} spiceModel={<spicemodel source={dcdc} />} />
    <C name="C4" capacitance="10uF" polarized footprint="axial_p2.5mm_id0.8mm_od1.6mm" pcbX={0} pcbY={-28} />
    <C name="C2" capacitance="100nF" pcbX={-3} pcbY={32} />

    <R name="R3" resistance="2.2k" pcbX={8} pcbY={32} />
    <R name="R4" resistance="10k" pcbX={0} pcbY={26} />
    <Q name="Q2" pcbX={11} pcbY={25} />
    <R name="R5" resistance="4.7k" pcbX={21} pcbY={32} />
    <H name="JP1" pinCount={3} pinLabels={["N", "COM", "I"]} pcbX={21} pcbY={25} />
    <R name="R6" resistance="10k" pcbX={34} pcbY={32} />
    <Q name="Q3" pcbX={34} pcbY={25} />
    <R name="R7" resistance="4.7k" pcbX={29} pcbY={18} />
    <H name="JP4" pinCount={2} pinLabels={["A", "B"]} pcbX={40} pcbY={18} />

    <R name="R17" resistance="390" pcbX={0} pcbY={17} />
    <Q name="Q6" pcbX={-1} pcbY={10} />
    <R name="R16" resistance="10k" pcbX={0} pcbY={3} />
    <H name="JP2" pinCount={3} pinLabels={["N", "COM", "I"]} pcbX={10} pcbY={9} />
    <R name="R15" resistance="4.7k" pcbX={14} pcbY={16} />
    <Q name="Q5" pcbX={20} pcbY={9} />
    <R name="R14" resistance="10k" pcbX={14} pcbY={2} />
    <R name="R13" resistance="4.7k" pcbX={14} pcbY={-4} />
    <Q name="Q4" pcbX={15} pcbY={-11} />
    <R name="R8" resistance="47k" pcbX={15} pcbY={-18} />
    <R name="R9" resistance="100k" pcbX={15} pcbY={-24} />
    <diode name="D1" footprint="axial_p7.62mm_id0.8mm_od1.6mm" manufacturerPartNumber="1N4148" pcbX={15} pcbY={-30}
      spiceModel={<spicemodel source={d4148} spicePinMapping={{ A: "pin1", K: "pin2" }} />} />
    <H name="JP3" pinCount={2} pinLabels={["A", "B"]} pcbX={31} pcbY={9} />

    <H name="P1" pinCount={8} pinLabels={["GND1", "DIN", "DOUT", "PTT", "KEY", "LINK1", "LINK2", "GND2"]} pcbX={30} pcbY={-14} pcbRotation={-90} />
    <H name="P2" pinCount={8} pinLabels={pins8} pcbX={38} pcbY={-14} pcbRotation={-90} />
    <H name="J2" pinCount={8} pinLabels={pins8} pcbX={46} pcbY={-14} pcbRotation={-90} />
    {wires.map(([a, b]) => <trace key={a + b} from={sel(a)} to={sel(b)} />)}

    {Object.entries({ T_TXD: "J1.TXD", T_RXD: "J1.RXD", T_RTS: "J1.RTS", T_DTR: "J1.DTR", T_VP: "J1.VCC", T_VR: "PS1.VO", T_DIN: "P1.DIN", T_DOUT: "P1.DOUT",
      T_PTT: "P1.PTT", T_KEY: "P1.KEY", T_TN: "JP1.N", T_TC: "JP1.COM", T_TI: "JP1.I", T_RN: "JP2.N", T_RC: "JP2.COM", T_RI: "JP2.I", T_PU: "JP4.A" })
      .map(([n, p]) => <voltageprobe key={n} name={n} connectsTo={sel(p)} />)}
  </board>
)

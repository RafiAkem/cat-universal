// Simplified behavioral models with typical values, not vendor models.
// CNY17-4: Vf about 1.2 V, CTR set by the CTR parameter (typ. 2.4 at 10 mA).
export const cny17 = `
.subckt CNY17M A K NC E C B
DL A KI DIR
VS KI K 0
FP C B VS 0.0048
Q1 C B E QPH
RNC NC K 1G
RB B E 50Meg
.model DIR D(IS=1e-18 N=1.3 RS=2 CJO=25p)
.model QPH NPN(BF=500 IS=1e-14 VAF=80 CJC=8p CJE=10p TF=0.5n TR=50n)
.ends CNY17M
`
export const d4148 = `
.subckt D4148M A K
D1 A K D4148
.model D4148 D(IS=2.52n N=1.752 RS=0.568 CJO=4p TT=20n BV=100)
.ends D4148M
`
export const bc547 = `
.subckt BC547M C B E
Q1 C B E QBC
.model QBC NPN(BF=330 IS=1.8e-14 VAF=80 CJC=5p CJE=13p TF=0.6n TR=10n)
.ends BC547M
`
export const Opto = (p: any) => (
  <chip
    footprint="dip6"
    manufacturerPartNumber="CNY17-4"
    pinLabels={{ pin1: "A", pin2: "K", pin3: "NC", pin4: "E", pin5: "C", pin6: "B" }}
    noConnect={["NC", "B"]}
    schWidth={1.4}
    spiceModel={<spicemodel source={cny17} />}
    {...p}
  />
)
export const D4148 = (p: any) => (
  <diode
    footprint="axial_p7.62mm"
    manufacturerPartNumber="1N4148"
    spiceModel={<spicemodel source={d4148} spicePinMapping={{ A: "pin1", K: "pin2" }} />}
    {...p}
  />
)
export const R = (p: any) => <resistor footprint="axial_p10.16mm" {...p} />
export const Probes = () => (
  <>
    <voltageprobe name="PC_TXD" connectsTo=".J1 > .TXD" />
    <voltageprobe name="PC_RXD" connectsTo=".J1 > .RXD" />
    <voltageprobe name="PC_RTS" connectsTo=".J1 > .RTS" />
    <voltageprobe name="PC_DTR" connectsTo=".J1 > .DTR" />
    <voltageprobe name="R_SO" connectsTo=".J2 > .TXD" />
    <voltageprobe name="R_SI" connectsTo=".J2 > .RXD" />
    <voltageprobe name="R_GND" connectsTo=".J2 > .GND" />
    <voltageprobe name="R_PTT" connectsTo=".J3 > .PTT" />
    <voltageprobe name="KEY_A" connectsTo=".J4 > .KEY" />
    <voltageprobe name="KEY_B" connectsTo=".J4 > .KGND" />
  </>
)
export const db9 = ["DCD", "RXD", "TXD", "DTR", "GND", "DSR", "RTS", "CTS", "RI"]

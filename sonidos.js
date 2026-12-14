// Motivo original de EGRoms. Frecuencia, entrada, duración, nivel y posición estéreo.
const cues = {
  inicio: [
    [146.83,0,.96,.12,0], [293.66,.025,.68,.14,-.2],
    [440,.18,.63,.115,.24], [659.26,.345,.64,.09,-.18],
    [554.37,.51,.84,.095,.18], [293.66,.56,.98,.084,0],
    [880,.60,.88,.05,-.1], [1108.73,.63,.67,.024,.3],
  ],
  mover: [[554.37,0,.062,.068,0],[1108.73,0,.035,.014,0]],
  consola: [[293.66,0,.14,.078,-.1],[440,.044,.148,.075,.1]],
  abrir: [[440,0,.139,.09,-.1],[659.26,.065,.185,.085,.1]],
  volver: [[554.37,0,.105,.072,.1],[369.99,.055,.165,.077,-.1]],
  favorito: [[659.26,0,.192,.071,-.2],[880,.068,.24,.068,.2],[1108.73,.128,.25,.046,0]],
  jugar: [[293.66,0,.305,.116,0],[440,.052,.295,.10,-.15],[587.33,.114,.348,.10,.15]],
};

export const sequence = [[0,'inicio'],[1.85,'consola'],[2.32,'abrir'],
  [2.92,'mover'],[3.16,'mover'],[3.40,'mover'],[3.92,'favorito'],
  [4.68,'volver'],[5.18,'abrir'],[5.72,'mover'],[6.06,'jugar']];

// La vista previa y la interfaz usan las mismas muestras PCM sintetizadas.
export function renderSound(name, rate = 24000) {
  const events = name === 'muestra' ? sequence : [[0,name]];
  const notes = events.flatMap(([time,key]) => cues[key].map(([hz,t,d,g,p]) =>
    [hz,time+t,d,g,p,key]));
  const length = Math.ceil(rate * Math.max(...notes.map(([,t,d])=>t+d)));
  const channels = [new Float32Array(length),new Float32Array(length)];
  for (const [hz,t,d,g,pan,key] of notes) {
    const start = Math.round(rate*t);
    const attack = key === 'inicio' ? (hz < 200 ? .09 : .018) : .003;
    for (let i=0; i<d*rate && i+start<length; i++) {
      const x = i/rate;
      const a = Math.min(1,x/attack);
      const env = a*a*(3-2*a)*Math.exp(-3.8*x/d)*Math.min(1,(d-x)/.016);
      const phase = 2*Math.PI*hz*(x+(key==='mover' ? .0016*(1-Math.exp(-x/.008)) : 0));
      const v = g*env*(Math.sin(phase)+.17*Math.sin(phase*2.003)*Math.exp(-14*x)
        +.043*Math.sin(phase*3.99)*Math.exp(-33*x));
      channels[0][i+start] += v*(1-pan);
      channels[1][i+start] += v*(1+pan);
    }
  }
  return channels;
}

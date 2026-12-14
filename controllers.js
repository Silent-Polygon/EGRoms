import { systems } from './formats.js';

// Siluetas locales. Solo se interpolan formas y coordenadas propias.
const body = d => '<path class="shell" d="'+d+'"/>';
const rect = (x,y,w,h,r=3) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'"/>';
const dot = (x,y,r=4) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
const dpad = (x,y) => '<path transform="translate('+x+' '+y+')" d="M-4-12h8v8h8v8H4v8h-8V4h-8v-8h8Z"/>';
const face = (x,y) => dot(x-10,y)+dot(x+10,y)+dot(x,y-9)+dot(x,y+9);
const start = rect(48,35,9,3)+rect(62,35,9,3);
const pad = body('M25 11h70a24 24 0 1 1-19 39H44a24 24 0 1 1-19-39Z');
const two = dot(82,37,6)+dot(99,32,6);
const angular = body('M11 13H109Q114 13 114 18V53Q114 58 109 58H11Q6 58 6 53V18Q6 13 11 13Z');
const curved = body('M28 13Q60 21 92 13Q111 10 117 47Q119 70 98 57L84 45H36L22 57Q1 70 3 47Q9 10 28 13Z');
const portable = body('M38 2H82V55Q82 68 66 68H38Z')+rect(45,9,30,23)+
  '<g transform="translate(50 45) scale(.55)">'+dpad(0,0)+'</g>'+dot(66,47,3)+dot(74,43,3)+rect(54,57,12,2);
const shapes = {
  snes: pad+dpad(25,35)+start+face(94,35),
  nes: angular+dpad(25,35)+start+dot(84,38,6)+dot(101,38,6),
  sms: angular+rect(14,21,28,28,6)+two,
  ps1: body('M24 12H96Q109 12 112 30L117 57Q118 70 106 66L88 48H32L14 66Q2 70 3 57L8 30Q11 12 24 12Z')+
    dpad(24,30)+dot(44,43,7)+dot(76,43,7)+face(96,30)+rect(54,26,12,3),
  n64: body('M5 12Q18 4 37 12H83Q102 4 115 12L112 54Q108 68 100 55L88 35H73L66 63Q60 73 54 63L47 35H32L20 55Q12 68 8 54Z')+
    dpad(24,23)+dot(60,35,7)+dot(60,20,3)+dot(82,26)+dot(91,32)+dot(99,17,3)+dot(105,23,3),
  genesis: curved+dpad(25,33)+rect(54,29,12,4)+dot(80,36,5)+dot(92,32,5)+dot(104,28,5),
  saturn: curved+dpad(25,33)+rect(54,29,12,4)+[80,91,102].map((x,i)=>dot(x,37-2*i)+dot(x,26-2*i,3)).join(''),
  gb: portable, gbc: portable,
  gba: pad+rect(36,17,48,31)+dpad(19,34)+dot(95,36)+dot(106,30),
  gg: angular+rect(36,18,48,35)+dpad(21,35)+dot(93,38)+dot(105,32),
  arcade: body('M12 36H108L117 54V63H3V54Z')+rect(27,13,6,33)+dot(30,13,10)+dot(74,46)+dot(88,44)+dot(101,44),
};

export function placeholder(system) {
  const el = document.createElement('div');
  el.className = 'console-art';
  el.setAttribute('aria-hidden','true');
  if (Object.hasOwn(shapes,system)) {
    el.innerHTML = '<svg viewBox="0 0 120 70">'+shapes[system]+'</svg>';
  }
  const name = document.createElement('span');
  name.textContent = systems[system] ?? system;
  el.append(name);
  return el;
}

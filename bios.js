// Huellas de las BIOS regionales reconocidas por la revisión incluida de Beetle PSX.
export const firmware = {
  jp: { file: 'scph5500.bin', label: 'Japón', sha1: 'b05def971d8ec59f346f2d9ac21fb742e3eb6917' },
  us: { file: 'scph5501.bin', label: 'Norteamérica', sha1: '0555c6fae8906f3f09baf5988f00e55f88e9f30b' },
  eu: { file: 'scph5502.bin', label: 'Europa', sha1: 'f6bc2d1f5eb6593de7d089c425ac681d6fffd3f0' },
};

export async function identifyBIOS(file) {
  if (file.size !== 524288) return;
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  const region = Object.keys(firmware).find(key => firmware[key].sha1 === hash);
  if (region) return { region, bytes: new Uint8Array(bytes) };
}

export function biosIssue(region, available) {
  if (region ? available.some(b => b.region === region) : available.length) return '';
  const target = firmware[region];
  const what = target ? 'la BIOS de ' + target.label + ' (' + target.file + ')'
    : 'la BIOS de la región del juego (scph5500.bin, scph5501.bin o scph5502.bin)';
  return 'Falta ' + what + '. Coloca tu copia válida en una carpeta vinculada y pulsa «Actualizar carpeta».';
}

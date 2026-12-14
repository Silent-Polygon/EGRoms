// Solo en el paquete web. La aplicación consume los mismos .wasm que en local.
// La caché acepta únicamente el contenido original tras verificar su SHA-256.
async function fetchPageAsset(url, options) {
  if (!url.pathname.endsWith('.wasm')) return fetch(url, options);
  const response = await fetch(url.href + '.gz', options);
  if (!response.ok) return response;
  const data = new Uint8Array(await response.arrayBuffer());
  // Si el servidor ya envió Content-Encoding: gzip, fetch pudo descomprimirlo.
  const body = data[0] === 31 && data[1] === 139
    ? new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')) : data;
  return new Response(body, {headers:{'Content-Type':'application/wasm'}});
}

// El empaquetador inyecta huellas de los archivos permitidos, sin datos del usuario.
const { version, hashes } = {"version":"2be6b0fdcbddca9fec185953f83a578a19c6c3fa93e3f66734696ec10386f59d","hashes":{"index.html":"63f43299d16c7146279cf141599028e54a4fd59164ed15d0cb230bb9a2de762e","start.js":"923554e81b5b08f999361256d503c21e33ceebce712f92b975ad1761d3d362d9","app.js":"c142e59fa0ae06512ba1cdea3c87938a7c60b4edd537b34c3b6232754c099502","app.css":"ce6d70bd80cceac4b7d259ea5c58e7e4257acb9df8bc906b7c8f204119188cae","avisos.txt":"994212dd5244eb58e3c9cf482f8334fc907d93c42f9f51a1c28e7193c28b3feb","offline.js":"f25fd1e9eadb37ce43205daffea8b12b401e381c28cc491a646be09c3eb8f010","folders.js":"74555a8ab6e0892db9c04990d024dfc70d95b90a4adce46a3df623e3a6f67750","database.js":"b46f296d1525d4e6536e2ab6b98e829206c60bc18390d0b2c672db7e894bde8b","catalog.js":"2e07afabeefc7fd806edda9728276eda947a916bfd9e7eb95dc32bda1d8d889b","formats.js":"ea61febcd3388c16aac731d5c9c3d0d397e78b29c1ce43c6894736813639c3bf","zip.js":"deb06e6541c97adacce3d812d5c57f9668dd7285156c3742d1414d71df0b2f45","scan-worker.js":"d35aa01fb13a55b1218f71acabc575d902a61fa4407768ab139c5ab5889b0e95","library.js":"19485f3190bbc9b87a443fed2c5bc76bf2cbad18605375e132481ba050395d4b","copies.js":"54647b5cf203e06545ba7f960e1196ec6d5f2530893b8764739e3c4bfa693918","launcher.css":"47d83168cd2df3018c57af92c0aa19bfe66ba150331721b01d75e2fa35a15a11","interface.js":"e47d070b43fd38ccf08b27b2134f8b449cb63928121ad41bc8e5bbf3884dc655","sonidos.js":"852bf324604a9352c07ae699f38429fd34d3877bb5c381512f5af5847b5bc0ee","gallery.js":"9452d683e938deb94fd46483bdc9920c77c5caad2a3717389b21a1273b28ffcc","covers.js":"1b4a3e2e710eea7c7ba043e19de5eab3852904c7ad1fd78f1d2c951bc29d2abd","controllers.js":"57049e1d87cfa92c673a3d7f51a1fb9d9534db038973642515dbc33dcf4d1f9e","consolas-a.png":"6e9a43ffe73944bb721f82f86cb633357478ffff398867851843795820a2b56a","consolas-b.png":"1a369215184340b204b21e24d1967ce25457be27d046500e06ea38548172b078","bienvenida.png":"cfea6dd93db80c3d2b1557e25c8926444554771e21c1f47b8214d36a0c6eba2a","arcade.js":"d98d9b2b85c37b062698b59f8c27d47b91bc09f35b9434d1bbc974a9f12b4b0d","arcade-dat.js":"67059994e93a3e7183bdf8d4746f1c629074a5b3415d5799d106dc6fc3efca91","arcade-player.js":"20dfab72d1528fd7acdf66ba3a34412b4e307d7a68faed012b24e1e6de716ed1","bios.js":"3d2b60ba7831b1f60ab8976267bb04a2fd29b47e0643545b12aab667b1b6e149","disc.js":"4e00ef6c4eee444f9c3490b1e45229f9a4af4ab0ed0e074ebf11e579697d9c46","ps1.js":"c204d4a95ecff65d0b27346c7e9ef6168d8d97c4fac32ff09608421e0340cc8e","disc-reader.js":"8aa54aef549122047ed652b49c468f72fb82337362b6bda7e9a04ff17d82308f","core-memory.js":"a16783618681c88729cdc2c1fd70bb110727340a7f272a4c7b72afc0ff256683","saves.js":"f89ccc60ed9ae820bcc5139b60c73abc32ee1c8eda9998de9b275518362f7ac7","save-db.js":"267462a0f5217ed2a3e3f88085d60256286946543610a7834131ff3310aed368","progress.js":"61f1c9cfe01342c064d29f0a96282463ed94f6d07cbe84aab70de9f786e43a0b","bindings.js":"22eee43d6a166bafd10693c358a91bac94638aeb3b1195772c3ee92016098d28","controls.js":"0b0fc2b73078c9059e39813f72adecc488e3eecea5633247997a6eb35a23a5de","menu.js":"aec75661a245b8de53009dbf2df96ae886b9e58d9e595decf8dc22e0de4ef65a","fullscreen.js":"830c33d9e04ee4e5f07f117d425adcc0d6789de58a60d5392aa509ae2e1921c3","haptics.js":"e4b674cd6250914f0d1ffbe60fbb9c5ccf2b0e6970d9131a9c6925d156a4f2fb","manifest.webmanifest":"5d05f33d6eef5bafdb69e01f2ecbb16c5edc7740a49a501ff16462007638b255","icon-192.png":"7002953d905fa85734c63362246e6d57a46d9ce792c6c8d1ec01eda07900af69","icon-512.png":"abda6929f25d2f4911e76bf1bb39a830ea11e303e9c4d544fe1fa415322c0f40","session.js":"41844b2fda269c9d9dc412a066c46e4cebac090a0e905fdcdd45e429329900a3","player.html":"40e8a3a15603c8c9ee364eda7fb8d8454edaef6232aece1d87447320f8975712","player.js":"7423ecc6895e4e5f23cd5fc7ec4fb3a1cd5d4bf70402ceeacd1bb84f2ba5ef25","player.css":"1cbd98f9997fd85ffde7040d4e42f443197f816c0e5e98fff2e76ef6e0992352","mame2003_plus_libretro.js":"ffe2f31c70f81b8c0793d6e6b0a686a759b642e8c3c8c2deeb3bb3a2e597aa0f","mame2003_plus_libretro.wasm":"368c682fb15296cb8003fa771d9e5cc25616624747d3dc7ec7eab29f060dc9b7","mgba_libretro.js":"84379e2385f93b36be9617e51467cf2e908768e9bfc2c513c6e3e93414c4e714","mgba_libretro.wasm":"0056acaf057cdf1ee9778a300152ba722d758f3675a6a394d55d5a6665238ba5","genesis_plus_gx_libretro.js":"abac373e30fe45380cf9937450799954b9ef48a83c1cef206b237fc970a5e267","genesis_plus_gx_libretro.wasm":"84dbab16f7d6ed4c1a32aa3877b54ebc8cf7d52a0c3016bad030c07fa77d2ea9","snes9x_libretro.js":"900e52471b4c90aa62c88857a9663027e41b4431b16427668dbcaeae40af8d64","snes9x_libretro.wasm":"5948b0695aa1aa78a4bce83cee30b6a4ae475e21aed76dd51456587978d3990a","parallel_n64_libretro.js":"e300d85f3c7eb221f4fb8ca4f4398a754c42eb0861d919315c79fc014c164a92","parallel_n64_libretro.wasm":"abefa776ecbd6760d84761411a189796377cf38d8556652f55557f0e9d57d87e","yabause_libretro.js":"397d49d004a054f50e622a7ca39d094db9f64448fa10573a562bf9e15298385e","yabause_libretro.wasm":"40b83099f7b3e26b925f9a3cbe8b3dfbaba365b76dc67d2f02f3fc55cf4e86d8","nestopia_libretro.js":"7a4f6f0ff8d1cd183f75eaadf182a2fc198f2bc2b7378670a34de2bea3ec27e7","nestopia_libretro.wasm":"db44f9d7209e0ada06280ed6ae4c808d0973d661674068007b077d02d396c28e","mednafen_psx_hw_libretro.js":"c51697cf76bce2b3eea4034a72a8c75c138e5abeed051cccd831164548abc0b2","mednafen_psx_hw_libretro.wasm":"67e7fab6350c2aed4b86e2b0ac0a44a92c2304fa234e9ca8bda61ea39bc89fd9"}};
const prefix = 'egroms-app-';
const cacheName = prefix + version;
const scope = self.registration.scope;
const paths = new Map(Object.keys(hashes).map(name => [new URL(name, scope).href, name]));

async function matches(name, response) {
  if (!response?.ok) return false;
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
  return hex === hashes[name];
}

async function verified(name) {
  const response = await fetchPageAsset(new URL(name, scope), {
    cache: 'no-store', mode: 'same-origin', redirect: 'error',
  });
  if (!response.ok) throw Error('No disponible ' + name);
  if (!await matches(name, response.clone())) throw Error('El paquete cambió durante la instalación');
  return response;
}

async function populate() {
  const cache = await caches.open(cacheName);
  // Limitar la memoria de las compilaciones WASM. Terminar las escrituras en
  // curso antes de retirar una caché incompleta.
  const pending = paths.entries();
  let failure;
  async function copy() {
    for (const [url,name] of pending) {
      if (failure) return;
      try { await cache.put(url, await verified(name)); }
      catch (error) { failure = error; return; }
    }
  }
  await Promise.all(Array.from({length:4}, copy));
  if (failure) throw failure;
}

self.addEventListener('install', event => {
  // Si falta algo se conserva el worker anterior. La actualización espera al cierre.
  event.waitUntil(populate().catch(async error => {
    await caches.delete(cacheName);
    throw error;
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function serve(request) {
  if (request.method !== 'GET') return Response.error();
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const name = url.href === scope ? 'index.html' : paths.get(url.href);
  if (!name) return new Response('Recurso fuera del paquete', { status: 404 });
  const key = new URL(name, scope).href;
  const cache = await caches.open(cacheName);
  const saved = await cache.match(key);
  if (saved) return saved;
  try {
    const response = await verified(name);
    await cache.put(key, response.clone());
    return response;
  } catch {
    return new Response('Conéctate a internet y recarga EGRoms para reparar la aplicación.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', event => event.respondWith(serve(event.request)));

self.addEventListener('message', event => {
  const deep = event.data === 'verify-package';
  if ((!deep && event.data !== 'check-package') || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      const keys = new Set((await cache.keys()).map(request => request.url));
      // Si el navegador retiró un recurso, solo se admite el original verificado.
      let repaired = 0;
      for (const [key, name] of paths) {
        if (keys.has(key) && (!deep || await matches(name,await cache.match(key)))) continue;
        await cache.put(key, await verified(name));
        repaired++;
      }
      event.ports[0].postMessage({ complete: true, version, repaired });
    } catch {
      event.ports[0].postMessage({ complete: false });
    }
  })());
});

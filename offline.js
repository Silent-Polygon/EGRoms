export function checkPackage(worker, deep = false) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      reject(Error('Sin respuesta del servicio local'));
    }, deep ? 90000 : 15000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      port1.close();
      resolve(data);
    };
    worker.postMessage(deep ? 'verify-package' : 'check-package', [port2]);
  });
}

export async function prepareOffline(report) {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('caches' in window)) {
    report('error', 'Abre el sitio HTTPS en Chrome o Edge.');
    return;
  }
  try {
    const workers = navigator.serviceWorker;
    const registration = await workers.getRegistration().then(reg => reg?.scope === new URL('./', location.href).href ? reg : undefined) ??
      await workers.register('./sw.js', { scope: './', updateViaCache: 'none' });

    async function status() {
      try {
        const worker = registration.active;
        if (!worker || worker.state !== 'activated') return;
        const { complete } = await checkPackage(worker);
        if (!complete) throw Error('Paquete incompleto');
        if (registration.waiting) {
          report('update', 'Actualización lista. Cierra todas las ventanas de EGRoms y vuelve a abrir.');
        } else {
          report('ready', 'Disponible sin conexión');
        }
      } catch {
        report('error', 'Conéctate a internet y recarga para reparar la copia.');
      }
    }
    function watch(worker) {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant' && !registration.active) {
          report('error', 'No se pudo preparar la aplicación. Comprueba la conexión y recarga.');
        } else if (worker.state === 'activated' || worker.state === 'installed') {
          void status();
        }
      });
    }
    registration.addEventListener('updatefound', () => watch(registration.installing));
    workers.addEventListener('controllerchange', status);
    watch(registration.installing);
    watch(registration.waiting);
    watch(registration.active);
    await status();
    return registration;
  } catch {
    report('error', 'No se pudo preparar la copia local. Comprueba la conexión y recarga.');
  }
}

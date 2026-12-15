# ZAMAR

Multitracks en vivo para la banda: mezcla, secciones, tono y tempo, repertorios, medleys y atril para los músicos.

- Director: `https://nelcuevas23-lab.github.io/zamar/`
- Músicos: `https://nelcuevas23-lab.github.io/zamar/#atril`

El audio se queda en cada dispositivo. No subas stems a este repositorio.

## Activar la sincronización

1. Pega el bloque `firebaseConfig` en `config.js`, como `window.ZAMAR_FIREBASE = { ... };`
2. Pega `reglas-firebase.json` en Realtime Database, pestaña Reglas.
3. En Realtime Database, pestaña Datos, crea `directores/<UID del director>` con valor `true`. El UID sale en Authentication.

Las canciones, los acordes y la sección en vivo los puede leer cualquiera que tenga la dirección. Solo los directores pueden cambiarlos.

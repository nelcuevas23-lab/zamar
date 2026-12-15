/* Sincronización por Firebase Realtime Database. Cada documento se guarda como texto JSON. */
(() => {
  const C = window.ZAMAR_FIREBASE, V = 'https://www.gstatic.com/firebasejs/10.12.2/';
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!C) return;
  const N = window.ZAMAR_NUBE = { director: false };
  const js = f => new Promise((ok, no) => { const s = document.createElement('script'); s.src = V + f; s.onload = ok; s.onerror = no; document.head.append(s); });
  const parse = v => { try { return v && typeof v.j === 'string' ? JSON.parse(v.j) : null; } catch { return null; } };
  const ready = (async () => {
    if (!window.firebase) { await js('firebase-app-compat.js'); await Promise.all([js('firebase-auth-compat.js'), js('firebase-database-compat.js')]); }
    firebase.initializeApp(C);
    const auth = firebase.auth(), D = firebase.database();
    await new Promise(ok => { const off = auth.onAuthStateChanged(u => { N.director = !!u; ok(); off && setTimeout(off); }); });
    panel(auth);
    return {
      doc: p => ({
        set: async d => { if (!N.director) throw { code: 'invalid_argument' }; try { await D.ref(p).set({ j: JSON.stringify(d) }); } catch (e) { throw { code: /permission/i.test(e.code + e.message) ? 'invalid_argument' : 'red' }; } },
        onSnapshot: (f, e) => D.ref(p).on('value', s => { const d = parse(s.val()); f({ exists: !!d, data: () => d }); }, e)
      }),
      collection: c => ({
        onSnapshot: (f, e) => D.ref(c).on('value', s => { const docs = []; s.forEach(x => { const d = parse(x.val()); if (d) docs.push({ id: x.key, data: () => d }); }); f({ docs, empty: !docs.length, metadata: { fromCache: false } }); }, e)
      })
    };
  })();
  ready.catch(() => {});
  window.claude = { use: async n => n === 'db' ? ready.catch(() => null) : null };

  function panel(auth) {
    const b = document.createElement('button');
    b.textContent = N.director ? 'Salir como director' : 'Entrar como director'; document.querySelector('#hfoot').append(b);
    b.onclick = async () => {
      if (N.director) { await auth.signOut(); return location.reload(); }
      const d = document.createElement('dialog');
      d.innerHTML = '<form class="f"><h2>Director</h2><label>Correo<input id="dCo" type="email" autocomplete="username" required></label><label>Contraseña<input id="dCl" type="password" autocomplete="current-password" required></label><p class="err" role="alert"></p><div class="row"><span class="gr"></span><button type="button">Cancelar</button><button class="go">Entrar</button></div></form>';
      document.body.append(d); d.onclose = () => d.remove(); d.querySelector('button[type=button]').onclick = () => d.close();
      d.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        try { await auth.signInWithEmailAndPassword(d.querySelector('#dCo').value.trim(), d.querySelector('#dCl').value); location.reload(); }
        catch (x) { d.querySelector('.err').textContent = /network/.test(x.code) ? 'No hay conexión a internet.' : 'El correo o la contraseña no coinciden.'; }
      };
      d.showModal();
    };
  }
})();

/* acceso-alumnos.js v3.5+sitios — login por correo (código de 6 dígitos) o con Google vía Apps Script; contraseña común como respaldo.
   El Apps Script entrega la llave de contenido y un token de sesión firmado (30 días); con ese token se guardan puntajes y se lee «My progress».
   Base v1: acceso con contraseña para alumnos de Edison Spanish (lecturas, gramática, vocabulario, juegos).
   Mismo archivo en todos los sitios; el build sustituye {"v": 3, "salt": "Sui9BdWdCovUhC7y/GwSyg==", "iter": 310000, "token": {"acceso_cifrado": 1, "alg": "AES-256-GCM", "kdf": "PBKDF2-SHA256+HKDF-SHA256", "s": "RKRb7/wLUZPd28hLs11Mvw==", "iv": "M+N5zZxSSp01eeWL", "ct": "QkHA6x16NxsW5yHrd/GXdMTV3bUIki7UVJoPKA3MYB/rmXj3d71DoA=="}, "tokenTexto": "edisonspanish:alumnos:ok", "sitio": "lecturas", "api": "https://script.google.com/macros/s/AKfycbwrhSQuu150FJHnFFG0E-3r8_qLhxOxPXsTzhJ-5judVxl_DnC5jYkxcK38iy7WYKvOGg/exec", "miProgreso": "/mi-progreso/", "google": "1063328099193-0oblkhd73uko57copifh3p6p9iagu47u.apps.googleusercontent.com", "googleMock": false, "compartida": false} (sal global, iteraciones y token de verificación).
   - La contraseña nunca está en este archivo: se comprueba descifrando un token conocido (PBKDF2-SHA256 → HKDF → AES-256-GCM).
   - Si es correcta se guarda la LLAVE derivada (no la contraseña) en una cookie común a *.edisonspanish.com (30 días);
     en localhost / 127.0.0.1 (pruebas) y en otros dominios, en localStorage.
   - Contenido cifrado en la página: <script type="application/x-acceso-cifrado" data-acceso-bloque>{sobre}</script>
     → al desbloquear se sustituye por el HTML descifrado y se lanza el evento 'acceso:contenido'.
   - PDFs: <a data-acceso-pdf="ruta.bin" data-nombre="ficha.pdf"> → se descarga descifrado.
   +sitios: los sitios BASE (lecturas, gramática, vocabulario, verbos) se abren con la llave común; un sitio ESPECIALIZADO (CFG.llavePropia, p. ej. medical)
   con su propia llave, que el Apps Script v6-sitios solo entrega a quien lo tiene en la columna «Sitios». Esas llaves y la lista de sitios permitidos
   van en una cookie aparte (es_alumnos_sitios), así la cookie principal sigue igual y los módulos v3.5 la siguen entendiendo.
   EdisonAcceso.sitios() → ['lecturas',…,'medical'] o null (aún no se sabe); evento 'acceso:sitios'; <html data-acceso-sitios="…">; [data-solo-sitio="medical"] se oculta si no lo tiene.
   API: window.EdisonAcceso = { pendiente(), desbloqueado(), probar(pw), descifrarJSON(o), descifrarTexto(o), abrir(), salir(), listo } */
(function () {
  'use strict';
  var CFG = {"v": 3, "salt": "Sui9BdWdCovUhC7y/GwSyg==", "iter": 310000, "token": {"acceso_cifrado": 1, "alg": "AES-256-GCM", "kdf": "PBKDF2-SHA256+HKDF-SHA256", "s": "RKRb7/wLUZPd28hLs11Mvw==", "iv": "M+N5zZxSSp01eeWL", "ct": "QkHA6x16NxsW5yHrd/GXdMTV3bUIki7UVJoPKA3MYB/rmXj3d71DoA=="}, "tokenTexto": "edisonspanish:alumnos:ok", "sitio": "test", "api": "https://script.google.com/macros/s/AKfycbwrhSQuu150FJHnFFG0E-3r8_qLhxOxPXsTzhJ-5judVxl_DnC5jYkxcK38iy7WYKvOGg/exec", "miProgreso": "/mi-progreso/", "google": "1063328099193-0oblkhd73uko57copifh3p6p9iagu47u.apps.googleusercontent.com", "googleMock": false, "compartida": false};
  var NOMBRE = 'es_alumnos';
  var NOMBRE_SITIOS = 'es_alumnos_sitios';
  var DOMINIO = 'edisonspanish.com';
  var INFO = 'edisonspanish-alumnos-v1';
  var CLASES = 'https://www.edisonspanish.com/';
  var enc = new TextEncoder(), dec = new TextDecoder();
  var subtle = window.crypto && window.crypto.subtle;
  var llave = null;               // Uint8Array(32) = llave de contenido cuando el alumno está dentro
  var sesion = null;              // {t: token firmado, e: correo, n: nombre, exp} con login por correo/Google; null con la contraseña común
  var URLS = { lecturas: 'https://lecturas.edisonspanish.com/', gramatica: 'https://gramatica.edisonspanish.com/', vocabulario: 'https://vocabulario.edisonspanish.com/', verbos: 'https://verbos.edisonspanish.com/', medical: 'https://medical.edisonspanish.com/' };
  var hkdfBase = null;            // CryptoKey HKDF importada de la llave

  /* ---------- base64 ---------- */
  function deB64(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function aB64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

  /* ---------- almacenamiento compartido ---------- */
  function esDominioPropio() { var h = location.hostname; return h === DOMINIO || h.slice(-(DOMINIO.length + 1)) === '.' + DOMINIO; }
  function leerGuardada(n) {
    n = n || NOMBRE;
    if (esDominioPropio()) {
      var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + n + '=([^;]+)'));
      return m ? decodeURIComponent(m[1]) : null;
    }
    try { return localStorage.getItem(n); } catch (e) { return null; }
  }
  function guardar(v, n) {
    n = n || NOMBRE;
    if (esDominioPropio()) document.cookie = n + '=' + encodeURIComponent(v) + '; domain=.' + DOMINIO + '; path=/; max-age=2592000; SameSite=Lax; Secure';
    else try { localStorage.setItem(n, v); } catch (e) {}
  }
  function borrar() {
    [NOMBRE, NOMBRE_SITIOS].forEach(function (n) {
      if (esDominioPropio()) document.cookie = n + '=; domain=.' + DOMINIO + '; path=/; max-age=0; SameSite=Lax; Secure';
      try { localStorage.removeItem(n); } catch (e) {}
    });
  }

  /* ---------- criptografía ---------- */
  function usarLlave(bytes) {
    return subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']).then(function (k) { llave = bytes; hkdfBase = k; });
  }
  function claveDe(sal) {
    return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: enc.encode(INFO) }, hkdfBase, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }
  function descifrarPartes(sal, iv, ct) {
    if (!hkdfBase) return Promise.reject(new Error('bloqueado'));
    return claveDe(sal).then(function (k) { return subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, ct); });
  }
  function descifrarTexto(o) { return descifrarPartes(deB64(o.s), deB64(o.iv), deB64(o.ct)).then(function (b) { return dec.decode(b); }); }
  function descifrarJSON(o) { return descifrarTexto(o).then(JSON.parse); }
  function descifrarBinario(buf) {
    var u = new Uint8Array(buf);
    if (dec.decode(u.slice(0, 4)) !== 'ESA1') return Promise.reject(new Error('formato'));
    return descifrarPartes(u.slice(4, 20), u.slice(20, 32), u.slice(32));
  }
  // ¿sirve esta llave? Se prueba con el primer bloque cifrado de ESTA página (así vale aunque el JS en caché tenga un token de otra generación de llave);
  // sin bloques, con el token de verificación del módulo.
  function verificar() {
    var b = bloques()[0];
    if (b) return descifrarTexto(JSON.parse(b.textContent)).then(function () {});
    return descifrarTexto(CFG.token).then(function (t) { if (t !== CFG.tokenTexto) throw new Error('token'); });
  }
  // v3.5 · rotación de llave: el servidor entrega la llave actual y la anterior; se usa la que abre esta página (se guarda siempre la actual)
  function probarLlaves(lista) {
    var cand = lista.filter(Boolean), i = 0;
    function sig() {
      if (i >= cand.length) return Promise.reject(new Error('llave'));
      var k = cand[i++];
      return usarLlave(deB64(k)).then(verificar).catch(sig);
    }
    return sig();
  }
  function derivar(pw) {
    return subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(CFG.salt), iterations: CFG.iter }, k, 256);
    }).then(function (b) { return new Uint8Array(b); });
  }
  function probar(pw) {
    if (!subtle) return Promise.resolve(false);
    var antes = [llave, hkdfBase];
    return derivar(String(pw || '')).then(usarLlave).then(verificar).then(function () {
      sesion = null; guardarSesion(); return true;
    }).catch(function () { llave = antes[0]; hkdfBase = antes[1]; return false; });
  }
  function salir() { borrar(); llave = hkdfBase = sesion = null; location.reload(); }

  /* ---------- Apps Script (correo / Google / progreso) ---------- */
  function api(o) {
    return fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(o) })
      .then(function (r) { return r.json(); })
      .then(function (j) {      // con token: si el servidor dice que el alumno ya no está (revocado), la sesión caducó o el token no vale → cerrar al instante
        if (o && o.token && sesion && j && j.result !== 'success' && (j.message === 'revocado' || j.message === 'caducado' || j.message === 'token')) salir();
        return j;
      });
  }
  function leerToken(tok) {
    var p = JSON.parse(dec.decode(deB64(String(tok).split('.')[0])));
    return { t: tok, e: p.e, n: p.n || p.e, exp: p.exp };
  }
  function guardarSesion(cek) { var b = cek ? deB64(cek) : llave; llaveBase = aB64(b); guardar('3.' + llaveBase + '.' + (sesion ? sesion.t : '')); }

  /* ---------- llaves por sitio (Apps Script v6-sitios) ---------- */
  var extras = null;     // {e: correo de la sesión, k: {sitio: llave}, s: [sitios permitidos] o null si el servidor aún no lo dice}
  var llaveBase = null;  // llave común (base64url) de la cookie principal
  function esPropio() { return !!CFG.llavePropia; }
  function leerExtras() {
    try { var x = JSON.parse(dec.decode(deB64(leerGuardada(NOMBRE_SITIOS) || ''))); return x && sesion && x.e === sesion.e ? x : null; } catch (e) { return null; }
  }
  function guardarExtras(j) {
    if (!sesion || !j) return;
    extras = { e: sesion.e, k: j.llaves || {}, s: Object.prototype.toString.call(j.sitios) === '[object Array]' ? j.sitios : null };
    guardar(aB64(enc.encode(JSON.stringify(extras))), NOMBRE_SITIOS);
    pintarSitios();
    document.dispatchEvent(new CustomEvent('acceso:sitios', { detail: { sitios: sitios() } }));
  }
  // llaves a probar en ESTE sitio: el especializado prueba primero la suya (y la anterior, durante una rotación) y luego la común (transición)
  function candidatos(j) {
    var s = CFG.sitio, l = [];
    if (esPropio()) {
      if (j) { if (j.llaves) l.push(j.llaves[s]); if (j.llaves_anteriores) l.push(j.llaves_anteriores[s]); }
      else if (extras && extras.k) l.push(extras.k[s]);
    }
    if (j) l.push(j.cek, j.cek_anterior); else l.push(llaveBase);
    return l;
  }
  function sitios() { return extras && extras.s ? extras.s.slice() : null; }
  var BASE_SITIOS = ['lecturas', 'gramatica', 'vocabulario', 'verbos'], soloSesion = false;
  // Promesa con la lista de sitios permitidos: espera (máx. 3 s) a que el servidor la entregue; si no llega (Apps Script anterior, sin red) devuelve solo los base
  function sitiosListos() {
    var l = sitios(); if (l) return Promise.resolve(l);
    return new Promise(function (ok) {
      var fin = function () { document.removeEventListener('acceso:sitios', al); ok(sitios() || BASE_SITIOS.slice()); }, t = setTimeout(fin, 3000);
      function al() { clearTimeout(t); fin(); }
      document.addEventListener('acceso:sitios', al);
    });
  }
  function tieneSitio(s) { var l = sitios(); return l ? l.indexOf(s) >= 0 : null; }
  function pintarSitios() {
    var l = sitios(), html = document.documentElement;
    if (l) html.setAttribute('data-acceso-sitios', l.join(' ')); else html.removeAttribute('data-acceso-sitios');
    document.querySelectorAll('[data-solo-sitio]').forEach(function (el) { el.hidden = !!(l && l.indexOf(el.getAttribute('data-solo-sitio')) < 0); });
  }
  // alumno con sesión válida al que este sitio especializado no le corresponde: se queda con su sesión (abre los demás), aquí ve un aviso
  function sinSitio() {
    soloSesion = true; document.documentElement.classList.add('acceso-sin-sitio');
    var txt = 'Your student account does not include ' + (CFG.nombreSitio || CFG.sitio) + '. If you need it, ask Edison to add it.';
    document.querySelectorAll('[data-acceso-gate]').forEach(function (g) {
      if (g.querySelector('.acceso-sin-sitio-aviso')) return;
      var p = document.createElement('p'); p.className = 'acceso-sin-sitio-aviso'; p.setAttribute('role', 'status'); p.lang = 'en'; p.textContent = txt;
      p.style.cssText = 'background:#fff4e5;border:1px solid #f0b46b;border-radius:8px;padding:.6em .8em;font-weight:600';
      g.insertBefore(p, g.firstChild);
      g.querySelectorAll('.acceso-form, [data-acceso-abrir]').forEach(function (x) { x.hidden = true; x.style.display = 'none'; });
    });
    document.querySelectorAll('[data-acceso-salir]').forEach(function (b) { b.hidden = false; b.textContent = '✓ ' + (sesion ? sesion.n : 'Student') + ' · Log out'; });
    document.querySelectorAll('.acceso-btn[data-acceso-abrir]').forEach(function (b) { b.hidden = true; });
  }
  function errSinSitio() { var e = new Error('sin_sitio'); e.sinSitio = true; return e; }
  function pedirSesion() {      // pide llaves + lista de sitios; el timeout solo afecta a la espera, la respuesta tardía sigue aplicándose
    return api({ accion: 'sesion', token: sesion.t, sitio: CFG.sitio }).then(function (j) {
      if (!j || j.result !== 'success' || !j.cek) throw new Error('sesion');
      guardarExtras(j); return j;
    }, function () { var er = new Error('red'); er.red = true; throw er; });
  }
  function usarSesionRemota(j) {
    return probarLlaves(candidatos(j)).then(function () { guardarSesion(j.cek); }, function (e2) {
      if (esPropio()) {   // nunca se borra la sesión común por un sitio especializado
        guardarSesion(j.cek); llave = hkdfBase = null;
        var es = errSinSitio(); es.falta = !(j.sitios && j.sitios.indexOf(CFG.sitio) >= 0); throw es;
      }
      throw e2;
    });
  }
  function mostrarComprobando() {
    document.documentElement.classList.add('acceso-comprobando');
    document.querySelectorAll('[data-acceso-gate]').forEach(function (g) {
      g.querySelectorAll('.acceso-form, [data-acceso-abrir]').forEach(function (x) { x.hidden = true; x.style.display = 'none'; });
      if (g.querySelector('.acceso-comprobando')) return;
      var p = document.createElement('p'); p.className = 'acceso-comprobando'; p.setAttribute('role', 'status'); p.lang = 'en';
      p.textContent = 'Checking your access\u2026';
      p.style.cssText = 'font-weight:600;color:var(--pizarra,#2F4254);margin:.9rem auto .3rem';
      g.insertBefore(p, g.querySelector('[data-acceso-form]') || g.querySelector('[data-acceso-hueco]') || null);
    });
    document.querySelectorAll('.acceso-btn[data-acceso-abrir]').forEach(function (b) { b.hidden = true; });
    if (sesion) document.querySelectorAll('[data-acceso-salir]').forEach(function (b) { b.hidden = false; b.textContent = '\u2713 ' + (sesion.n || 'Student') + ' \u00b7 Log out'; });
  }
  function quitarComprobando(mostrarForma) {
    document.documentElement.classList.remove('acceso-comprobando');
    document.querySelectorAll('p.acceso-comprobando').forEach(function (p) { p.remove(); });
    if (mostrarForma) document.querySelectorAll('[data-acceso-gate] .acceso-form, [data-acceso-gate] [data-acceso-abrir], .acceso-btn[data-acceso-abrir]').forEach(function (x) { x.hidden = false; x.style.display = ''; });
  }
  function avisoRed() {
    document.documentElement.classList.add('acceso-comprobando');
    document.querySelectorAll('[data-acceso-gate]').forEach(function (g) {
      g.querySelectorAll('.acceso-form, [data-acceso-abrir]').forEach(function (x) { x.hidden = true; x.style.display = 'none'; });
      var p = g.querySelector('p.acceso-comprobando') || document.createElement('p');
      p.className = 'acceso-comprobando'; p.setAttribute('role', 'status'); p.lang = 'en';
      p.style.cssText = 'font-weight:600;color:var(--pizarra,#2F4254);margin:.9rem auto .3rem';
      p.innerHTML = 'We couldn\'t confirm your access right now. <button type="button" class="acceso-link-btn" data-reintentar-acceso>Try again</button>';
      if (!p.parentNode) g.insertBefore(p, g.querySelector('[data-acceso-form]') || null);
      var b = p.querySelector('[data-reintentar-acceso]');
      if (b && !b.__ok) { b.__ok = true; b.addEventListener('click', function () { location.reload(); }); }
    });
  }
  function entrarConRespuesta(j) {
    if (!j || j.result !== 'success' || !j.cek || !j.token) { var er = new Error((j && j.message) || 'error'); er.detalle = j && j.detalle; return Promise.reject(er); }
    var antes = [llave, hkdfBase, sesion];
    return probarLlaves(candidatos(j)).then(function () {
      sesion = leerToken(j.token); guardarSesion(j.cek); guardarExtras(j);
      try { localStorage.setItem('es_alumnos_comprobado', String(Date.now())); } catch (e) {}
    }).catch(function (e) {
      llave = antes[0]; hkdfBase = antes[1]; sesion = antes[2];
      if (esPropio()) {   // login correcto pero este sitio especializado no abre: se guarda la sesión (abre los sitios base) y aquí se avisa
        sesion = leerToken(j.token); guardarSesion(j.cek); guardarExtras(j);
        try { localStorage.setItem('es_alumnos_comprobado', String(Date.now())); } catch (e2) {}
        if (!(j.sitios && j.sitios.indexOf(CFG.sitio) >= 0)) { sinSitio(); throw errSinSitio(); }
      }
      throw e;
    });
  }
  function pedirCodigo(correo) { return api({ accion: 'codigo', correo: correo, sitio: CFG.sitio }); }
  function validarCodigo(correo, codigo) { return api({ accion: 'verificar', correo: correo, codigo: codigo, sitio: CFG.sitio }).then(entrarConRespuesta); }
  function conGoogle(credential) { return api({ accion: 'google', credential: credential, sitio: CFG.sitio }).then(entrarConRespuesta); }
  function comprobarSesion() {      // como mucho cada 1 h al cargar una página; guardar y «My progress» además cierran al instante (ver api)
    if (!sesion) return;
    var ult = 0; try { ult = +localStorage.getItem('es_alumnos_comprobado') || 0; } catch (e) {}
    if (Date.now() - ult < 3600e3 && extras) return;      // sin la lista de sitios guardada (sesión de antes de v6-sitios) se pregunta ya
    api({ accion: 'sesion', token: sesion.t, sitio: CFG.sitio }).then(function (j) {      // api() ya cierra la sesión si el alumno fue quitado
      if (j.result === 'success') { guardarExtras(j); try { localStorage.setItem('es_alumnos_comprobado', String(Date.now())); } catch (e) {} }
    }, function () {});
  }


  /* ---------- página ---------- */
  var resolverListo, listo = new Promise(function (r) { resolverListo = r; });
  function bloques() { return Array.prototype.slice.call(document.querySelectorAll('script[data-acceso-bloque]')); }
  function pendiente() { return bloques().length > 0; }
  function marcar(dentro) {
    var html = document.documentElement;
    html.classList.toggle('acceso-alumno', !!dentro);
    html.classList.toggle('acceso-visitante', !dentro);
    html.classList.toggle('acceso-con-progreso', !!(dentro && sesion));
    document.querySelectorAll('[data-acceso-salir]').forEach(function (b) { b.hidden = !dentro; b.textContent = '✓ ' + (sesion ? sesion.n : 'Student') + ' · Log out'; });
    document.querySelectorAll('[data-solo-progreso]').forEach(function (b) { b.hidden = !(dentro && sesion); });
    document.querySelectorAll('.acceso-btn[data-acceso-abrir]').forEach(function (b) { b.hidden = !!dentro; });
  }
  function abrirBloques() {
    var bs = bloques();
    return Promise.all(bs.map(function (s) {
      return descifrarTexto(JSON.parse(s.textContent)).then(function (html) {
        var t = document.createElement('template'); t.innerHTML = html;
        s.parentNode.replaceChild(t.content, s);
      });
    })).then(function () {
      document.querySelectorAll('[data-acceso-gate]').forEach(function (g) { g.remove(); });
      if (bs.length) document.dispatchEvent(new CustomEvent('acceso:contenido'));
    });
  }
  function entrar() {
    marcar(true); pintarSitios();
    return abrirBloques().then(function () { resolverListo(true); document.dispatchEvent(new CustomEvent('acceso:entrada')); });
  }

  /* ---------- formulario (gate y modal): correo + código, Google, contraseña común ---------- */
  function formulario(idPrefijo) {
    var f = document.createElement('div');
    f.className = 'acceso-form'; f.setAttribute('data-acceso-form', ''); f.lang = 'en';
    f.innerHTML =
      '<form class="acceso-paso" data-paso="correo" novalidate><label for="' + idPrefijo + '-e">Your email</label>' +
      '<div class="acceso-fila"><input id="' + idPrefijo + '-e" name="e" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="you@example.com" required>' +
      '<button class="acceso-entrar" type="submit">Send code</button></div>' +
      '<p class="acceso-ayuda">We email you a 6-digit code. Use the email you gave Edison.</p></form>' +
      '<form class="acceso-paso" data-paso="codigo" novalidate hidden><label for="' + idPrefijo + '-c">6-digit code</label>' +
      '<div class="acceso-fila"><input id="' + idPrefijo + '-c" name="c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>' +
      '<button class="acceso-entrar" type="submit">Log in</button></div>' +
      '<p class="acceso-ayuda"><span data-enviado></span> <button type="button" class="acceso-link-btn" data-otro-correo>Use another email</button></p></form>' +
      ((CFG.google || CFG.googleMock) ? '<div class="acceso-o"><span>or</span></div><div class="acceso-google"></div>' : '') +
      (CFG.compartida ? '<p class="acceso-ayuda acceso-alt"><button type="button" class="acceso-link-btn" data-usar-clave>Use the class password instead</button></p>' +
        '<form class="acceso-paso" data-paso="clave" novalidate hidden><label for="' + idPrefijo + '-pw">Class password</label>' +
        '<div class="acceso-fila"><input id="' + idPrefijo + '-pw" name="pw" type="password" autocomplete="current-password" required>' +
        '<button class="acceso-entrar" type="submit">Unlock</button></div></form>' : '') +
      '<p class="acceso-error" role="alert" hidden></p>';
    return f;
  }
  var ERRORES = { codigo: 'That code is not correct. Check it and try again.', caducado: 'That code has expired. Ask for a new one.',
    intentos: 'Too many attempts. Ask for a new code.', no_permitido: 'This Google account is not on the student list. Ask Edison to add your email.',
    limite: 'Too many codes requested. Please wait 15 minutes.', clave: 'That password is not correct. Check it and try again.',
    correo: 'Please write a valid email.', red: 'No connection. Please try again.',
    llave: 'Your access key is out of date. Reload the page and try again.', google_fetch: 'Google could not verify your sign-in. Please try again, or use your email code.', google_iss: 'Google could not verify your sign-in. Please try again, or use your email code.', google_email: 'Google says this email is not verified. Use your email code instead.', google_exp: 'Your Google sign-in expired. Please try again.',
    token: 'Google could not verify your sign-in. Please try again, or use your email code.', google_token: 'Google could not verify your sign-in. Please try again, or use your email code.',
    google_aud: 'Google could not verify your sign-in. Please try again, or use your email code.', google_config: 'Google sign-in is not available yet. Please use your email code.',
    revocado: 'This email is no longer on the student list. Ask Edison.', sin_sitio: 'You are logged in, but your account does not include this course. Ask Edison to add it.', config: 'Something went wrong on our side. Please try again later.', otro: 'Something went wrong. Please try again.' };
  function conectar(f, alEntrar) {
    if (f.__acceso) return; f.__acceso = true;
    var err = f.querySelector('.acceso-error'), correo = '';
    var SIN_CODIGO = { sin_sitio: 1, codigo: 1, caducado: 1, intentos: 1, limite: 1, clave: 1, correo: 1, red: 1, no_permitido: 1, revocado: 1 };
    function error(k, det) {   // los errores técnicos llevan su código entre corchetes (ayuda a diagnosticar; quitar cuando todo funcione)
      err.textContent = (ERRORES[k] || ERRORES.otro) + (SIN_CODIGO[k] ? '' : ' [' + k + (det ? ': ' + det : '') + ']'); err.hidden = false;
    }   // «No connection» solo cuando de verdad falla la red (fetch)
    function ocupado(btn, si, txt) { btn.disabled = si; if (txt) btn.textContent = txt; }
    function hecho(tipo) {
      if (window.gtag) gtag('event', 'acceso_alumno', { sitio: location.hostname, tipo: tipo });
      entrar().then(function () { if (alEntrar) alEntrar(); });
    }
    var pc = f.querySelector('[data-paso=correo]'), pk = f.querySelector('[data-paso=codigo]'), pw = f.querySelector('[data-paso=clave]');
    pc.addEventListener('submit', function (ev) {
      ev.preventDefault(); err.hidden = true;
      var v = pc.querySelector('input').value.trim().toLowerCase(), b = pc.querySelector('button');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { error('correo'); return; }
      ocupado(b, true, 'Sending…');
      pedirCodigo(v).then(function (j) {
        ocupado(b, false, 'Send code');
        if (j.result !== 'success') { error(j.message); return; }
        correo = v; pc.hidden = true; pk.hidden = false;
        pk.querySelector('[data-enviado]').textContent = 'If ' + v + ' is on Edison\u2019s student list, a code is on its way (check spam too). It is valid for 10 minutes.';
        pk.querySelector('input').focus();
      }, function () { ocupado(b, false, 'Send code'); error('red'); });
    });
    pk.addEventListener('submit', function (ev) {
      ev.preventDefault(); err.hidden = true;
      var inp = pk.querySelector('input'), b = pk.querySelector('button'), v = inp.value.replace(/\D/g, '');
      if (v.length !== 6) { error('codigo'); return; }
      ocupado(b, true, 'Checking…');
      validarCodigo(correo, v).then(function () { ocupado(b, false, 'Log in'); hecho('correo'); },
        function (e) { ocupado(b, false, 'Log in'); error(e.message === 'Failed to fetch' ? 'red' : e.message, e.detalle); inp.select(); });
    });
    f.querySelector('[data-otro-correo]').addEventListener('click', function () { pk.hidden = true; pc.hidden = false; err.hidden = true; pc.querySelector('input').focus(); });
    var bu = f.querySelector('[data-usar-clave]');
    if (bu) bu.addEventListener('click', function () { pw.hidden = !pw.hidden; if (!pw.hidden) pw.querySelector('input').focus(); });
    if (pw) pw.addEventListener('submit', function (ev) {
      ev.preventDefault(); err.hidden = true;
      var inp = pw.querySelector('input'), b = pw.querySelector('button');
      ocupado(b, true, 'Checking…');
      probar(inp.value).then(function (ok) { ocupado(b, false, 'Unlock'); if (!ok) { error('clave'); inp.select(); return; } hecho('comun'); });
    });
    var g = f.querySelector('.acceso-google');
    if (g) botonGoogle(g, function (cred) {
      err.hidden = true;
      conGoogle(cred).then(function () { hecho('google'); }, function (e) { error(e.message === 'Failed to fetch' ? 'red' : e.message, e.detalle); });
    });
  }
  /* Google Identity Services: el botón oficial; el Apps Script verifica el ID token y que el correo esté en la lista */
  var gisCarga = null, gisCallbacks = [];
  function botonGoogle(caja, cb) {
    if (CFG.googleMock) {   // solo pruebas locales con el mock (no hay Google de verdad)
      var b = document.createElement('button'); b.type = 'button'; b.className = 'acceso-google-mock'; b.textContent = 'Continue with Google (test)';
      b.addEventListener('click', function () { var e = prompt('Google account (test)'); if (e) cb('mock:' + e.trim().toLowerCase()); });
      caja.appendChild(b); return;
    }
    gisCallbacks.push({ caja: caja, cb: cb });
    if (!gisCarga) gisCarga = new Promise(function (ok, mal) {
      var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = mal; document.head.appendChild(s);
    }).then(function () {
      google.accounts.id.initialize({ client_id: CFG.google, ux_mode: 'popup', callback: function (r) {
        // el botón está en un iframe de Google: se responde en el formulario visible (el modal tiene prioridad)
        var vis = gisCallbacks.filter(function (x) { return x.caja.offsetParent !== null; });
        (vis[vis.length - 1] || gisCallbacks[gisCallbacks.length - 1]).cb(r.credential);
      } });
    });
    gisCarga.then(function () {
      google.accounts.id.renderButton(caja, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(320, caja.clientWidth || 320) });
    }, function () { caja.hidden = true; });
  }
  var modal = null;
  function abrir() {
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'acceso-modal'; modal.hidden = true;
      modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'acceso-modal-t');
      modal.innerHTML = '<div class="acceso-caja" lang="en"><button type="button" class="acceso-cerrar" aria-label="Close">×</button>' +
        '<h2 id="acceso-modal-t">🔑 Student access</h2>' +
        '<p>Log in with your email. It unlocks Lecturas, Gramática and Vocabulario on this device for 30 days and saves your scores in My progress.</p></div>';
      var caja = modal.firstChild, f = formulario('acceso-modal');
      caja.appendChild(f);
      var p = document.createElement('p'); p.className = 'acceso-cta';
      p.innerHTML = 'Not a student yet? <a href="' + CLASES + '#section-5b0a4ba521825">Book a trial class</a>';
      caja.appendChild(p);
      document.body.appendChild(modal);
      conectar(f, cerrar);
      modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('.acceso-cerrar')) cerrar(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) cerrar(); });
    }
    modal.hidden = false;
    setTimeout(function () { var i = modal.querySelector('form:not([hidden]) input'); if (i) i.focus(); }, 30);
  }
  function cerrar() { if (modal) modal.hidden = true; }

  function descargarPdf(a) {
    var ruta = a.getAttribute('data-acceso-pdf'), nombre = a.getAttribute('data-nombre') || 'ficha.pdf';
    var txt = a.innerHTML; a.setAttribute('aria-busy', 'true');
    fetch(ruta).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(descifrarBinario).then(function (pdf) {
        var url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
        var d = document.createElement('a'); d.href = url; d.download = nombre; document.body.appendChild(d); d.click(); d.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        if (window.gtag) gtag('event', 'pdf_alumno', { archivo: nombre });
      }).catch(function () { alert('The PDF could not be opened. Please try again.'); })
      .then(function () { a.removeAttribute('aria-busy'); a.innerHTML = txt; });
  }

  function iniciar() {
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('[data-acceso-abrir],[data-acceso-salir],[data-acceso-pdf]');
      if (!t) return;
      if (t.hasAttribute('data-acceso-salir')) { ev.preventDefault(); salir(); return; }
      if (t.hasAttribute('data-acceso-pdf')) { ev.preventDefault(); if (llave) descargarPdf(t); else abrir(); return; }
      ev.preventDefault(); abrir();
    });
    var g = leerGuardada(), bytes = null;
    if (g && subtle) {
      try {
        if (g.slice(0, 2) === '3.') {          // v3: llave + token de sesión (vacío con la contraseña común)
          var p = g.split('.'); bytes = deB64(p[1]);
          if (p.length > 3) { sesion = leerToken(p.slice(2).join('.')); if (sesion.exp && sesion.exp * 1000 < Date.now()) throw new Error('caducado'); }
        } else bytes = deB64(g);               // v1: llave de la contraseña común (cookies actuales)
      } catch (e) { bytes = null; sesion = null; }
    }
    if (g && (!bytes || bytes.length !== 32)) { borrar(); bytes = null; sesion = null; }
    if (bytes && bytes.length === 32) { llaveBase = aB64(bytes); extras = leerExtras(); }
    document.querySelectorAll('[data-acceso-gate] [data-acceso-hueco]').forEach(function (h, i) {
      var f = formulario('acceso-gate-' + i); h.parentNode.replaceChild(f, h); conectar(f);
    });
    if (!bytes || !subtle) { marcar(false); resolverListo(false); return; }
    // sitio especializado + sesión: jamás se enseña el formulario mientras no sepamos si le corresponde (ni un instante)
    if (esPropio() && sesion && tieneSitio(CFG.sitio) === false) { sinSitio(); resolverListo(false); return; }
    if (esPropio() && sesion && !(extras && extras.k && extras.k[CFG.sitio])) mostrarComprobando();
    var apertura = probarLlaves(candidatos(null));
    if (sesion && CFG.api) {
      var faltaLista = !(extras && extras.s), faltaLlave = esPropio() && !(extras && extras.k && extras.k[CFG.sitio]);
      var pedida = (faltaLista || faltaLlave) ? pedirSesion() : null;   // una sola petición, enseguida (también en sitios base, para My progress)
      if (pedida && !faltaLlave) pedida.catch(function () {});
      if (faltaLlave) apertura = apertura.catch(function () { return pedida.then(usarSesionRemota); });   // no espera a que falle el descifrado local
      else apertura = apertura.catch(function (e) {
        if (!sesion || !CFG.api) throw e;
        if (esPropio()) mostrarComprobando();
        return pedirSesion().then(usarSesionRemota);
      });
    }
    var topeUi = setTimeout(function () { if (document.documentElement.classList.contains('acceso-comprobando')) avisoRed(); }, 8000);
    apertura.then(function () { clearTimeout(topeUi); quitarComprobando(); return entrar(); }).then(comprobarSesion).catch(function (e) {
      clearTimeout(topeUi);
      if (e && e.sinSitio) { llave = hkdfBase = null; marcar(false); quitarComprobando(); if (e.falta !== false) sinSitio(); resolverListo(false); return; }
      if (sesion && (e && (e.red || e.tope))) { llave = hkdfBase = null; marcar(false); avisoRed(); resolverListo(false); return; }   // sesión válida: no se muestra el formulario
      if (!(e && e.red)) borrar();     // sin conexión no se borra la sesión: al volver la red se recupera sola
      llave = hkdfBase = null; if (!(e && e.red)) sesion = null; quitarComprobando(true); marcar(false); resolverListo(false);
    });
  }

  /* ---------- puntajes y progreso (solo con login por correo o Google) ---------- */
  function alumno() { return sesion && (llave || soloSesion) ? { correo: sesion.e, nombre: sesion.n } : null; }
  function guardarResultado(r) {
    if (!alumno() || !CFG.api) return Promise.resolve(false);
    var d = { accion: 'progreso', token: sesion.t, sitio: CFG.sitio, fecha: new Date().toISOString() };
    Object.keys(r).forEach(function (k) { d[k] = r[k]; });
    return api(d).then(function (j) { return j.result === 'success'; }, function () { return false; });
  }
  function historial() {
    if (!alumno() || !CFG.api) return Promise.reject(new Error('sin-sesion'));
    return api({ accion: 'historial', token: sesion.t, sitio: CFG.sitio }).then(function (j) { if (j.result !== 'success') throw new Error(j.message || 'error'); return j.filas || []; });
  }
  // «My results» del test de nivel (solo sitio test): el servidor toma el correo del TOKEN verificado, no de lo que envíe el navegador
  function misResultadosTest() {
    if (!alumno() || !CFG.api) return Promise.reject(new Error('sin-sesion'));
    return api({ accion: 'mis_resultados_test', token: sesion.t, sitio: CFG.sitio }).then(function (j) { if (j.result !== 'success') throw new Error(j.message || 'error'); return j.filas || []; });
  }
  function aviso(txt) {
    var a = document.querySelector('.progreso-aviso');
    if (!a) { a = document.createElement('p'); a.className = 'progreso-aviso'; a.setAttribute('role', 'status'); a.lang = 'en'; document.body.appendChild(a); }
    a.innerHTML = txt; a.classList.add('visible'); clearTimeout(a.__t); a.__t = setTimeout(function () { a.classList.remove('visible'); }, 3500);
  }
  document.addEventListener('ejercicio:terminado', function (ev) {
    var d = ev.detail || {};
    if (!alumno()) { if (!llave) aviso('🔑 <a href="#acceso" data-acceso-abrir>Log in</a> to save your score in My progress.'); return; }
    var h1 = document.querySelector('main h1'), seg = location.pathname.split('/').filter(Boolean);
    guardarResultado({ tema: d.tema || seg[seg.length - 1] || 'inicio', tema_titulo: d.tema_titulo || (h1 ? h1.textContent.trim() : document.title),
      ejercicio: d.ejercicio || '', ejercicio_titulo: d.titulo || '', numero: d.numero || 0, aciertos: d.aciertos, total: d.total,
      porcentaje: d.total ? Math.round(100 * d.aciertos / d.total) : 0, total_ejercicios: document.querySelectorAll('article.ejercicio').length,
      detalles: d.detalles || '' }).then(function (ok) { aviso(ok ? '✓ Saved to <a href="' + CFG.miProgreso + '">My progress</a>' : 'Your score could not be saved right now.'); });
  });

  /* ---------- página «My progress» ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fechaCorta(f) { var d = new Date(f); return isNaN(d) ? esc(f) : d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }); }
  function pintarProgreso(caja) {
    var cont = caja.querySelector('[data-progreso-cuerpo]');
    if (!llave && !sesion) { cont.innerHTML = '<p>Log in with your email to see your scores and your progress.</p><p><button type="button" class="acceso-entrar" data-acceso-abrir>🔑 Log in</button></p>'; return; }
    if (!sesion) { cont.innerHTML = '<p>You are using the shared class password. To save your scores and see your progress, log out and log in with your email.</p>'; return; }
    cont.innerHTML = '<p>Loading your progress…</p>';
    Promise.all([historial(), sitiosListos()]).then(function (r) {
      var perm = r[1], filas = r[0].filter(function (f) { return !f.sitio || perm.indexOf(f.sitio) >= 0; });   // solo lo de los sitios a los que tiene acceso
      if (!filas.length) { cont.innerHTML = '<p>Hi ' + esc(sesion.n) + '! You have no saved exercises yet. Finish an exercise in any topic and it will appear here.</p>'; return; }
      filas.sort(function (a, b) { return String(a.fecha) < String(b.fecha) ? -1 : 1; });
      var temas = {}, orden = [];
      filas.forEach(function (f) {
        var k = f.sitio + '/' + f.tema, t = temas[k];
        if (!t) { t = temas[k] = { sitio: f.sitio, tema: f.tema, titulo: f.tema_titulo || f.tema, ej: {}, ultima: f.fecha, total_ej: 0 }; orden.push(k); }
        t.ultima = f.fecha; t.total_ej = Math.max(t.total_ej, +f.total_ejercicios || 0);
        var e = t.ej[f.ejercicio] || (t.ej[f.ejercicio] = { mejor: 0 });
        e.mejor = Math.max(e.mejor, +f.porcentaje || 0);
      });
      var nEj = 0, sumaMejor = 0;
      orden.forEach(function (k) {
        Object.keys(temas[k].ej).forEach(function (i) { nEj++; sumaMejor += temas[k].ej[i].mejor; });
      });
      var prom = nEj ? Math.round(sumaMejor / nEj) : 0;
      var h = '<p class="progreso-hola">Hi <b>' + esc(sesion.n) + '</b>! Here is everything you have practised.</p>' +
        '<ul class="progreso-cifras"><li><b>' + orden.length + '</b> topics</li><li><b>' + nEj + '</b> exercises done</li><li><b>' + prom + ' %</b> average (first try)</li></ul>' +
        '<h2>Topics</h2><ul class="progreso-temas">';
      orden.slice().reverse().forEach(function (k) {
        var t = temas[k], ids = Object.keys(t.ej), mejor = Math.round(ids.reduce(function (s, i) { return s + t.ej[i].mejor; }, 0) / ids.length);
        h += '<li><a href="' + esc((URLS[t.sitio] || '/') + t.tema + (t.sitio === 'medical' ? '.html' : '/')) + '"><strong lang="es">' + esc(t.titulo) + '</strong></a>' +
          '<span class="progreso-meta">' + esc(t.sitio) + ' · ' + ids.length + (t.total_ej ? ' / ' + t.total_ej : '') + ' exercises · last ' + fechaCorta(t.ultima) + '</span>' +
          '<span class="progreso-barra" role="img" aria-label="Best score ' + mejor + ' %"><i style="width:' + mejor + '%"></i></span><b class="progreso-pct">' + mejor + ' %</b></li>';
      });
      h += '</ul><h2>Evolution</h2><p class="progreso-nota">Your last ' + Math.min(20, filas.length) + ' exercises, oldest to newest (score at the first try).</p><ol class="progreso-evolucion">';
      filas.slice(-20).forEach(function (f) {
        var p = +f.porcentaje || 0;
        h += '<li title="' + esc(f.tema_titulo + ' · ' + (f.ejercicio_titulo || f.ejercicio) + ' · ' + p + ' %') + '"><i style="height:' + Math.max(4, p) + '%"></i><span>' + p + '</span></li>';
      });
      cont.innerHTML = h + '</ol>';
    }).catch(function () { cont.innerHTML = '<p>Your progress could not be loaded right now. Please try again later.</p>'; });
  }
  document.addEventListener('acceso:entrada', function () { document.querySelectorAll('[data-mi-progreso]').forEach(pintarProgreso); });
  listo.then(function (ok) { if (!ok) document.querySelectorAll('[data-mi-progreso]').forEach(pintarProgreso); });

  window.EdisonAcceso = {
    pendiente: pendiente, desbloqueado: function () { return !!llave; }, probar: probar,
    alumno: alumno, guardarResultado: guardarResultado, historial: historial, misResultadosTest: misResultadosTest, pedirCodigo: pedirCodigo, validarCodigo: validarCodigo,
    descifrarJSON: descifrarJSON, descifrarTexto: descifrarTexto, abrir: abrir, salir: salir, listo: listo, sitios: sitios, tieneSitio: tieneSitio, sitiosListos: sitiosListos,
    esCifrado: function (o) { return !!(o && o.acceso_cifrado === 1 && o.ct); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();

/* tematicos.js — Tests de repaso «Español médico» (5) y «Español para la industria musical» (5) en test.edisonspanish.com
   Contenido: tematicos/<serie>-test-<n>.json (copia exacta de los archivos validados por Asesor).
   Reglas: sin intro larga, opciones en orden fijo, «Comprobar» con retroalimentación inmediata, 2.º intento
   («Casi. Inténtalo otra vez.»), nota oficial = 1.er intento, pistas letra por letra en escritura, corrección tolerante
   (sin tildes, sin ñ, sin ¿¡, sin mayúsculas; acepta «aceptadas» y «palabra_clave»), micrófono opcional (Web Speech API, es-US),
   medidor de avance y checklist final con enlace a cada unidad. No envía nada al servidor. */
(function () {
  'use strict';
  var SERIES = {
    medical: { nombre: 'Español médico', nombreEn: 'Medical Spanish', sitio: 'medical.edisonspanish.com', icono: '🩺' },
    music: { nombre: 'Español para la industria musical', nombreEn: 'Spanish for the Music Industry', sitio: 'music.edisonspanish.com', icono: '🎵' },
    realestate: { nombre: 'Español para bienes raíces', nombreEn: 'Spanish for Real Estate', sitio: 'realestate.edisonspanish.com', icono: '🏠', accesoSitio: 'realestate', filtrarEnlaces: true, enviar: true },
    dental: { nombre: 'Español para dentistas', nombreEn: 'Spanish for Dentists', sitio: 'dental.edisonspanish.com', icono: '🦷', accesoSitio: 'dental', filtrarEnlaces: true, enviar: true },
    models: { nombre: 'Español para modelos e influencers', nombreEn: 'Spanish for Models & Influencers', sitio: 'models.edisonspanish.com', icono: '✨', accesoSitio: 'models', filtrarEnlaces: true, enviar: true, opcional: true }
  };
  var ORDEN_SERIES = ['medical', 'music', 'realestate', 'dental', 'models'];
  var publicadas = null;
  function cargarPublicadas() {
    if (publicadas) return Promise.resolve(publicadas);
    return fetch('tematicos/unidades-publicadas.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
      publicadas = d && typeof d === 'object' ? d : {};
      return publicadas;
    }).catch(function () { publicadas = {}; return publicadas; });
  }
  function unidadPublicada(serie, unidad) {
    var s = SERIES[serie];
    if (!s || !s.filtrarEnlaces) return true;
    var lista = publicadas && publicadas[serie];
    if (!Array.isArray(lista)) return false;
    return lista.indexOf(Number(unidad)) >= 0;
  }
  function serieDisponible(serie) {
    var s = SERIES[serie];
    if (!s) return Promise.resolve(false);
    if (!s.opcional) return Promise.resolve(true);
    return fetch('tematicos/' + serie + '-test-1.json', { cache: 'no-cache' }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  var LETRAS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var esPaginaTest = !!document.querySelector('[data-tematico-pagina]');
  var app = document.getElementById('app');

  function h(tag, attrs, hijos) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (c) { if (c == null) return; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function alumnoActual() {
    try { var a = window.EdisonAcceso && EdisonAcceso.alumno && EdisonAcceso.alumno(); return a && a.correo ? a : null; } catch (e) { return null; }
  }
  function claveHechos() { var a = alumnoActual(); return 'test-tematicos:hechos:' + String(a ? a.correo : '').toLowerCase(); }
  function leerHechos() { try { return JSON.parse(localStorage.getItem(claveHechos()) || '{}') || {}; } catch (e) { return {}; } }
  function guardarHecho(id, pct, puntos, total) {
    try { var o = leerHechos(); var prev = o[id]; if (!prev || pct >= prev.pct) o[id] = { pct: pct, puntos: puntos, total: total, fecha: new Date().toISOString().slice(0, 10) }; localStorage.setItem(claveHechos(), JSON.stringify(o)); } catch (e) {}
  }

  /* ---------- normalización tolerante ---------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[¿?¡!.,;:"“”«»()\[\]…]/g, ' ')
      .replace(/['’]/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function respuestasValidas(it) {
    var l = (it.aceptadas || []).slice();
    if (it.respuesta) l.push(it.respuesta);
    if (it.palabra_clave) l.push(it.palabra_clave);
    var v = [], seen = {};
    l.forEach(function (x) { var n = norm(x); if (n && !seen[n]) { seen[n] = 1; v.push(n); } });
    return v;
  }
  function esEscritaCorrecta(it, texto) { var n = norm(texto); return !!n && respuestasValidas(it).indexOf(n) >= 0; }
  function esOpcionCorrecta(it, idx) {
    if (idx == null) return false;
    if (typeof it.correcta_indice === 'number') return idx === it.correcta_indice;
    return norm(it.opciones[idx]) === norm(it.correcta);
  }
  function objetivoPista(it) { return String(it.respuesta || (it.aceptadas && it.aceptadas[0]) || it.palabra_clave || ''); }
  function formaCorrecta(it) {
    if (it.tipo === 'opcion_multiple') {
      var i = typeof it.correcta_indice === 'number' ? it.correcta_indice : it.opciones.indexOf(it.correcta);
      return LETRAS[i] + '. ' + it.opciones[i];
    }
    return String(it.respuesta || (it.aceptadas && it.aceptadas[0]) || '');
  }
  function otrasAceptadas(it) {
    if (it.tipo !== 'completar') return [];
    var base = norm(formaCorrecta(it)), out = [], seen = {}; seen[base] = 1;
    (it.aceptadas || []).forEach(function (a) { var n = norm(a); if (n && !seen[n]) { seen[n] = 1; out.push(a); } });
    return out;
  }

  /* ================= PORTADA: dos secciones nuevas ================= */
  if (!esPaginaTest) {
    var pintando = false;
    function tarjeta(serie, n, hechos) {
      var id = serie + '-' + n, hecho = hechos[id];
      return h('li', { class: 'test-tarjeta tematico-tarjeta' + (hecho ? ' hecho' : ''), 'data-tematico-tarjeta': id }, [
        h('div', { class: 'tematico-tarjeta-txt' }, [
          h('strong', { text: 'Test ' + n }),
          h('span', { class: 'tematico-tema', 'data-tema': id }),
          hecho ? h('span', { class: 'test-hecho', text: ' ✓ Done · ' + hecho.puntos + '/' + hecho.total + ' (' + Math.round(hecho.pct) + ' %)' }) : null
        ]),
        h('a', { class: 'btn', href: 'tematico.html?t=' + id, 'data-tematico': id }, [hecho ? 'Take Test ' + n + ' again' : 'Start Test ' + n])
      ]);
    }
    function seccion(serie, hechos) {
      var s = SERIES[serie], lis = [];
      for (var n = 1; n <= 5; n++) lis.push(tarjeta(serie, n, hechos));
      return h('div', { class: 'caja tematico-seccion', 'data-seccion-tematica': serie, lang: 'en' }, [
        h('h2', {}, [s.icono + ' ' + s.nombre + ' ', h('span', { class: 'tematico-en', text: '· ' + s.nombreEn })]),
        h('p', { class: 'privacidad', text: 'Review tests for ' + s.sitio + '. One question per screen, with instant feedback and a second try. At the end you see what you can already say and what to review.' }),
        h('ul', { class: 'test-lista' }, lis)
      ]);
    }
    var temasCache = {};
    function rellenarTemas() {
      Object.keys(SERIES).forEach(function (serie) {
        for (var n = 1; n <= 5; n++) (function (id) {
          var el = document.querySelector('[data-tema="' + id + '"]');
          if (!el || el.textContent) return;
          if (temasCache[id]) { el.textContent = temasCache[id]; return; }
          fetch('tematicos/' + id.replace('-', '-test-') + '.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
            if (!d) return;
            var t = String(d.titulo_en || '').split(' · ').slice(2).join(' · ');
            temasCache[id] = t + ' · ' + d.total_items + ' questions';
            var e2 = document.querySelector('[data-tema="' + id + '"]'); if (e2) e2.textContent = temasCache[id];
          }).catch(function () {});
        })(serie + '-' + n);
      });
    }
    function pintarPortada() {
      if (pintando || !app) return;
      var lista = app.querySelector('.test-lista[data-seccion="tests"]');
      if (!lista || app.querySelector('[data-seccion-tematica]')) return;
      var caja = lista.closest('.caja');
      if (!caja) return;
      pintando = true;
      var hechos = leerHechos();
      if (!caja.querySelector('.tematico-titulo-nivel')) {
        var h2 = caja.querySelector('h2');
        if (h2) caja.insertBefore(h('h2', { class: 'tematico-titulo-nivel', text: 'Spanish level tests (A1–B2)' }), h2);
      }
      var general = app.querySelector('[data-slot="test-general"]');
      var ref = general || caja;
      var med = seccion('medical', hechos), mus = seccion('music', hechos);
      ref.parentNode.insertBefore(med, ref.nextSibling);
      med.parentNode.insertBefore(mus, med.nextSibling);
      pintando = false;
      rellenarTemas();
      anadirSeriesConAcceso(hechos);
    }
    var accesoSeriesPedido = false;
    function anadirSeriesConAcceso(hechos) {
      if (accesoSeriesPedido) return;
      accesoSeriesPedido = true;
      var sitiosP = (window.EdisonAcceso && EdisonAcceso.sitiosListos) ? EdisonAcceso.sitiosListos() : Promise.resolve([]);
      Promise.all([sitiosP, serieDisponible('models')]).then(function (res) {
        var lista = res[0] || [];
        var modelsOk = res[1];
        var anchor = app.querySelector('[data-seccion-tematica="music"]');
        if (!anchor) return;
        ['realestate', 'dental', 'models'].forEach(function (serie) {
          var s = SERIES[serie];
          if (s.opcional && !modelsOk) return;
          if (!lista || lista.indexOf(s.accesoSitio) < 0) return;
          if (app.querySelector('[data-seccion-tematica="' + serie + '"]')) return;
          var sec = seccion(serie, hechos || leerHechos());
          anchor.parentNode.insertBefore(sec, anchor.nextSibling);
          anchor = sec;
        });
        rellenarTemas();
      }).catch(function () {});
    }
    if (app && window.MutationObserver) new MutationObserver(pintarPortada).observe(app, { childList: true, subtree: true });
    pintarPortada();
    return;
  }

  /* ================= PÁGINA DE UN TEST TEMÁTICO ================= */
  var params = new URLSearchParams(location.search);
  var tid = String(params.get('t') || '');
  var m = /^(medical|music|realestate|dental|models)-([1-5])$/.exec(tid);
  var T = null, R = null;

  function mostrar(nodos) {
    app.textContent = '';
    nodos.forEach(function (n) { if (n) app.appendChild(n); });
    try { app.focus({ preventScroll: true }); } catch (e) {}
    window.scrollTo(0, 0);
  }
  function volver(txt) { return h('a', { class: 'btn btn-sec', href: './', 'data-volver': '' }, [txt || 'Back to the tests']); }
  function error(msg) { mostrar([h('p', { class: 'error', text: msg }), h('div', { class: 'acciones' }, [volver()])]); }

  function empezar() {
    if (!m) { error('This test does not exist.'); return; }
    var serieCfg = SERIES[m[1]];
    var accesoSerie = Promise.resolve(true);
    if (serieCfg && serieCfg.accesoSitio) {
      accesoSerie = ((window.EdisonAcceso && EdisonAcceso.sitiosListos) ? EdisonAcceso.sitiosListos() : Promise.resolve([])).then(function (l) {
        return !!(l && l.indexOf(serieCfg.accesoSitio) >= 0);
      });
    }
    Promise.all([
      fetch('tematicos/' + m[1] + '-test-' + m[2] + '.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }),
      accesoSerie,
      cargarPublicadas()
    ]).then(function (res) {
      if (!res[1]) { error('This test is not enabled for your account.'); return; }
      var d = res[0];
      T = d;
      document.title = (d.titulo_en || d.titulo) + ' · Edison Spanish';
      R = { pos: 0, items: d.items.map(function () { return { intentos: 0, primero: null, segundo: false, pistas: 0, resuelto: false, estado: null, elegida: null, texto: '' }; }) };
      pantallaItem();   // sin_intro_larga: directo al ítem 1
    }).catch(function () { error('The test could not be loaded. Please reload the page.'); });
  }

  /* micrófono (Web Speech API gratuita del navegador) */
  var Reconocer = window.SpeechRecognition || window.webkitSpeechRecognition || null, dictado = null;
  function detenerDictado() { if (dictado) { try { dictado.stop(); } catch (e) {} } }

  function pantallaItem() {
    detenerDictado();
    var it = T.items[R.pos], st = R.items[R.pos], n = T.items.length;
    var serie = SERIES[m[1]];
    var cab = h('div', { class: 'progreso tematico-progreso' }, [
      h('div', { class: 'progreso-txt' }, [
        h('span', {}, [h('span', { class: 'nivel-chip', text: serie.nombre }), ' · Test ' + m[2]]),
        h('span', { 'data-contador': '', text: 'Pregunta ' + (R.pos + 1) + ' de ' + n })
      ]),
      h('div', { class: 'barra-prog' }, [h('div', { style: 'width:' + (R.pos / n * 100) + '%' })])
    ]);
    var titulo = h('h1', { class: 'tematico-titulo', lang: 'es', text: T.titulo });
    var caja = h('div', { class: 'caja tematico-item', 'data-item': it.id, 'data-tipo': it.tipo });
    if (it.instruccion) caja.appendChild(h('p', { class: 'instruccion', lang: 'es', text: it.instruccion }));
    var fb = h('div', { class: 'tematico-fb', 'data-fb': '', role: 'status', 'aria-live': 'polite' });
    var acciones = h('div', { class: 'acciones tematico-acciones' });
    var comprobar = h('button', { class: 'btn', type: 'button', 'data-comprobar': '' }, ['Comprobar']);
    var siguiente = h('button', { class: 'btn', type: 'button', 'data-siguiente': '', hidden: true }, [R.pos + 1 < n ? 'Siguiente' : 'Ver resultado']);
    siguiente.addEventListener('click', avanzar);

    if (it.tipo === 'opcion_multiple') {
      caja.appendChild(h('p', { class: 'enunciado', lang: 'es', text: it.enunciado }));
      var ops = h('div', { class: 'opciones', role: 'radiogroup', 'aria-label': 'Opciones' });
      it.opciones.forEach(function (op, i) {   // mezclar_opciones: false → orden fijo del JSON
        var b = h('button', { class: 'opcion', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-opcion': String(i) }, [
          h('span', { class: 'letra', text: LETRAS[i] }), h('span', { lang: 'es', text: op })
        ]);
        b.addEventListener('click', function () {
          if (st.resuelto) return;
          st.elegida = i;
          ops.querySelectorAll('.opcion').forEach(function (o) { o.setAttribute('aria-checked', o === b ? 'true' : 'false'); o.classList.remove('op-reintento'); });
          fbSiVacio();
        });
        ops.appendChild(b);
      });
      caja.appendChild(ops);
      comprobar.addEventListener('click', function () {
        if (st.resuelto) return;
        if (st.elegida == null) { aviso(fb, 'Elige una opción primero.'); return; }
        evaluar(esOpcionCorrecta(it, st.elegida));
      });
    } else {
      var partes = String(it.enunciado).split('___');
      var input = h('input', { type: 'text', class: 'hueco tematico-hueco', 'data-respuesta': '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'es', 'aria-label': 'Tu respuesta' });
      input.value = st.texto || '';
      input.addEventListener('input', function () { st.texto = input.value; });
      caja.appendChild(h('p', { class: 'enunciado', lang: 'es' }, [partes[0], input, partes.slice(1).join('___')]));
      var pista = h('p', { class: 'tematico-pista', 'data-pista': '', lang: 'es', hidden: true });
      var btnPista = h('button', { class: 'btn btn-sec btn-peq', type: 'button', 'data-btn-pista': '' }, ['💡 Pista (letra por letra)']);
      function pintarPista() {
        if (!st.pistas) { pista.hidden = true; return; }
        var obj = objetivoPista(it), k = 0, out = '';
        for (var i = 0; i < obj.length; i++) {
          var c = obj[i];
          if (c === ' ') { out += '   '; continue; }
          out += (k < st.pistas ? c : '_') + ' ';
          k++;
        }
        pista.hidden = false;
        pista.textContent = 'Pista: ' + out.trim() + '  (' + st.pistas + (st.pistas === 1 ? ' letra)' : ' letras)');
      }
      btnPista.addEventListener('click', function () {
        if (st.resuelto) return;
        var max = objetivoPista(it).replace(/\s/g, '').length;
        if (st.pistas < Math.max(1, max - 1)) st.pistas++;   // nunca revela la respuesta completa
        pintarPista();
      });
      var mic = h('button', { class: 'btn btn-sec btn-peq tematico-mic', type: 'button', 'data-mic': '', 'aria-pressed': 'false' }, ['🎤 Hablar']);
      var micEst = h('span', { class: 'tematico-mic-estado', 'data-mic-estado': '', role: 'status', lang: 'es' });
      mic.addEventListener('click', function () {
        if (st.resuelto) return;
        if (dictado) { detenerDictado(); return; }
        if (!Reconocer) { micEst.textContent = 'Tu navegador no reconoce la voz. Puedes escribir tu respuesta.'; return; }
        var r; try { r = new Reconocer(); } catch (e) { micEst.textContent = 'El micrófono no está disponible en este navegador.'; return; }
        r.lang = 'es-US'; r.interimResults = true; r.maxAlternatives = 1; r.continuous = false;
        var final = '', huboError = false;
        dictado = r;
        mic.textContent = '⏹ Detener'; mic.classList.add('grabando'); mic.setAttribute('aria-pressed', 'true'); micEst.textContent = 'Escuchando…';
        r.onresult = function (e) {
          var inter = ''; final = '';
          for (var i = 0; i < e.results.length; i++) { var x = e.results[i][0] ? e.results[i][0].transcript : ''; if (e.results[i].isFinal) final += ' ' + x; else inter += ' ' + x; }
          var t = (final + ' ' + inter).replace(/\s+/g, ' ').trim();
          if (t) { input.value = t; st.texto = t; }
        };
        r.onerror = function (e) {
          huboError = true; var k = e && e.error;
          micEst.textContent = (k === 'not-allowed' || k === 'service-not-allowed') ? 'Necesito permiso para usar el micrófono.' : k === 'no-speech' ? 'No te oí. Prueba otra vez.' : k === 'aborted' ? '' : k === 'audio-capture' ? 'No encuentro un micrófono en este dispositivo.' : 'No se pudo usar el micrófono. Puedes escribir tu respuesta.';
        };
        r.onend = function () {
          mic.textContent = '🎤 Hablar'; mic.classList.remove('grabando'); mic.setAttribute('aria-pressed', 'false');
          if (dictado === r) dictado = null;
          if (!huboError) { var t = final.replace(/\s+/g, ' ').trim(); if (t) { input.value = t; st.texto = t; micEst.textContent = 'Oí: «' + t + '»'; } else if (micEst.textContent === 'Escuchando…') micEst.textContent = 'No te oí. Prueba otra vez.'; }
        };
        try { r.start(); } catch (e) { dictado = null; mic.textContent = '🎤 Hablar'; micEst.textContent = 'No se pudo usar el micrófono. Puedes escribir tu respuesta.'; }
      });
      caja.appendChild(h('div', { class: 'tematico-ayudas' }, [btnPista, mic, micEst]));
      caja.appendChild(pista);
      pintarPista();
      comprobar.addEventListener('click', function () {
        if (st.resuelto) return;
        detenerDictado();
        st.texto = input.value;
        if (!norm(input.value)) { aviso(fb, 'Escribe tu respuesta primero.'); return; }
        evaluar(esEscritaCorrecta(it, input.value));
      });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (st.resuelto) avanzar(); else comprobar.click(); } });
    }
    caja.appendChild(fb);
    acciones.appendChild(comprobar); acciones.appendChild(siguiente);
    caja.appendChild(acciones);

    function fbSiVacio() { if (fb.getAttribute('data-estado') === 'aviso') { fb.textContent = ''; fb.removeAttribute('data-estado'); } }
    function evaluar(ok) {
      st.intentos++;
      if (st.intentos === 1) {
        st.primero = ok;
        if (!ok) st.primerFallo = it.tipo === 'opcion_multiple' ? (it.opciones && st.elegida != null ? it.opciones[st.elegida] : '') : (st.texto || '');
      }
      if (ok) {
        st.resuelto = true; st.estado = st.intentos === 1 ? 'bien' : 'bien2';
        if (st.intentos > 1) st.segundo = true;
        cerrar();
      } else if (st.intentos === 1) {
        st.estado = 'casi';
        pintarFb();
        if (it.tipo === 'opcion_multiple') {
          var b = caja.querySelector('[data-opcion="' + st.elegida + '"]'); if (b) b.classList.add('op-reintento');
        } else { var inp = caja.querySelector('[data-respuesta]'); if (inp) { inp.classList.add('op-reintento'); inp.focus(); inp.select(); } }
      } else {
        st.resuelto = true; st.estado = 'mal';
        cerrar();
      }
    }
    function cerrar() {
      comprobar.hidden = true; siguiente.hidden = false;
      caja.querySelectorAll('.opcion').forEach(function (o, i) {
        o.disabled = true;
        if (esOpcionCorrecta(it, i)) o.classList.add('op-correcta');
        else if (i === st.elegida) o.classList.add('op-incorrecta');
      });
      var inp = caja.querySelector('[data-respuesta]'); if (inp) { inp.readOnly = true; inp.classList.remove('op-reintento'); inp.classList.add(st.estado === 'mal' ? 'op-incorrecta' : 'op-correcta'); }
      caja.querySelectorAll('[data-btn-pista],[data-mic]').forEach(function (b) { b.disabled = true; });
      pintarFb();
      siguiente.focus();
    }
    function pintarFb() {
      fb.textContent = '';
      fb.className = 'tematico-fb';
      fb.setAttribute('data-estado', st.estado || '');
      if (st.estado === 'casi') {
        fb.classList.add('fb-casi');
        fb.appendChild(h('strong', { text: 'Casi. Inténtalo otra vez.' }));
        return;
      }
      if (st.estado === 'bien') { fb.classList.add('fb-bien'); fb.appendChild(h('strong', { text: '✓ ¡Correcto!' })); }
      else if (st.estado === 'bien2') { fb.classList.add('fb-bien2'); fb.appendChild(h('strong', { text: '✓ ¡Correcto en el segundo intento!' })); }
      else if (st.estado === 'mal') { fb.classList.add('fb-mal'); fb.appendChild(h('strong', { text: '✗ Incorrecto.' })); }
      // escritura: la forma correcta completa se muestra siempre debajo (también si se acertó sin tildes, etc.)
      var mostrarForma = st.estado === 'bien2' || st.estado === 'mal' || (st.estado === 'bien' && it.tipo === 'completar');
      if (mostrarForma) {
        fb.appendChild(h('p', { class: 'tematico-correcta', lang: 'es' }, ['Respuesta: ', h('strong', { text: formaCorrecta(it) })]));
        var otras = otrasAceptadas(it);
        if (otras.length) fb.appendChild(h('p', { class: 'tematico-otras', lang: 'es', text: 'También se acepta: ' + otras.join(' / ') }));
      }
      if (it.explicacion) fb.appendChild(h('p', { class: 'tematico-expl', lang: 'es', text: it.explicacion }));
    }
    mostrar([cab, titulo, caja]);
    if (it.tipo === 'completar') { var i0 = caja.querySelector('[data-respuesta]'); if (i0) i0.focus(); }
  }
  function aviso(fb, txt) { fb.className = 'tematico-fb fb-aviso'; fb.setAttribute('data-estado', 'aviso'); fb.textContent = txt; }
  function avanzar() {
    detenerDictado();
    if (R.pos + 1 < T.items.length) { R.pos++; pantallaItem(); } else pantallaResultado();
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !R || !T) return;
    var s = app.querySelector('[data-siguiente]');
    var a = document.activeElement;
    if (s && !s.hidden && a && a.tagName !== 'BUTTON' && a.tagName !== 'A' && a.tagName !== 'INPUT') { e.preventDefault(); avanzar(); }
  });

  function nivelMedidor(pct) {
    if (pct >= 80) return { clase: 'verde', texto: '¡Muy bien! Ya puedes seguir.' };
    if (pct >= 60) return { clase: 'ambar', texto: 'Vas bien, pero todavía necesitas reforzar algunas cosas.' };
    return { clase: 'rojo', texto: 'Todavía no. Repasa las unidades marcadas antes de seguir.' };
  }


  function limpiarTxtErr(s, max) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return max && t.length > max ? t.slice(0, Math.max(1, max - 1)) + '…' : t;
  }
  function formatearErrores(lista, prefijo) {
    try {
      var MAX = 10000;
      var pre = prefijo ? limpiarTxtErr(prefijo) : '';
      var arr = Array.isArray(lista) ? lista.filter(Boolean) : [];
      function obj(it, lim) {
        return {
          n: typeof it.n === 'number' ? it.n : (+it.n || 0),
          pregunta: limpiarTxtErr(it.pregunta, lim[0]) || '(sin enunciado)',
          respuesta: limpiarTxtErr(it.respuesta, lim[1]) || '(sin respuesta)',
          correcta: limpiarTxtErr(it.correcta, lim[2]) || '(sin dato)'
        };
      }
      if (!arr.length) {
        var sin = pre ? (pre + ' | sin errores') : 'sin errores';
        return sin.length <= MAX ? sin : limpiarTxtErr(pre, MAX - 14) + ' | sin errores';
      }
      var sep = pre ? ' | errores: ' : 'errores: ';
      var reserva = 150;
      if (pre && pre.length + sep.length + reserva > MAX) pre = limpiarTxtErr(pre, Math.max(24, MAX - sep.length - reserva));
      var base = pre + sep;
      var niveles = [[200, 120, 120], [120, 80, 80]];
      for (var k = 0; k < niveles.length; k++) {
        var todo = arr.map(function (it) { return obj(it, niveles[k]); });
        var cand = base + JSON.stringify(todo);
        if (cand.length <= MAX) return cand;
      }
      var packed = [];
      for (var i = 0; i < arr.length; i++) {
        var next = packed.concat([obj(arr[i], niveles[1])]);
        if ((base + JSON.stringify(next)).length <= MAX) packed = next;
        else break;
      }
      if (!packed.length) {
        var uno = [obj(arr[0], [48, 28, 28])];
        if ((base + JSON.stringify(uno)).length <= MAX) packed = uno;
        else packed = [obj(arr[0], [28, 18, 18])];
      }
      return base + JSON.stringify(packed);
    } catch (e) { return null; }
  }
  function enviarResultadoTematico(prim, n) {
    var serie = SERIES[m[1]];
    if (!serie || !serie.enviar || !T || R.enviado) return;
    R.enviado = true;
    var errs = [];
    T.items.forEach(function (it, i) {
      var st = R.items[i];
      if (!st || st.primero) return;
      var correcta = it.respuesta || it.correcta || '';
      errs.push({
        n: it.numero || (i + 1),
        pregunta: it.enunciado || it.instruccion || '',
        respuesta: st.primerFallo != null && st.primerFallo !== '' ? st.primerFallo : '(sin respuesta)',
        correcta: correcta
      });
    });
    var prefijo = (serie.nombreEn || serie.nombre) + ' · Test ' + m[2] + (T.nivel ? ' · Nivel ' + T.nivel : '');
    var detalles = formatearErrores(errs, prefijo);
    try {
      document.dispatchEvent(new CustomEvent('ejercicio:terminado', {
        detail: {
          tema: m[1] + '-test-' + m[2],
          tema_titulo: T.titulo || serie.nombre,
          ejercicio: tid,
          titulo: T.titulo_en || T.titulo || tid,
          numero: Number(m[2]) || 0,
          aciertos: prim,
          total: n,
          detalles: detalles == null ? prefijo : detalles
        }
      }));
    } catch (e) {}
  }

  function pantallaResultado() {
    var n = T.items.length, prim = 0, seg = 0, pistas = 0, fallados = 0;
    var ya = [], aun = [], yaV = {}, aunV = {};
    T.items.forEach(function (it, i) {
      var st = R.items[i];
      if (st.primero) prim++;
      if (st.segundo) seg++;
      if (!st.primero && !st.segundo) fallados++;
      pistas += st.pistas;
      var clave = it.puede_decir + '|' + it.unidad;
      if (st.primero) { if (!yaV[clave]) { yaV[clave] = 1; ya.push(it); } }
      else { if (!aunV[clave]) { aunV[clave] = 1; aun.push(it); } }
    });
    ya = ya.filter(function (it) { return !aunV[it.puede_decir + '|' + it.unidad]; });
    var pct = prim / n * 100, pctR = Math.round(pct * 10) / 10;
    var med = nivelMedidor(pct);
    guardarHecho(tid, pct, prim, n);
    enviarResultadoTematico(prim, n);

    function enlaceUnidad(it) {
      if (!it.unidad_url || it.unidad == null) return null;
      if (!unidadPublicada(m[1], it.unidad)) return null;
      return h('a', { href: it.unidad_url, target: '_blank', rel: 'noopener', class: 'tematico-unidad', 'data-unidad-url': it.unidad_url }, ['Repasar Unidad ' + it.unidad + (it.unidad_titulo ? ' · ' + it.unidad_titulo : '') + ' ↗']);
    }
    function lista(items, campo, vacio) {
      if (!items.length) return h('p', { class: 'privacidad', lang: 'es', text: vacio });
      return h('ul', { class: 'tematico-check' }, items.map(function (it) {
        return h('li', {}, [h('span', { class: 'tematico-check-txt', lang: 'es', text: it[campo] || it.puede_decir }), enlaceUnidad(it)]);
      }));
    }
    var pctTxt = pctR.toLocaleString('es') + ' %';
    var medidor = h('div', { class: 'tematico-medidor med-' + med.clase, 'data-medidor': med.clase, 'data-pct': String(pctR) }, [
      h('div', { class: 'tematico-medidor-cab' }, [h('strong', { text: 'Medidor de avance' }), h('span', { class: 'tematico-medidor-pct', text: prim + '/' + n + ' · ' + pctTxt })]),
      h('div', { class: 'tematico-medidor-barra', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)) }, [
        h('div', { class: 'tematico-medidor-valor', style: 'width:' + pct + '%' }),
        h('span', { class: 'tematico-marca', style: 'left:60%' }), h('span', { class: 'tematico-marca', style: 'left:80%' })
      ]),
      h('div', { class: 'tematico-medidor-escala', 'aria-hidden': 'true' }, [h('span', { text: '0 %' }), h('span', { class: 'm60', text: '60 %' }), h('span', { class: 'm80', text: '80 %' }), h('span', { text: '100 %' })]),
      h('p', { class: 'tematico-medidor-msg', lang: 'es', 'data-medidor-msg': '', text: med.texto })
    ]);
    mostrar([
      h('h1', { class: 'tematico-titulo', lang: 'es', text: 'Resultado · ' + T.titulo }),
      h('div', { class: 'caja tematico-resultado', 'data-resultado': tid }, [
        h('p', { class: 'resultado-nivel', 'data-nota': '', text: prim + ' / ' + n }),
        h('p', { class: 'privacidad', lang: 'es', text: 'Nota oficial: aciertos al primer intento.' }),
        h('ul', { class: 'tematico-desglose', lang: 'es' }, [
          h('li', { 'data-primer': String(prim) }, ['Aciertos al primer intento: ', h('strong', { text: String(prim) })]),
          h('li', { 'data-segundo': String(seg) }, ['Aciertos en el segundo intento: ', h('strong', { text: String(seg) })]),
          h('li', { 'data-fallados': String(fallados) }, ['Sin acertar: ', h('strong', { text: String(fallados) })]),
          h('li', { 'data-pistas': String(pistas) }, ['Pistas usadas: ', h('strong', { text: String(pistas) })])
        ]),
        medidor
      ]),
      h('div', { class: 'caja tematico-checklist', 'data-checklist': '' }, [
        h('h2', { lang: 'es', text: '✅ Lo que ya puedes decir' }),
        lista(ya, 'puede_decir', 'Todavía no hay nada en esta lista. ¡Sigue practicando!'),
        h('h2', { lang: 'es', text: '📌 Lo que todavía no puedes decir' }),
        lista(aun, 'pendiente_decir', '¡Nada pendiente! Puedes decir todo lo de este test.')
      ]),
      h('div', { class: 'acciones' }, [
        h('button', { class: 'btn', type: 'button', 'data-repetir': '', onclick: function () { empezar(); } }, ['Repetir este test']),
        volver()
      ])
    ]);
  }

  /* ---------- arranque: solo con sesión de alumno y con «test» en Sitios (igual que index) ---------- */
  var accesoDecidido = false;
  function comprobarAcceso() {
    if (accesoDecidido || !alumnoActual() || !(window.EdisonAcceso && EdisonAcceso.sitiosListos)) return;
    EdisonAcceso.sitiosListos().then(function (l) {
      if (accesoDecidido) return;
      accesoDecidido = true;
      if (l && l.indexOf('test') >= 0) { empezar(); return; }
      document.documentElement.classList.add('test-sin-sitio');
    });
  }
  document.addEventListener('acceso:entrada', comprobarAcceso);
  if (window.EdisonAcceso && EdisonAcceso.listo && EdisonAcceso.listo.then) EdisonAcceso.listo.then(comprobarAcceso);
  comprobarAcceso();

  window.__tematicos = { norm: norm, esEscritaCorrecta: esEscritaCorrecta, nivelMedidor: nivelMedidor };
})();

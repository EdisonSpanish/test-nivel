/* Edison Spanish · Level test A1–B2 (test.edisonspanish.com) */
(function () {
  'use strict';
  var NIVELES = ['A1', 'A2', 'B1', 'B2'];
  var UMBRAL = 11;            // ≥ 70 % de 15
  var MAX_REPRO = 2;          // cada audio, máximo 2 veces
  var CONTACTO = 'https://www.edisonspanish.com/#section-5b0a4ba521825';
  // Envío de resultados a Edison: pestaña «Test de nivel» de «Resultados Juegos» (Apps Script, rama tipo "test_nivel").
  // Dejar vacío hasta que ese Apps Script esté actualizado (Nueva versión): si no, el envío caería en «Hoja 1».
  var URL_RESULTADOS = 'https://script.google.com/macros/s/AKfycbxV0t3pXqkob4MUsPStdGxk-cEL9WFroHF6TOJ1hpmfFaYVNc7qfhQNLfhvRoxUGBVJ/exec';
  var CLAVE = 'test-nivel:ultimo';
  var HABILIDADES = [['gramatica', 'Grammar'], ['vocabulario', 'Vocabulary'], ['lectura', 'Reading'], ['escucha', 'Listening'], ['escritura', 'Writing']];
  var EXPLICA = {
    'A1 en curso': "You're just starting. With a solid base, you'll move forward quickly.",
    'A1': 'You understand and use very basic phrases about yourself, your home and your day.',
    'A2': 'You communicate in everyday situations and talk about things in the past.',
    'B1': 'You can manage in most situations and talk about experiences and plans.',
    'B2 o superior': 'You understand complex texts and express yourself fluently; now is the time to work on nuances.'
  };

  var app = document.getElementById('app');
  var banco = null, estimulos = {};
  var S = null; // estado del intento

  /* ---------- utilidades ---------- */
  function h(tag, attrs, hijos) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function mostrar(nodos) {
    app.innerHTML = '';
    nodos.forEach(function (n) { app.appendChild(n); });
    window.scrollTo(0, 0);
  }
  function mezclar(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function normalizar(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  /* Misma lógica que evaluarTexto de los tests de repaso: forma aceptada como palabra(s) entera(s),
     salvo que también aparezca una forma de «incorrectas»; las palabras que ya están en el enunciado no cuentan. */
  function evaluarTexto(item, r) {
    var n = normalizar(r);
    if (!n) return false;
    if (Array.isArray(item.aceptadas) && item.aceptadas.length) {
      if (item.aceptadas.some(function (a) { return normalizar(a) === n; })) return true;
      var toks = function (s) { var t = normalizar(s); return t ? t.split(' ') : []; };
      var resp = toks(r);
      var cuenta = function (arr, w) { return arr.reduce(function (c, x) { return c + (x === w ? 1 : 0); }, 0); };
      var enun = toks(String(item.enunciado || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' '));
      var contiene = function (f) {
        var ft = toks(f);
        if (!ft.length) return false;
        var hay = false;
        for (var i = 0; i + ft.length <= resp.length && !hay; i++) hay = ft.every(function (w, j) { return resp[i + j] === w; });
        return hay && ft.some(function (w) { return cuenta(resp, w) > cuenta(enun, w); });
      };
      if (Array.isArray(item.incorrectas) && item.incorrectas.some(contiene)) return false;
      return item.aceptadas.some(contiene);
    }
    return false;
  }
  function esCorrecta(item, r) {
    if (r == null || r === '') return false;
    if (item.tipo === 'completar') return evaluarTexto(item, r);
    return normalizar(r) === normalizar(item.correcta);
  }
  function fmtDur(ms) {
    var s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m + ' min ' + (s % 60) + ' s';
  }

  function alumnoActual() {
    try { var a = window.EdisonAcceso && EdisonAcceso.alumno && EdisonAcceso.alumno(); return a && a.correo ? a : null; } catch (e) { return null; }
  }

  /* ---------- pantallas ---------- */
  function pantallaInicio() {
    S = null;
    var al = alumnoActual();
    var form = h('div', { class: 'acciones' }, [
      h('button', { class: 'btn', type: 'button', onclick: function () {
        var a = alumnoActual();
        if (!a) { location.reload(); return; }
        empezar(a.nombre || a.correo, a.correo);
      } }, ['Start the test'])
    ]);
    mostrar([
      h('h1', { text: 'Spanish Level Test (A1–B2)' }),
      h('div', { class: 'caja' }, [
        h('p', { text: 'This test helps you find your Spanish level, from A1 to B2. It starts easy and goes up step by step: you move to the next level only if you pass the current one.' }),
        h('p', { text: "Don't use a translator or any help. If you don't know an answer, choose the one you think is best. You can listen to each audio twice." }),
        h('p', { text: 'It takes between 10 and 30 minutes. There is one question per screen, and you won\'t see if an answer is right or wrong until the end.' }),
        h('p', { class: 'instruccion', lang: 'es', text: 'Este test te ayuda a conocer tu nivel de español (A1–B2). Empieza fácil y sube poco a poco. No uses traductor ni ayuda: si no sabes una respuesta, elige la que creas mejor. Puedes escuchar cada audio dos veces.' })
      ]),
      h('div', { class: 'caja' }, [
        h('p', { class: 'alumno-sesion' }, ['Logged in as ', h('strong', { text: al ? (al.nombre || al.correo) : '' }), al && al.nombre ? ' (' + al.correo + ')' : '']),
        form
      ])
    ]);
  }

  function empezar(nombre, email) {
    S = {
      nombre: nombre, email: email, inicio: Date.now(), inicioBloque: Date.now(),
      nivelIdx: 0, pos: 0, respuestas: {}, orden: {}, bloques: [], reproducciones: {}, audios: {}
    };
    pantallaPregunta();
  }

  function itemsNivel(nv) { return banco.niveles[nv].items; }

  function barraProgreso(nv, pos, total) {
    return h('div', { class: 'progreso' }, [
      h('div', { class: 'progreso-txt' }, [
        h('span', {}, ['Level ', h('span', { class: 'nivel-chip', text: nv })]),
        h('span', { text: 'Question ' + (pos + 1) + ' of ' + total })
      ]),
      h('div', { class: 'barra-prog', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(pos + 1) }, [
        h('div', { style: 'width:' + ((pos + 1) / total * 100) + '%' })
      ])
    ]);
  }

  function reproductor(est) {
    var audio = S.audios[est.id];
    if (!audio) { audio = new Audio(est.audio); audio.preload = 'auto'; S.audios[est.id] = audio; S.reproducciones[est.id] = 0; }
    var estado = h('span', { class: 'audio-estado' });
    var btn = h('button', { class: 'btn btn-sec', type: 'button' });
    function refrescar() {
      var n = S.reproducciones[est.id];
      if (!audio.paused) { btn.textContent = '❚❚ Pause'; btn.disabled = false; }
      else { btn.textContent = '▶ Listen'; btn.disabled = n >= MAX_REPRO && (audio.ended || audio.currentTime === 0); }
      estado.textContent = 'Plays used: ' + n + ' of ' + MAX_REPRO;
    }
    btn.addEventListener('click', function () {
      if (!audio.paused) { audio.pause(); refrescar(); return; }
      if (audio.ended || audio.currentTime === 0) {
        if (S.reproducciones[est.id] >= MAX_REPRO) return;
        S.reproducciones[est.id]++;
        if (audio.ended) audio.currentTime = 0;
      }
      audio.play().catch(function () { estado.textContent = 'The audio could not be played.'; });
      refrescar();
    });
    audio.onplay = refrescar; audio.onpause = refrescar; audio.onended = refrescar;
    refrescar();
    return h('div', { class: 'audio' }, [audio, btn, estado]);
  }

  function pantallaPregunta() {
    var nv = NIVELES[S.nivelIdx], items = itemsNivel(nv), item = items[S.pos];
    var caja = h('div', { class: 'caja' });
    var hijos = [barraProgreso(nv, S.pos, items.length)];
    var est = item.estimulo ? estimulos[item.estimulo] : null;
    if (est) {
      var ec = h('div', { class: 'estimulo' });
      if (est.titulo) ec.appendChild(h('h2', { lang: 'es', text: est.titulo }));
      if (est.tipo === 'audio') {
        ec.appendChild(h('p', { class: 'instruccion', text: 'Listen to the audio (you can listen twice).' }));
        ec.appendChild(reproductor(est));
      } else if (est.texto) {
        ec.appendChild(h('p', { lang: 'es', text: est.texto }));
      }
      hijos.push(ec);
    }
    var instr = item.instruccion_en || (item.tipo === 'completar' ? 'Write the missing word.' : 'Choose the correct answer.');
    hijos.push(h('p', { class: 'instruccion', text: instr }));

    var puedeSeguir = false;
    var btnSig = h('button', { class: 'btn', type: 'button', disabled: true }, [S.pos + 1 < items.length ? 'Next' : 'Finish this level']);
    function habilitar(v) { puedeSeguir = v; btnSig.disabled = !v; }

    if (item.tipo === 'completar') {
      var partes = String(item.enunciado).split(/\s*___\s*/);
      var inp = h('input', { class: 'hueco', type: 'text', lang: 'es', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer', value: S.respuestas[item.id] || '' });
      var pista = String(item.enunciado).match(/\(([^)]*)\)\s*$/);
      var p = h('p', { class: 'enunciado', lang: 'es' });
      p.appendChild(document.createTextNode(partes[0] + ' '));
      p.appendChild(inp);
      if (partes.length > 1) p.appendChild(document.createTextNode(' ' + partes.slice(1).join(' ___ ')));
      hijos.push(p);
      inp.addEventListener('input', function () { S.respuestas[item.id] = inp.value; habilitar(inp.value.trim() !== ''); });
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && puedeSeguir) { ev.preventDefault(); siguiente(); } });
      habilitar(inp.value.trim() !== '');
      setTimeout(function () { inp.focus(); }, 0);
    } else {
      hijos.push(h('p', { class: 'enunciado', lang: 'es', id: 'enun', text: item.enunciado }));
      if (!S.orden[item.id]) S.orden[item.id] = banco.mezclar_opciones === false ? item.opciones.slice() : mezclar(item.opciones);
      var grupo = h('div', { class: 'opciones', role: 'radiogroup', 'aria-labelledby': 'enun' });
      S.orden[item.id].forEach(function (op, i) {
        var sel = S.respuestas[item.id] === op;
        var b = h('button', { class: 'opcion', type: 'button', role: 'radio', 'aria-checked': sel ? 'true' : 'false', 'data-op': op }, [
          h('span', { class: 'letra', 'aria-hidden': 'true', text: 'ABCD'[i] }), h('span', { lang: 'es', text: op })
        ]);
        b.addEventListener('click', function () {
          S.respuestas[item.id] = op;
          Array.prototype.forEach.call(grupo.children, function (c) { c.setAttribute('aria-checked', c === b ? 'true' : 'false'); });
          habilitar(true);
        });
        grupo.appendChild(b);
      });
      habilitar(S.respuestas[item.id] != null);
      hijos.push(grupo);
    }
    btnSig.addEventListener('click', function () { if (puedeSeguir) siguiente(); });
    var acciones = h('div', { class: 'acciones' });
    if (S.pos > 0 || S.nivelIdx > 0) acciones.appendChild(h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
            pararAudios();
            if (S.pos > 0) S.pos--;
            else { S.bloques.pop(); S.nivelIdx--; S.pos = itemsNivel(NIVELES[S.nivelIdx]).length - 1; }
            pantallaPregunta();
          } }, ['Back']));
    acciones.appendChild(btnSig);
    hijos.push(acciones);
    caja.appendChild(h('div', {}, hijos));
    mostrar([caja]);
  }

  function pararAudios() { Object.keys(S.audios).forEach(function (k) { try { S.audios[k].pause(); } catch (e) {} }); }

  function siguiente() {
    pararAudios();
    var nv = NIVELES[S.nivelIdx], items = itemsNivel(nv);
    if (S.pos + 1 < items.length) { S.pos++; pantallaPregunta(); return; }
    finBloque();
  }

  function puntajeBloque(nv) {
    var hab = {}, total = 0;
    HABILIDADES.forEach(function (x) { hab[x[0]] = { ok: 0, n: 0 }; });
    itemsNivel(nv).forEach(function (it) {
      var ok = esCorrecta(it, S.respuestas[it.id]);
      if (ok) total++;
      var hb = hab[it.habilidad] || (hab[it.habilidad] = { ok: 0, n: 0 });
      hb.n++; if (ok) hb.ok++;
    });
    return { nivel: nv, puntos: total, de: itemsNivel(nv).length, habilidades: hab };
  }

  function finBloque() {
    var nv = NIVELES[S.nivelIdx];
    var b = puntajeBloque(nv);
    b.duracion_ms = Date.now() - S.inicioBloque;
    b.aprobado = b.puntos >= UMBRAL;
    S.bloques.push(b);
    if (b.aprobado && S.nivelIdx + 1 < NIVELES.length) {
      var sig = NIVELES[S.nivelIdx + 1];
      mostrar([h('div', { class: 'caja' }, [
        h('h1', { text: 'Well done! You passed ' + nv + '.' }),
        h('p', { text: 'Next up: ' + sig + '. The questions get a little harder.' }),
        h('div', { class: 'acciones' }, [h('button', { class: 'btn', type: 'button', onclick: function () {
          S.nivelIdx++; S.pos = 0; S.inicioBloque = Date.now(); pantallaPregunta();
        } }, ['Continue to ' + sig]), h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
          S.bloques.pop(); S.pos = itemsNivel(nv).length - 1; pantallaPregunta();
        } }, ['Back'])])
      ])]);
      return;
    }
    resultado();
  }

  function nivelFinal() {
    var aprobados = S.bloques.filter(function (b) { return b.aprobado; }).map(function (b) { return b.nivel; });
    if (!aprobados.length) return 'A1 en curso';
    var alto = aprobados[aprobados.length - 1];
    return alto === 'B2' ? 'B2 o superior' : alto;
  }

  function datosResultado() {
    var respuestas = [];
    S.bloques.forEach(function (b) {
      itemsNivel(b.nivel).forEach(function (it) {
        var r = S.respuestas[it.id] || '';
        respuestas.push({ id: it.id, respuesta: r, correcta: esCorrecta(it, r) });
      });
    });
    return {
      tipo: 'test_nivel', version: banco.version || '1.0',
      nombre: S.nombre, email: S.email, fecha_hora: new Date().toISOString(),
      nivel_final: nivelFinal(),
      bloques: S.bloques.map(function (b) { return { nivel: b.nivel, puntos: b.puntos, de: b.de, aprobado: b.aprobado, habilidades: b.habilidades, duracion_s: Math.round(b.duracion_ms / 1000) }; }),
      respuestas: respuestas,
      tiempo_total_s: Math.round((Date.now() - S.inicio) / 1000)
    };
  }

  function tablaHabilidades(b) {
    var filas = HABILIDADES.filter(function (x) { return b.habilidades[x[0]] && b.habilidades[x[0]].n; }).map(function (x) {
      var v = b.habilidades[x[0]], pct = Math.round(v.ok / v.n * 100);
      return h('tr', {}, [h('td', { text: x[1] }), h('td', { class: 'num' }, [v.ok + '/' + v.n, h('span', { class: 'mini', 'aria-hidden': 'true' }, [h('span', { style: 'width:' + pct + '%' })])])]);
    });
    return h('table', {}, [h('thead', {}, [h('tr', {}, [h('th', { text: b.nivel + ' · ' + b.puntos + '/' + b.de }), h('th', { class: 'num', text: 'Score' })])]), h('tbody', {}, filas)]);
  }

  function revision() {
    var d = h('details', { class: 'revision' }, [h('summary', { text: 'Review my answers (optional)' })]);
    S.bloques.forEach(function (b) {
      d.appendChild(h('h3', { text: 'Level ' + b.nivel }));
      itemsNivel(b.nivel).forEach(function (it, i) {
        var r = S.respuestas[it.id] || '', ok = esCorrecta(it, r);
        var correcta = it.tipo === 'completar' ? it.aceptadas[0] : it.correcta;
        d.appendChild(h('div', { class: 'rev-item' }, [
          h('p', { lang: 'es' }, [h('strong', { text: (i + 1) + '. ' + it.enunciado })]),
          h('p', {}, ['Your answer: ', h('span', { class: ok ? 'ok' : 'mal', lang: 'es', text: r || '—' }), ok ? ' ✓' : ' ✗']),
          ok ? null : h('p', { lang: 'es' }, ['Correct answer: ', h('strong', { text: correcta })]),
          it.explicacion ? h('p', { class: 'rev-expl', lang: 'es', text: it.explicacion }) : null
        ]));
      });
    });
    return d;
  }

  function resultado() {
    var datos = datosResultado();
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {}
    var nf = datos.nivel_final;
    var envio = h('p', { class: 'privacidad', role: 'status' });
    if (URL_RESULTADOS) {
      fetch(URL_RESULTADOS, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(datos), keepalive: true })
        .then(function () { envio.textContent = 'Your result was sent to Edison.'; })
        .catch(function () { envio.textContent = 'Your result could not be sent automatically. You can download it below.'; });
    }
    var descargar = h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
      var blob = new Blob([JSON.stringify(datos, null, 1)], { type: 'application/json' });
      var a = h('a', { href: URL.createObjectURL(blob), download: 'resultado-test-nivel.json' });
      document.body.appendChild(a); a.click(); a.remove();
    } }, ['Download my result']);
    mostrar([
      h('div', { class: 'caja' }, [
        h('p', { text: 'Thanks, ' + S.nombre + '! Your result:' }),
        h('h1', { class: 'resultado-nivel', text: 'Your level: ' + nf }),
        h('p', { text: EXPLICA[nf] || '' }),
        h('p', {}, S.bloques.map(function (b) { return h('span', { style: 'margin-right:1rem' }, [b.nivel + ': ', h('strong', { text: b.puntos + '/' + b.de })]); })),
        h('p', { class: 'privacidad', text: 'Total time: ' + fmtDur(Date.now() - S.inicio) })
      ]),
      h('div', { class: 'caja' }, [h('h2', { text: 'Score by skill' })].concat(S.bloques.map(tablaHabilidades))),
      h('div', { class: 'caja' }, [
        h('h2', { text: 'Want to confirm your level?' }),
        h('p', { text: 'Book a trial class with Edison. He will review your result and help you plan your next steps.' }),
        h('div', { class: 'acciones' }, [h('a', { class: 'btn', href: CONTACTO, target: '_blank', rel: 'noopener' }, ['Book a trial class'])]),
        h('p', { class: 'privacidad', text: 'This is a guide; in the trial class we confirm your level.' }),
        envio,
        h('div', { class: 'acciones' }, [descargar, h('button', { class: 'btn btn-sec', type: 'button', onclick: pantallaInicio }, ['Take the test again'])]),
        revision()
      ])
    ]);
  }

  /* ---------- arranque: solo con sesión de alumno (mismo acceso que medical/lecturas) ---------- */
  function cargarBanco() {
    if (banco) return;
    fetch('banco-publico.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (b) {
      banco = b;
      NIVELES.forEach(function (nv) { (b.niveles[nv].estimulos || []).forEach(function (e) { estimulos[e.id] = e; }); });
      pantallaInicio();
    }).catch(function () {
      mostrar([h('p', { class: 'error', text: 'The test could not be loaded. Please reload the page.' })]);
    });
  }
  // Acceso por alumno: solo si Edison escribió «test» en la columna Sitios de «Alumnos web».
  // Si no se puede saber la lista (sin red o Apps Script sin la lista), no se abre.
  var SITIO = 'test', accesoDecidido = false;
  function comprobarAcceso() {
    if (accesoDecidido || !alumnoActual() || !(window.EdisonAcceso && EdisonAcceso.sitiosListos)) return;
    EdisonAcceso.sitiosListos().then(function (l) {
      if (accesoDecidido) return;
      accesoDecidido = true;
      if (l && l.indexOf(SITIO) >= 0) { cargarBanco(); return; }
      document.documentElement.classList.add('test-sin-sitio');
    });
  }
  document.addEventListener('acceso:entrada', comprobarAcceso);
  if (window.EdisonAcceso && EdisonAcceso.listo && EdisonAcceso.listo.then) EdisonAcceso.listo.then(comprobarAcceso);
  comprobarAcceso();

  window.__testNivel = { evaluarTexto: evaluarTexto }; // para pruebas
})();

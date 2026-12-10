/* Edison Spanish · Level test A1–B2 (test.edisonspanish.com) */
(function () {
  'use strict';
  var NIVELES = ['A1', 'A2', 'B1', 'B2'];
  var PORC_PASAR = 0.7;       // ≥ 70 % de los puntos del bloque (si el banco trae umbral, se usa ese)
  var NUM_TESTS = 5;          // Test 1 … Test 5 (bancos banco-publico-N.json)
  /* Test general: ítems por nivel. null = los mismos que tiene un banco normal en ese nivel (ahora 35), con la misma mezcla
     por habilidad (20 gramática, 8 vocabulario, 3 lectura, 2 escucha, 2 completar). Para otra cantidad (p. ej. si Edison pide 29),
     poner aquí un número: la mezcla se escala en proporción y el umbral pasa a ser ceil(70 % × total). */
  var GENERAL_ITEMS_POR_NIVEL = null;
  var GUARDA_ANTI_TOQUE = 450; // ms tras mostrar cada pantalla en que se ignoran toques (evita toques dobles / «clic fantasma» en móvil)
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
  var banco = null, bancoN = 0, estimulos = {};
  var S = null; // estado del intento
  var tAhora = 0; // momento en que se mostró la última pantalla
  var pantallaConEnter = null, enterSiguiente = null; // pantalla en la que Enter equivale a «Next» (pregunta o paso entre niveles)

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
    pantallaConEnter = null; enterSiguiente = null;
    app.innerHTML = '';
    nodos.forEach(function (n) { app.appendChild(n); });
    tAhora = Date.now();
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

  function enGuarda() { return Date.now() - tAhora < GUARDA_ANTI_TOQUE; }
  function umbralDe(nv) {
    var n = banco.niveles[nv], u = n.umbral && Number(n.umbral.puntos_para_pasar);
    return u > 0 ? u : Math.ceil(PORC_PASAR * n.items.length);
  }
  // Tests ya terminados por este alumno en este navegador (solo para mostrar «Done»)
  function hechos(correo) {
    try { return JSON.parse(localStorage.getItem('test-nivel:hechos:' + String(correo || '').toLowerCase()) || '{}'); } catch (e) { return {}; }
  }
  function marcarHecho(correo, n, nivel) {
    try { var o = hechos(correo); o[n] = nivel; localStorage.setItem('test-nivel:hechos:' + String(correo || '').toLowerCase(), JSON.stringify(o)); } catch (e) {}
  }

  function alumnoActual() {
    try { var a = window.EdisonAcceso && EdisonAcceso.alumno && EdisonAcceso.alumno(); return a && a.correo ? a : null; } catch (e) { return null; }
  }

  /* ---------- pantallas ---------- */
  function pantallaInicio() {
    S = null;
    var al = alumnoActual();
    var hecho = al ? hechos(al.correo) : {};
    var cargando = false;
    var tarjetas = [];
    for (var n = 1; n <= NUM_TESTS; n++) (function (n) {
      var nivelHecho = hecho[n];
      var btn = h('button', { class: 'btn', type: 'button', 'data-test': String(n), onclick: function () {
        if (cargando) return;
        var a = alumnoActual();
        if (!a) { location.reload(); return; }
        cargando = true;
        cargarBanco(n).then(function () { empezar(a.nombre || a.correo, a.correo); }).catch(function () {
          cargando = false;
          mostrar([h('p', { class: 'error', text: 'The test could not be loaded. Please reload the page.' })]);
        });
      } }, [nivelHecho ? 'Take Test ' + n + ' again' : 'Start Test ' + n]);
      tarjetas.push(h('li', { class: 'test-tarjeta' + (nivelHecho ? ' hecho' : '') }, [
        h('div', {}, [
          h('strong', { text: 'Test ' + n }),
          nivelHecho ? h('span', { class: 'test-hecho', text: ' ✓ Done · ' + nivelHecho }) : null
        ]),
        btn
      ]));
    })(n);
    mostrar([
      h('h1', { text: 'Spanish Level Test (A1–B2)' }),
      h('div', { class: 'caja' }, [
        h('p', { text: 'This test helps you find your Spanish level, from A1 to B2. It starts easy and goes up step by step: you move to the next level only if you pass the current one.' }),
        h('p', { text: "Don't use a translator or any help. If you don't know an answer, choose the one you think is best. You can listen to each audio twice." }),
        h('p', { text: 'It takes between 15 and 70 minutes, depending on how far you go. There is one question per screen, and you won\'t see if an answer is right or wrong until the end.' }),
        h('p', { class: 'instruccion', lang: 'es', text: 'Este test te ayuda a conocer tu nivel de español (A1–B2). Empieza fácil y sube poco a poco. No uses traductor ni ayuda: si no sabes una respuesta, elige la que creas mejor. Puedes escuchar cada audio dos veces.' })
      ]),
      h('div', { class: 'caja' }, [
        h('p', { class: 'alumno-sesion' }, ['Logged in as ', h('strong', { text: al ? (al.nombre || al.correo) : '' }), al && al.nombre ? ' (' + al.correo + ')' : '']),
        h('h2', { text: 'Choose a test' }),
        h('p', { class: 'privacidad', text: 'The five tests have different questions and follow the same steps. Take the one Edison asks you to take.' }),
        h('ul', { class: 'test-lista', 'data-seccion': 'tests' }, tarjetas)
      ]),
      h('div', { class: 'caja test-general', 'data-slot': 'test-general' }, [
        h('h2', { text: 'General test' }),
        h('p', { text: 'Same as the other tests (A1 to B2, one level after another), but each level takes ' + itemsPorNivelTexto() + ' questions at random from Tests 1 to 5. Every attempt is different.' }),
        h('ul', { class: 'test-lista' }, [
          h('li', { class: 'test-tarjeta' + (hecho.general ? ' hecho' : '') }, [
            h('div', {}, [h('strong', { text: 'General test' }), hecho.general ? h('span', { class: 'test-hecho', text: ' ✓ Done · ' + hecho.general }) : null]),
            h('button', { class: 'btn', type: 'button', 'data-test': 'general', onclick: function () {
              if (cargando) return;
              var a = alumnoActual();
              if (!a) { location.reload(); return; }
              cargando = true;
              cargarGeneral().then(function () { empezar(a.nombre || a.correo, a.correo); }).catch(function () {
                cargando = false;
                mostrar([h('p', { class: 'error', text: 'The test could not be loaded. Please reload the page.' })]);
              });
            } }, [hecho.general ? 'Take the general test again' : 'Start the general test'])
          ])
        ])
      ])
    ]);
  }

  function empezar(nombre, email) {
    S = {
      nombre: nombre, email: email, test: bancoN, inicio: Date.now(), inicioBloque: Date.now(),
      nivelIdx: 0, pos: 0, respuestas: {}, orden: {}, bloques: [], reproducciones: {}, audios: {}
    };
    pantallaPregunta();
  }

  function itemsNivel(nv) { return banco.niveles[nv].items; }

  function barraProgreso(nv, pos, total) {
    return h('div', { class: 'progreso' }, [
      h('div', { class: 'progreso-txt' }, [
        h('span', {}, [etiquetaTest() + ' · Level ', h('span', { class: 'nivel-chip', text: nv })]),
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
      habilitar(inp.value.trim() !== '');
      setTimeout(function () { inp.focus(); }, 0);
    } else {
      var pen = h('p', { class: 'enunciado', lang: 'es', id: 'enun' });
      if (item.icono) pen.appendChild(h('span', { class: 'icono-item', 'aria-hidden': 'true', text: item.icono + ' ' }));
      pen.appendChild(document.createTextNode(item.enunciado));
      hijos.push(pen);
      if (!S.orden[item.id]) S.orden[item.id] = banco.mezclar_opciones === false ? item.opciones.slice() : mezclar(item.opciones);
      var grupo = h('div', { class: 'opciones', role: 'radiogroup', 'aria-labelledby': 'enun' });
      S.orden[item.id].forEach(function (op, i) {
        var sel = S.respuestas[item.id] === op;
        var b = h('button', { class: 'opcion', type: 'button', role: 'radio', 'aria-checked': sel ? 'true' : 'false', 'data-op': op }, [
          h('span', { class: 'letra', 'aria-hidden': 'true', text: 'ABCD'[i] }), h('span', { lang: 'es', text: op })
        ]);
        b.addEventListener('click', function () {
          if (enGuarda()) return;
          S.respuestas[item.id] = op;
          Array.prototype.forEach.call(grupo.children, function (c) { c.setAttribute('aria-checked', c === b ? 'true' : 'false'); });
          habilitar(true);
        });
        grupo.appendChild(b);
      });
      habilitar(S.respuestas[item.id] != null);
      hijos.push(grupo);
    }
    btnSig.addEventListener('click', function () { if (puedeSeguir && !enGuarda()) siguiente(); });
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
    pantallaConEnter = 'pregunta'; enterSiguiente = function () { if (puedeSeguir && !enGuarda()) siguiente(); };
  }

  /* Enter en el teclado = botón «Next» / «Finish this level» (pedido de Edison, 09-12-2026).
     Un solo listener en document; solo actúa si la pantalla actual es una pregunta (o el paso «Continue to …» entre niveles).
     preventDefault evita que Enter active además el botón que tenga el foco (si no, avanzaría dos veces).
     Si el foco está en «Back» o en el botón de audio, Enter hace lo propio de ese botón. */
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || ev.repeat || ev.isComposing || !pantallaConEnter || !enterSiguiente) return;
    var t = ev.target;
    if (t && t.closest && (t.closest('.audio') || (t.closest('button') && t.closest('button').textContent.trim() === 'Back'))) return;
    if (pantallaConEnter === 'pregunta' && btnSigDeshabilitado()) return;
    ev.preventDefault();
    if (!enGuarda()) enterSiguiente();
  });
  function btnSigDeshabilitado() { var b = app.querySelector('.acciones .btn:not(.btn-sec)'); return !b || b.disabled; }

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
    b.umbral = umbralDe(nv);
    b.aprobado = b.puntos >= b.umbral;
    S.bloques.push(b);
    if (b.aprobado && S.nivelIdx + 1 < NIVELES.length) {
      var sig = NIVELES[S.nivelIdx + 1];
      mostrar([h('div', { class: 'caja' }, [
        h('h1', { text: 'Well done! You passed ' + nv + '.' }),
        h('p', { text: 'Next up: ' + sig + '. The questions get a little harder.' }),
        h('div', { class: 'acciones' }, [h('button', { class: 'btn', type: 'button', onclick: continuarNivel }, ['Continue to ' + sig]), h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
          S.bloques.pop(); S.pos = itemsNivel(nv).length - 1; pantallaPregunta();
        } }, ['Back'])])
      ])]);
      pantallaConEnter = 'nivel';
      enterSiguiente = function () { if (!enGuarda()) continuarNivel(); };
      return;
    }
    resultado();
  }
  function continuarNivel() {
    if (enGuarda()) return;
    S.nivelIdx++; S.pos = 0; S.inicioBloque = Date.now(); pantallaPregunta();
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
        respuestas.push({ id: it.id, respuesta: r, correcta: esCorrecta(it, r) }); // en el Test general, el id identifica el ítem sorteado (p. ej. b3-A1-05)
      });
    });
    return {
      tipo: 'test_nivel', version: S.test === 'general' ? 'test-general' : 'test-' + S.test, test: S.test, version_banco: banco.version || '',
      nombre: S.nombre, email: S.email, fecha_hora: new Date().toISOString(),
      nivel_final: nivelFinal(),
      bloques: S.bloques.map(function (b) { return { nivel: b.nivel, puntos: b.puntos, de: b.de, para_pasar: b.umbral, aprobado: b.aprobado, habilidades: b.habilidades, duracion_s: Math.round(b.duracion_ms / 1000) }; }),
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
    marcarHecho(S.email, S.test, datos.nivel_final);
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
        h('p', { class: 'privacidad', text: etiquetaTest() + ' · Total time: ' + fmtDur(Date.now() - S.inicio) })
      ]),
      h('div', { class: 'caja' }, [h('h2', { text: 'Score by skill' })].concat(S.bloques.map(tablaHabilidades))),
      h('div', { class: 'caja' }, [
        h('h2', { text: 'Want to confirm your level?' }),
        h('p', { text: 'Book a trial class with Edison. He will review your result and help you plan your next steps.' }),
        h('div', { class: 'acciones' }, [h('a', { class: 'btn', href: CONTACTO, target: '_blank', rel: 'noopener' }, ['Book a trial class'])]),
        h('p', { class: 'privacidad', text: 'This is a guide; in the trial class we confirm your level.' }),
        envio,
        h('div', { class: 'acciones' }, [descargar, h('button', { class: 'btn btn-sec', type: 'button', onclick: pantallaInicio }, ['Back to the tests'])]),
        revision()
      ])
    ]);
  }

  /* ---------- arranque: solo con sesión de alumno (mismo acceso que medical/lecturas) ---------- */
  var bancosCache = {};
  function cargarBanco(n) {
    var url = 'banco-publico-' + n + '.json';
    var p = bancosCache[n] || (bancosCache[n] = fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (x) { bancosCache[n].valor = x; return x; }, function (e) { delete bancosCache[n]; throw e; }));
    return p.then(function (b) {
      banco = b; bancoN = n; estimulos = {};
      NIVELES.forEach(function (nv) { (b.niveles[nv].estimulos || []).forEach(function (e) { estimulos[e.id] = e; }); });
    }, function (err) { delete bancosCache[n]; throw err; });
  }
  /* ---------- Test general: en cada nivel, ítems al azar de los 5 bancos (sorteo nuevo en cada intento) ----------
     Proporción como un banco normal: 20 gramática, 2 vocabulario, 3 lectura, 2 escucha, 2 escritura.
     Gramática: 1 ítem por tema (el tema está en item.tema), con el banco elegido al azar para cada tema.
     Lectura: se elige UN texto y se toman sus 3 preguntas. Escucha: se elige UN audio y se toman sus 2 preguntas.
     Vocabulario y escritura: al azar, evitando enunciados casi iguales (similitud de texto y misma respuesta esperada). */
  function etiquetaTest() { return S && S.test === 'general' ? 'General test' : 'Test ' + S.test; }
  function cargarBase(n) {
    return bancosCache[n] || (bancosCache[n] = fetch('banco-publico-' + n + '.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (b) { bancosCache[n].valor = b; return b; }, function (e) { delete bancosCache[n]; throw e; }));
  }
  function cargarGeneral() {
    var ps = [];
    for (var n = 1; n <= NUM_TESTS; n++) ps.push(cargarBase(n));
    return Promise.all(ps).then(function (bancos) {
      banco = sortearGeneral(bancos); bancoN = 'general'; estimulos = {};
      NIVELES.forEach(function (nv) { (banco.niveles[nv].estimulos || []).forEach(function (e) { estimulos[e.id] = e; }); });
    });
  }
  function itemsPorNivelTexto() {
    if (GENERAL_ITEMS_POR_NIVEL) return String(GENERAL_ITEMS_POR_NIVEL);
    var b1 = bancosCache[1] && bancosCache[1].valor;
    try { return String(b1.niveles.A1.items.length); } catch (e) { return 'the same number of'; }
  }
  function uno(a) { return a[Math.floor(Math.random() * a.length)]; }
  function normTxt(t) { return normalizar(String(t || '').replace(/\(.*?\)/g, ' ').replace(/_+/g, ' ')); }
  function parecido(a, b) {           // similitud 0..1 entre dos enunciados (por palabras comunes)
    var A = normTxt(a).split(' ').filter(Boolean), B = normTxt(b).split(' ').filter(Boolean), inter = 0;
    var bb = B.slice();
    A.forEach(function (w) { var i = bb.indexOf(w); if (i >= 0) { inter++; bb.splice(i, 1); } });
    return (A.length + B.length) ? 2 * inter / (A.length + B.length) : 0;
  }
  function respuestasDe(it) { return it.tipo === 'completar' ? (it.aceptadas || []) : [it.correcta]; }
  function casiIgual(a, b) {
    if (parecido(a.enunciado, b.enunciado) >= 0.6) return true;
    var ra = respuestasDe(a).map(normalizar), rb = respuestasDe(b).map(normalizar);
    return ra.some(function (x) { return x && rb.indexOf(x) >= 0; }) && parecido(a.enunciado, b.enunciado) >= 0.4;
  }
  // elige k ítems al azar evitando casi-duplicados (si no alcanza, relaja la condición)
  function elegirSueltos(cand, k, yaElegidos) {
    var pool = mezclar(cand), out = [], i;
    for (i = 0; i < pool.length && out.length < k; i++) {
      if (!yaElegidos.concat(out).some(function (o) { return o.id === pool[i].id || casiIgual(o, pool[i]); })) out.push(pool[i]);
    }
    for (i = 0; i < pool.length && out.length < k; i++) if (out.indexOf(pool[i]) < 0) out.push(pool[i]);
    return out;
  }
  /* Mezcla por habilidad del Test general para un nivel: misma proporción que el banco normal (escalada si GENERAL_ITEMS_POR_NIVEL es distinto) */
  function mezclaGeneral(itemsBanco) {
    var cuenta = {}, orden = ['gramatica', 'vocabulario', 'lectura', 'escucha', 'escritura'];
    itemsBanco.forEach(function (it) { cuenta[it.habilidad] = (cuenta[it.habilidad] || 0) + 1; });
    if (!GENERAL_ITEMS_POR_NIVEL || GENERAL_ITEMS_POR_NIVEL === itemsBanco.length) return cuenta;
    var total = itemsBanco.length, objetivo = GENERAL_ITEMS_POR_NIVEL, out = {}, suma = 0, resto = [];
    orden.forEach(function (hb) {
      var exacto = (cuenta[hb] || 0) * objetivo / total;
      out[hb] = Math.floor(exacto); suma += out[hb];
      resto.push({ hb: hb, r: exacto - out[hb] });
    });
    resto.sort(function (a, b) { return b.r - a.r; });
    for (var i = 0; suma < objetivo; i++, suma++) out[resto[i % resto.length].hb]++;
    return out;
  }
  // gramática: como máximo 1 ítem por tema; si hacen falta más que temas, se completa sin repetir ítems
  function elegirGramatica(gram, temas, k) {
    var out = mezclar(temas).slice(0, k).map(function (t) { return uno(gram[t]); });
    if (out.length < k) {
      var usados = {}; out.forEach(function (i) { usados[i.id] = 1; });
      var resto = []; temas.forEach(function (t) { gram[t].forEach(function (i) { if (!usados[i.id]) resto.push(i); }); });
      out = out.concat(mezclar(resto).slice(0, k - out.length));
    }
    return out;
  }
  // vocabulario: al azar, evitando (1) el mismo tema de vocabulario dos veces y (2) enunciados casi iguales; si no alcanza, se relaja
  function elegirVocabulario(cand, k, yaElegidos) {
    var pool = mezclar(cand), out = [];
    function choca(c, lista, tema) {
      return lista.some(function (o) { return o.id === c.id || casiIgual(o, c) || (tema && o.tema_vocab && o.tema_vocab === c.tema_vocab); });
    }
    for (var paso = 0; paso < 3 && out.length < k; paso++) {
      for (var i = 0; i < pool.length && out.length < k; i++) {
        var c = pool[i];
        if (out.indexOf(c) >= 0) continue;
        if (paso === 0 && choca(c, yaElegidos.concat(out), true)) continue;
        if (paso === 1 && choca(c, yaElegidos.concat(out), false)) continue;
        out.push(c);
      }
    }
    return out;
  }
  function sortearGeneral(bancos) {
    var niveles = {}, base = bancos[0];
    NIVELES.forEach(function (nv) {
      var gram = {}, temas = [], otros = { vocabulario: [], escritura: [] }, grupos = { lectura: {}, escucha: {} }, estIdx = {};
      bancos.forEach(function (b, bi) {
        var N = b.niveles[nv];
        (N.estimulos || []).forEach(function (e) { estIdx[e.id] = e; });
        N.items.forEach(function (it) {
          var c = {}; Object.keys(it).forEach(function (k) { c[k] = it[k]; }); c.banco = bi + 1;
          if (it.habilidad === 'gramatica') { var t = it.tema || it.id; if (!gram[t]) { gram[t] = []; temas.push(t); } gram[t].push(c); }
          else if (it.habilidad === 'lectura' || it.habilidad === 'escucha') { var g = grupos[it.habilidad]; var e = it.estimulo || it.id; (g[e] = g[e] || []).push(c); }
          else (otros[it.habilidad] = otros[it.habilidad] || []).push(c);
        });
      });
      var items = [];
      var mezcla = mezclaGeneral(base.niveles[nv].items);
      var gramSel = elegirGramatica(gram, temas, mezcla.gramatica || 0);
      var vocab = elegirVocabulario(otros.vocabulario || [], mezcla.vocabulario || 0, []);
      var escr = elegirSueltos(otros.escritura || [], mezcla.escritura || 0, vocab);
      var stim = [], leerG = Object.keys(grupos.lectura), escG = Object.keys(grupos.escucha);
      var eL = uno(leerG), eE = uno(escG);
      if (eL && mezcla.lectura) stim.push(estIdx[eL]); if (eE && mezcla.escucha) stim.push(estIdx[eE]);
      items = gramSel.concat(vocab, (eL && mezcla.lectura) ? grupos.lectura[eL].slice(0, mezcla.lectura) : [], (eE && mezcla.escucha) ? grupos.escucha[eE].slice(0, mezcla.escucha) : [], escr);
      var umbral = base.niveles[nv].umbral;
      if (items.length !== base.niveles[nv].items.length) {   // cantidad distinta a la del banco (constante GENERAL_ITEMS_POR_NIVEL)
        var pct = (umbral && umbral.porcentaje_para_pasar) || PORC_PASAR * 100;
        umbral = { total_puntos: items.length, porcentaje_para_pasar: pct, puntos_para_pasar: Math.ceil(pct / 100 * items.length) };
      }
      niveles[nv] = { estimulos: stim, items: items, umbral: umbral, mezcla: mezcla };
    });
    return { version: 'general', test: 'general', mezclar_opciones: base.mezclar_opciones !== false, niveles: niveles };
  }
  function abrirTest() { cargarBase(1).then(pantallaInicio, pantallaInicio); } // precarga el banco 1 para el texto «N questions» del Test general

  // Acceso por alumno: solo si Edison escribió «test» en la columna Sitios de «Alumnos web».
  // Si no se puede saber la lista (sin red o Apps Script sin la lista), no se abre.
  var SITIO = 'test', accesoDecidido = false;
  function comprobarAcceso() {
    if (accesoDecidido || !alumnoActual() || !(window.EdisonAcceso && EdisonAcceso.sitiosListos)) return;
    EdisonAcceso.sitiosListos().then(function (l) {
      if (accesoDecidido) return;
      accesoDecidido = true;
      if (l && l.indexOf(SITIO) >= 0) { abrirTest(); return; }
      document.documentElement.classList.add('test-sin-sitio');
    });
  }
  document.addEventListener('acceso:entrada', comprobarAcceso);
  if (window.EdisonAcceso && EdisonAcceso.listo && EdisonAcceso.listo.then) EdisonAcceso.listo.then(comprobarAcceso);
  comprobarAcceso();

  window.__testNivel = { evaluarTexto: evaluarTexto, sortearGeneral: sortearGeneral, casiIgual: casiIgual }; // para pruebas
})();

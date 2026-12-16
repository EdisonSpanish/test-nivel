/* Edison Spanish · Level test A1–B2 (test.edisonspanish.com) */
(function () {
  'use strict';
  var NIVELES = ['A1', 'A2', 'B1', 'B2'];
  var PORC_PASAR = 0.7;       // ≥ 70 % de los puntos del bloque (si el banco trae umbral, se usa ese)
  var NUM_TESTS = 5;          // Test 1 … Test 5 (bancos banco-publico-N.json)
  /* Test general: ítems por nivel. null = los mismos que tiene un banco normal en ese nivel (ahora 38), con la misma mezcla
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
    'A1': 'You can introduce yourself, ask simple questions and talk about your daily routine. Next step: describe your home, your city and what you did yesterday.',
    'A2': 'You can talk about your past, make plans and handle shops and restaurants. Next step: tell longer stories and give your opinion.',
    'B1': 'You can tell stories, give opinions and handle most travel situations. Next step: hypotheses, the subjunctive and more natural expressions.',
    'B2 o superior': 'You can discuss complex topics and argue your point of view. Next step: precision, idioms and fluency in professional settings.'
  };
  // Texto en inglés para mostrar el nivel (el valor interno «A1 en curso» / «B2 o superior» es el que se envía a la hoja; no se cambia)
  var NIVEL_TXT = { 'A1 en curso': 'A1 in progress', 'B2 o superior': 'B2 or higher' };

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
    nodos.forEach(function (n) { if (n) app.appendChild(n); });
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

  /* ---------- Progreso en curso (reanudar): localStorage['test-nivel:en-curso:<correo>'] ----------
     Se guarda al pasar cada nivel, tras cada pregunta y al salir de la página (pagehide / pestaña oculta).
     Guarda: test, bloques ya hechos, respuestas, orden de opciones y de preguntas (ids), reproducciones de audio y tiempo acumulado. */
  var EN_CURSO_MAX_MS = 14 * 24 * 3600 * 1000;   // pasadas 2 semanas, el progreso guardado se descarta
  function claveEnCurso(correo) { return 'test-nivel:en-curso:' + String(correo || '').toLowerCase(); }
  function leerEnCurso(correo) {
    try {
      var o = JSON.parse(localStorage.getItem(claveEnCurso(correo)) || 'null');
      if (!o || o.v !== 1 || !o.bloques || !o.ordenItems || !(Date.now() - o.guardado < EN_CURSO_MAX_MS)) return null;
      return o;
    } catch (e) { return null; }
  }
  function borrarEnCurso(correo) { try { localStorage.removeItem(claveEnCurso(correo)); } catch (e) {} }
  function guardarEnCurso() {
    if (!S || S.terminado || !S.email || !S.ordenItems) return;
    var ni = S.pasoNivel ? S.nivelIdx + 1 : S.nivelIdx, po = S.pasoNivel ? 0 : S.pos;   // en la pantalla «Continue to …» se reanuda en el nivel siguiente
    if (ni === 0 && po === 0 && !Object.keys(S.respuestas).length) return;   // todavía no hay nada que reanudar
    var ids = {};
    NIVELES.forEach(function (nv) { ids[nv] = (S.ordenItems[nv] || []).map(function (it) { return it.id; }); });
    try {
      localStorage.setItem(claveEnCurso(S.email), JSON.stringify({
        v: 1, guardado: Date.now(), test: S.test, nombre: S.nombre, email: S.email,
        nivelIdx: ni, pos: po, respuestas: S.respuestas, orden: S.orden, bloques: S.bloques,
        reproducciones: S.reproducciones, ordenItems: ids, transcurrido_ms: Date.now() - S.inicio, bloque_ms: Date.now() - S.inicioBloque
      }));
    } catch (e) {}
  }
  function restaurarEstado(o) {   // el banco (o el general) ya está cargado; null si el banco cambió y no coincide
    var ordenItems = {};
    for (var i = 0; i < NIVELES.length; i++) {
      var nv = NIVELES[i], porId = {};
      banco.niveles[nv].items.forEach(function (it) { porId[it.id] = it; });
      var lista = (o.ordenItems[nv] || []).map(function (id) { return porId[id]; });
      if (!lista.length || lista.length !== banco.niveles[nv].items.length || lista.some(function (x) { return !x; })) return null;
      ordenItems[nv] = lista;
    }
    return {
      nombre: o.nombre, email: o.email, test: bancoN, inicio: Date.now() - (o.transcurrido_ms || 0), inicioBloque: Date.now() - (o.bloque_ms || 0),
      nivelIdx: o.nivelIdx, pos: o.pos, respuestas: o.respuestas || {}, orden: o.orden || {}, bloques: o.bloques || [],
      reproducciones: o.reproducciones || {}, audios: {}, ordenItems: ordenItems
    };
  }
  function nombreTestCorto(t) { var g = /^general-(\d)$/.exec(String(t)); return g ? 'General test ' + g[1] : 'Test ' + t; }
  function reanudar(o) {
    var carga = /^general-[1-5]$/.test(String(o.test)) ? cargarGeneral(Number(String(o.test).split('-')[1])) : cargarBanco(o.test);
    return carga.then(function () {
      var st = restaurarEstado(o);
      if (!st) { borrarEnCurso(o.email); throw new Error('banco-cambiado'); }
      S = st;
      pantallaPregunta();
    });
  }
  /* ---------- Reanudar desde la hoja (otro navegador u otro dispositivo) ----------
     Si no hay progreso local, se consulta «mis_resultados_test» (lee la pestaña «Test de nivel» del correo del token).
     Si la fila MÁS RECIENTE de un test es parcial («test-N parcial»), se ofrece continuar en el nivel siguiente.
     Los bloques ya superados se reconstruyen con las columnas A1…B2 y, si el Apps Script devuelve «respuestas», con las respuestas (JSON):
     así el resultado final conserva A1 y A2 y la revisión de respuestas. El orden de las preguntas restantes es nuevo.
     «Start over» recuerda en este navegador las filas parciales descartadas (no borra nada de la hoja). */
  var REMOTO_ESPERA_MS = 6000;     // si la consulta tarda más, se muestra el inicio normal (la caja aparece si llega después y sigue en el inicio)
  var remotoPeticion = {};         // correo → Promise<filas> (petición real, sin límite)
  function pedirRemoto(correo) {
    var k = String(correo || '').toLowerCase();
    if (!remotoPeticion[k]) {
      if (!(window.EdisonAcceso && EdisonAcceso.misResultadosTest)) return Promise.resolve(null);   // null = no se pudo consultar
      var mia;
      mia = remotoPeticion[k] = Promise.resolve().then(function () { return EdisonAcceso.misResultadosTest(); })
        .then(function (f) { return Array.isArray(f) ? f : []; }, function () { if (remotoPeticion[k] === mia) delete remotoPeticion[k]; return null; });
    }
    return remotoPeticion[k];
  }
  /* Descartados: { ids: ["fecha|versión", …], antes: ms } en localStorage['test-nivel:descartados:<correo>']. La hoja no se toca.
     «antes» = momento en que se pulsó «Start over» (o se empezó de cero) sin poder leer la hoja: se ignoran las filas parciales anteriores. */
  function claveDescartados(correo) { return 'test-nivel:descartados:' + String(correo || '').toLowerCase(); }
  function leerDescartadosObj(correo) { try { var o = JSON.parse(localStorage.getItem(claveDescartados(correo)) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch (e) { return {}; } }
  function guardarDescartadosObj(correo, o) { try { localStorage.setItem(claveDescartados(correo), JSON.stringify(o)); } catch (e) {} }
  function idFila(f) { return String(f.fecha || '') + '|' + String(f.version || ''); }
  function descartarFilas(correo, filas) {
    var o = leerDescartadosObj(correo), l = Array.isArray(o.ids) ? o.ids : [];
    filas.forEach(function (f) { var id = idFila(f); if (l.indexOf(id) < 0) l.push(id); });
    o.ids = l.slice(-50); guardarDescartadosObj(correo, o);
  }
  function marcarAntes(correo, ms) { var o = leerDescartadosObj(correo); o.antes = Math.max(Number(o.antes) || 0, ms); guardarDescartadosObj(correo, o); }
  // «Start over» / empezar de cero: descarta las filas parciales vivas (las de ese test si se indica). Si la hoja no responde a tiempo, marca «antes».
  function descartarRemotos(correo, test) {
    var t0 = Date.now(), hecho = false;
    var limite = new Promise(function (res) { setTimeout(function () { res(undefined); }, REMOTO_ESPERA_MS); });
    return Promise.race([pedirRemoto(correo), limite]).then(function (filas) {
      if (hecho) return;
      hecho = true;
      if (!filas) { marcarAntes(correo, t0); return; }
      var vivos = parcialesVivos(filas, correo);
      if (test !== undefined) vivos = vivos.filter(function (f) { return String(testDeVersion(f)) === String(test); });
      descartarFilas(correo, vivos);
    });
  }
  function testDeVersion(f) {     // «test-1 parcial» → 1 ; «test-general-2 parcial» → 'general-2' ; otra cosa → null
    var v = baseVersion(f);
    var g = /^test-general-([1-5])$/.exec(v); if (g) return 'general-' + g[1];
    var m = /^test-([1-5])$/.exec(v); return m ? Number(m[1]) : null;
  }
  function msFechaHoja(f) {       // «2026-12-10 15:20:10», hora de Ecuador (UTC-5, sin horario de verano)
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(f || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 5, +m[5], +(m[6] || 0)) : NaN;
  }
  // Filas parciales «vivas»: de cada test, su fila más reciente es parcial, y no fue descartada con «Start over»
  function parcialesVivos(filas, correo) {
    if (!Array.isArray(filas)) return [];
    var o = leerDescartadosObj(correo), desc = Array.isArray(o.ids) ? o.ids : [], antes = Number(o.antes) || 0, vistos = {}, vivos = [];
    filas = filas.slice().sort(function (a, b) { return String(b.fecha) < String(a.fecha) ? -1 : String(b.fecha) > String(a.fecha) ? 1 : 0; });   // más nueva primero
    filas.forEach(function (f) {
      var t = testDeVersion(f); if (t == null || vistos[t]) return;
      vistos[t] = true;
      var tf = msFechaHoja(f.fecha);
      if (esParcial(f) && desc.indexOf(idFila(f)) < 0 && !(antes && !isNaN(tf) && tf <= antes) && NIVELES.indexOf(String(f.nivel_final)) >= 0 && NIVELES.indexOf(String(f.nivel_final)) < NIVELES.length - 1) vivos.push(f);
    });
    return vivos;
  }
  // Respuestas (JSON) de la fila → { id: { respuesta, correcta } }. Devuelve null si falta o está incompleta (no trae respuestas de algún nivel con puntaje).
  function respuestasDeFila(f, nivelesConPuntaje) {
    var r = f.respuestas;
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { return null; } }
    if (!Array.isArray(r) || !r.length) return null;
    var mapa = {};
    r.forEach(function (x) { if (x && x.id) mapa[x.id] = { respuesta: x.respuesta == null ? '' : String(x.respuesta), correcta: !!x.correcta }; });
    return { mapa: mapa, niveles: nivelesConPuntaje };
  }
  function nivelDeItem(it) {
    if (it.nivel && NIVELES.indexOf(it.nivel) >= 0) return it.nivel;
    var m = /(?:^|-)(A1|A2|B1|B2)-/.exec(String(it.id)); return m ? m[1] : null;
  }
  function estadoDesdeFila(f, al) {   // el banco (o general) del test ya está cargado
    var sigIdx = NIVELES.indexOf(String(f.nivel_final)) + 1;
    if (sigIdx <= 0 || sigIdx >= NIVELES.length) return null;
    var hechos_ = NIVELES.slice(0, sigIdx);
    var rs = respuestasDeFila(f);
    var ordenItems = {}, respuestas = {}, bloques = [];
    NIVELES.forEach(function (nv) { ordenItems[nv] = barajarGrupos(banco.niveles[nv].items); });
    for (var i = 0; i < hechos_.length; i++) {
      var nv = hechos_[i], items = ordenItems[nv], m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(f[nv] || ''));
      var hab = {}, puntos = 0, conResp = 0;
      HABILIDADES.forEach(function (x) { hab[x[0]] = { ok: 0, n: 0 }; });
      items.forEach(function (it) {
        var x = rs && rs.mapa[it.id];
        if (!x) return;
        conResp++; respuestas[it.id] = x.respuesta;
        var hb = hab[it.habilidad] || (hab[it.habilidad] = { ok: 0, n: 0 }); hb.n++; if (x.correcta) { hb.ok++; puntos++; }
      });
      if (conResp < items.length) {   // sin respuestas completas: se conserva solo el puntaje del nivel (la revisión de ese nivel no mostrará respuestas)
        if (!m) return null;
        puntos = Number(m[1]); hab = {};
      }
      var de = m ? Number(m[2]) : items.length;
      if (m && conResp >= items.length) puntos = Number(m[1]);   // el puntaje del nivel es el de la hoja
      bloques.push({ nivel: nv, puntos: puntos, de: de, habilidades: hab, duracion_ms: 0, umbral: umbralDe(nv), aprobado: true, respuestas_guardadas: conResp >= items.length });
    }
    return {
      nombre: al.nombre || al.correo, email: al.correo, test: bancoN, inicio: Date.now(), inicioBloque: Date.now(),
      nivelIdx: sigIdx, pos: 0, respuestas: respuestas, orden: {}, bloques: bloques, reproducciones: {}, audios: {}, ordenItems: ordenItems, remoto: true
    };
  }
  function reanudarRemoto(f, al) {
    var t = testDeVersion(f);
    var carga = /^general-/.test(String(t)) ? cargarGeneral(Number(String(t).split('-')[1])) : cargarBanco(t);
    return carga.then(function () {
      var st = estadoDesdeFila(f, al);
      if (!st) throw new Error('fila-incompleta');
      S = st; pantallaPregunta();
    });
  }

  // Guardar al salir: pagehide (cerrar, recargar, ir a otra página) y pestaña oculta (móviles no siempre disparan pagehide)
  window.addEventListener('pagehide', guardarEnCurso);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') guardarEnCurso(); });

  function alumnoActual() {
    try { var a = window.EdisonAcceso && EdisonAcceso.alumno && EdisonAcceso.alumno(); return a && a.correo ? a : null; } catch (e) { return null; }
  }

  /* ---------- pantallas ---------- */
  var inicioSeq = 0, inicioId = 0, pantallaInicioActual = -1;
  function pantallaInicio() {
    S = null;
    inicioId = ++inicioSeq; pantallaInicioActual = inicioId;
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
    var generales = [];
    for (var g = 1; g <= NUM_TESTS; g++) (function (g) {
      var clave = 'general-' + g, nivelHecho = hecho[clave];
      var btn = h('button', { class: 'btn', type: 'button', 'data-test': clave, onclick: function () {
        if (cargando) return;
        var a = alumnoActual();
        if (!a) { location.reload(); return; }
        cargando = true;
        cargarGeneral(g).then(function () { empezar(a.nombre || a.correo, a.correo); }).catch(function () {
          cargando = false;
          mostrar([h('p', { class: 'error', text: 'The test could not be loaded. Please reload the page.' })]);
        });
      } }, [nivelHecho ? 'Take General test ' + g + ' again' : 'Start General test ' + g]);
      generales.push(h('li', { class: 'test-tarjeta' + (nivelHecho ? ' hecho' : '') }, [
        h('div', {}, [h('strong', { text: 'General test ' + g }), nivelHecho ? h('span', { class: 'test-hecho', text: ' ✓ Done · ' + nivelHecho }) : null]),
        btn
      ]));
    })(g);
    var enCurso = al ? leerEnCurso(al.correo) : null;
    var slotReanudar = h('div', { 'data-slot': 'reanudar-contenedor' });
    function cajaDe(info) {   // info: { test, nivelIdx, pos, pasados: [..], remoto: bool, fila }
      var nvSig = NIVELES[info.nivelIdx] || NIVELES[NIVELES.length - 1];
      var btnReanudar = h('button', { class: 'btn', type: 'button', 'data-reanudar': info.remoto ? 'remoto' : 'local', onclick: function () {
        if (cargando) return;
        cargando = true; btnReanudar.disabled = true;
        (info.remoto ? reanudarRemoto(info.fila, al) : reanudar(enCurso)).catch(function () {
          cargando = false; btnReanudar.disabled = false;
          mostrar([h('p', { class: 'error', text: 'Your saved progress could not be restored. Please start the test again.' }), h('div', { class: 'acciones' }, [h('button', { class: 'btn', type: 'button', onclick: pantallaInicio }, ['Back to the tests'])])]);
        });
      } }, ['Continue ' + nombreTestCorto(info.test) + ' at ' + nvSig]);
      var btnDeCero = h('button', { class: 'btn btn-sec', type: 'button', 'data-empezar-de-nuevo': '', onclick: function () {
        if (!window.confirm('Start over? Your saved progress will be deleted from this device.')) return;
        borrarEnCurso(al.correo);
        // las filas parciales vivas de la hoja se marcan como descartadas en este navegador (la hoja no se toca)
        descartarRemotos(al.correo).then(pantallaInicio);   // todas las filas parciales vivas de este alumno
      } }, ['Start over']);
      return h('div', { class: 'caja caja-reanudar', 'data-slot': 'reanudar', 'data-origen': info.remoto ? 'hoja' : 'local' }, [
        h('h2', { text: 'You have a test in progress' }),
        h('p', { text: nombreTestCorto(info.test) + (info.pasados.length ? ' · you passed ' + info.pasados.join(' and ') + '. ' : '. ') +
          (info.pos > 0 ? 'You stopped at level ' + nvSig + ', question ' + (info.pos + 1) + '.' : 'Next up: ' + nvSig + '.') +
          ' You don\'t need to repeat the levels you already passed.' }),
        h('div', { class: 'acciones' }, [btnReanudar, btnDeCero])
      ]);
    }
    if (al) {
      if (enCurso) {
        slotReanudar.appendChild(cajaDe({ test: enCurso.test, nivelIdx: enCurso.nivelIdx, pos: enCurso.pos, remoto: false,
          pasados: (enCurso.bloques || []).filter(function (b) { return b.aprobado; }).map(function (b) { return b.nivel; }) }));
      } else {
        pedirRemoto(al.correo).then(function (filas) {
          var vivos = parcialesVivos(filas, al.correo);
          if (!vivos.length || pantallaInicioActual !== inicioId || slotReanudar.parentNode == null || slotReanudar.childNodes.length) return;
          if (leerEnCurso(al.correo)) return;   // el progreso local manda
          var f = vivos[0], idx = NIVELES.indexOf(String(f.nivel_final)) + 1;
          slotReanudar.appendChild(cajaDe({ test: testDeVersion(f), nivelIdx: idx, pos: 0, remoto: true, fila: f, pasados: NIVELES.slice(0, idx) }));
        });
      }
    }
    mostrar([
      h('h1', { text: 'Spanish Level Test (A1–B2)' }),
      h('div', { class: 'caja' }, [
        h('p', { text: 'This test helps you find your Spanish level, from A1 to B2. It starts easy and goes up step by step: you move to the next level only if you pass the current one.' }),
        h('p', { text: "Don't use a translator or any help. If you don't know an answer, choose the one you think is best. You can listen to each audio twice." }),
        h('p', { text: 'It takes between 15 and 75 minutes, depending on how far you go. There is one question per screen, and you won\'t see if an answer is right or wrong until the end.' }),
        h('p', { class: 'instruccion', lang: 'es', text: 'Este test te ayuda a conocer tu nivel de español (A1–B2). Empieza fácil y sube poco a poco. No uses traductor ni ayuda: si no sabes una respuesta, elige la que creas mejor. Puedes escuchar cada audio dos veces.' })
      ]),
      slotReanudar,
      h('div', { class: 'caja' }, [
        h('p', { class: 'alumno-sesion' }, ['Logged in as ', h('strong', { text: al ? (al.nombre || al.correo) : '' }), al && al.nombre ? ' (' + al.correo + ')' : '']),
        (window.EdisonAcceso && EdisonAcceso.misResultadosTest) ? h('p', {}, [h('button', { class: 'btn btn-sec btn-peq', type: 'button', 'data-mis-resultados': '', onclick: pantallaMisResultados }, ['📊 My results'])]) : null,
        h('h2', { text: 'Choose a test' }),
        h('p', { class: 'privacidad', text: 'The five tests have different questions and follow the same steps. Take the one Edison asks you to take.' }),
        h('ul', { class: 'test-lista', 'data-seccion': 'tests' }, tarjetas)
      ]),
      h('div', { class: 'caja test-general', 'data-slot': 'test-general' }, [
        h('h2', { text: 'General tests' }),
        h('p', { text: 'Same as the other tests (A1 to B2, one level after another), but each level takes ' + itemsPorNivelTexto() + ' questions from Tests 1 to 5. The five general tests have different questions: no question is repeated between them.' }),
        h('ul', { class: 'test-lista' }, generales)
      ])
    ]);
  }

  function empezar(nombre, email) {
    S = {
      nombre: nombre, email: email, test: bancoN, inicio: Date.now(), inicioBloque: Date.now(),
      nivelIdx: 0, pos: 0, respuestas: {}, orden: {}, bloques: [], reproducciones: {}, audios: {}, ordenItems: {}
    };
    // Todos los tests (1–5 y General 1–5): orden de preguntas al azar dentro de cada nivel en cada intento
    // (los ítems de un mismo texto/audio van juntos). Los 5 generales tienen ítems FIJOS (rotación de Asesor); solo cambia el orden.
    NIVELES.forEach(function (nv) { S.ordenItems[nv] = barajarGrupos(banco.niveles[nv].items); });
    borrarEnCurso(email);   // empezar de cero descarta cualquier progreso guardado
    (function (t) {   // y deja de ofrecer las filas parciales de la hoja de ESE test
      var a = alumnoActual(); if (!a) return;
      descartarRemotos(a.correo, t);
    })(bancoN);
    pantallaPregunta();
  }

  /* ---------- My results: intentos anteriores del alumno (el servidor solo devuelve los de SU token) ---------- */
  var MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fechaBonita(f) {        // «2026-12-05 10:30:00» (hora de Ecuador) → «Dec 5, 2026 · 10:30»
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(f || ''));
    return m ? MESES[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] + ' · ' + m[4] + ':' + m[5] : String(f || '');
  }
  var SUF_PARCIAL = ' parcial';
  function esParcial(f) { return String(f && f.version || '').slice(-SUF_PARCIAL.length) === SUF_PARCIAL; }
  function baseVersion(f) { var v = String(f && f.version || ''); return esParcial(f) ? v.slice(0, -SUF_PARCIAL.length) : v; }
  // Una fila parcial se oculta si hay otra fila MÁS NUEVA del mismo test que ya la incluye (mismos puntajes en sus niveles): es el mismo intento, ya más avanzado o terminado
  function visibles(filas) {
    return filas.filter(function (f) {
      if (!esParcial(f)) return true;
      return !filas.some(function (g) {
        if (g === f || String(g.fecha) <= String(f.fecha) || baseVersion(g) !== baseVersion(f)) return false;
        return NIVELES.every(function (nv) { return !f[nv] || f[nv] === g[nv]; });
      });
    });
  }
  function nombreDeTest(v) {
    v = String(v || '');
    if (v.slice(-SUF_PARCIAL.length) === SUF_PARCIAL) v = v.slice(0, -SUF_PARCIAL.length);
    if (v === 'test-general') return 'General test';
    var g = /^test-general-(\d)$/.exec(v);
    if (g) return 'General test ' + g[1];
    var m = /^test-(\d)$/.exec(v);
    return m ? 'Test ' + m[1] : 'Level test';
  }
  var NIVEL_FINAL_EN = { 'A1 en curso': 'A1 in progress', 'B2 o superior': 'B2 or higher' };
  function tarjetaIntento(f) {
    var puntajes = NIVELES.filter(function (nv) { return f[nv]; }).map(function (nv) {
      return h('li', {}, [h('span', { class: 'nivel-chip', text: nv }), ' ', h('strong', { text: f[nv] })]);
    });
    var parcial = esParcial(f);
    return h('li', { class: 'intento' + (parcial ? ' intento-parcial' : ''), 'data-parcial': parcial ? '1' : '0' }, [
      h('div', { class: 'intento-cab' }, [
        h('strong', {}, [nombreDeTest(f.version), parcial ? h('span', { class: 'etiqueta-parcial', text: 'In progress' }) : null]),
        h('span', { class: 'privacidad', text: fechaBonita(f.fecha) })]),
      parcial
        ? h('p', { class: 'intento-nivel' }, ['Passed so far: ', h('strong', { text: NIVEL_FINAL_EN[f.nivel_final] || f.nivel_final || '—' }), ' · not finished yet'])
        : h('p', { class: 'intento-nivel' }, ['Final level: ', h('strong', { text: NIVEL_FINAL_EN[f.nivel_final] || f.nivel_final || '—' })]),
      puntajes.length ? h('ul', { class: 'intento-puntajes', 'aria-label': 'Score by level' }, puntajes) : null
    ]);
  }
  function pantallaMisResultados() {
    S = null;
    var cuerpo = h('div', { 'data-slot': 'mis-resultados' }, [h('p', { class: 'privacidad', role: 'status', text: 'Loading your results…' })]);
    var volver = h('button', { class: 'btn btn-sec', type: 'button', onclick: pantallaInicio }, ['Back to the tests']);
    mostrar([
      h('h1', { text: 'My results' }),
      h('div', { class: 'caja' }, [
        h('p', { class: 'privacidad', text: 'Your past attempts, newest first. Only you can see them.' }),
        cuerpo,
        h('div', { class: 'acciones' }, [volver])
      ])
    ]);
    function cargar() {
      cuerpo.innerHTML = '';
      cuerpo.appendChild(h('p', { class: 'privacidad', role: 'status', text: 'Loading your results…' }));
      remotoPeticion = {};   // refrescar: puede haber filas nuevas desde la última consulta
      EdisonAcceso.misResultadosTest().then(function (filas) {
        cuerpo.innerHTML = '';
        filas = visibles(filas);
        if (!filas.length) { cuerpo.appendChild(h('p', { text: "You haven't taken a test yet. When you finish one, it will appear here." })); return; }
        cuerpo.appendChild(h('ul', { class: 'intentos' }, filas.map(tarjetaIntento)));
      }).catch(function () {
        cuerpo.innerHTML = '';
        cuerpo.appendChild(h('p', { class: 'error', role: 'alert', text: 'Your results could not be loaded. Please check your connection and try again.' }));
        cuerpo.appendChild(h('div', { class: 'acciones' }, [h('button', { class: 'btn', type: 'button', onclick: cargar }, ['Try again'])]));
      });
    }
    cargar();
  }

  function itemsNivel(nv) { return (S && S.ordenItems && S.ordenItems[nv]) || banco.niveles[nv].items; }
  /* Agrupa los ítems consecutivos que comparten estímulo (texto de lectura / audio) y mezcla los grupos,
     manteniendo el orden interno de cada grupo. No modifica el banco original. */
  function barajarGrupos(items) {
    var grupos = [];
    items.forEach(function (it) {
      var ult = grupos[grupos.length - 1];
      if (it.estimulo && ult && ult.est === it.estimulo) ult.items.push(it);
      else grupos.push({ est: it.estimulo || null, items: [it] });
    });
    return mezclar(grupos).reduce(function (acc, g) { return acc.concat(g.items); }, []);
  }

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
    if (S.pos > 0) acciones.appendChild(h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
            pararAudios();
            S.pos--;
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
    if (S.pos + 1 < items.length) { S.pos++; guardarEnCurso(); pantallaPregunta(); return; }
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
      // Nivel superado: guardar el progreso en este navegador y enviar un resultado PARCIAL a «Test de nivel» (versión «test-N parcial»)
      S.pasoNivel = true; guardarEnCurso();
      enviarResultado(datosResultado(true));
      mostrar([h('div', { class: 'caja' }, [
        h('h1', { text: 'Well done! You passed ' + nv + '.' }),
        h('p', { class: 'puntaje-nivel' }, ['Your score: ', h('strong', { text: b.puntos + '/' + b.de })]),
        h('p', { text: 'Next up: ' + sig + '. The questions get a little harder.' }),
        h('p', { class: 'privacidad', 'data-slot': 'progreso-guardado', text: 'Your progress is saved. You can stop here and continue this test later from the start screen, on this device or another one.' }),
        h('div', { class: 'acciones' }, [h('button', { class: 'btn', type: 'button', onclick: continuarNivel }, ['Continue to ' + sig])])
      ])]);
      pantallaConEnter = 'nivel';
      enterSiguiente = function () { if (!enGuarda()) continuarNivel(); };
      return;
    }
    resultado();
  }
  function continuarNivel() {
    if (enGuarda()) return;
    S.pasoNivel = false; S.nivelIdx++; S.pos = 0; S.inicioBloque = Date.now(); pantallaPregunta();
  }

  function nivelFinal() {
    var aprobados = S.bloques.filter(function (b) { return b.aprobado; }).map(function (b) { return b.nivel; });
    if (!aprobados.length) return 'A1 en curso';
    var alto = aprobados[aprobados.length - 1];
    return alto === 'B2' ? 'B2 o superior' : alto;
  }

  function enviarResultado(datos) {
    remotoPeticion = {};   // la hoja va a cambiar: la próxima consulta debe ser nueva
    if (!URL_RESULTADOS) return Promise.resolve(false);
    try {
      return fetch(URL_RESULTADOS, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(datos), keepalive: true })
        .then(function () { return true; }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }
  function datosResultado(parcial) {
    var respuestas = [];
    S.bloques.forEach(function (b) {
      itemsNivel(b.nivel).forEach(function (it) {
        var r = S.respuestas[it.id] || '';
        respuestas.push({ id: it.id, respuesta: r, correcta: esCorrecta(it, r) }); // en el Test general, el id identifica el ítem sorteado (p. ej. b3-A1-05)
      });
    });
    return {
      tipo: 'test_nivel', version: 'test-' + S.test + (parcial ? ' parcial' : ''), test: S.test, parcial: !!parcial, version_banco: banco.version || '',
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
      if (b.respuestas_guardadas === false) {   // nivel hecho en otro dispositivo y la hoja no devolvió las respuestas
        d.appendChild(h('p', { class: 'privacidad' }, ['Score: ' + b.puntos + '/' + b.de + '. The answers for this level were saved on another device and are not available here.']));
        return;
      }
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

  // Zona límite: el último nivel no superado quedó a 1–2 puntos del corte (p. ej. 25–26 de 38 con corte 27) y ya se superó el nivel anterior.
  function zonaLimite() {
    var ult = S.bloques[S.bloques.length - 1];
    if (!ult || ult.aprobado) return null;
    var falta = ult.umbral - ult.puntos, i = NIVELES.indexOf(ult.nivel);
    if (falta < 1 || falta > 2 || i < 0) return null;
    if (i === 0) return "You're close to completing A1 — we'll confirm it in your first class.";   // falla A1 por 1–2 puntos
    return "You're between " + NIVELES[i - 1] + ' and ' + ult.nivel + " — we'll confirm it in your first class.";
  }
  // Descripción del nivel: «lo que ya puedes» + «siguiente paso» (el texto va en dos párrafos)
  function descripcionNivel(nf) {
    var t = EXPLICA[nf] || '', k = t.indexOf(' Next step: ');
    if (k < 0) return [h('p', { text: t })];
    return [h('p', { text: t.slice(0, k) }), h('p', { class: 'siguiente-paso' }, [h('strong', { text: 'Next step: ' }), t.slice(k + ' Next step: '.length)])];
  }

  function resultado() {
    var datos = datosResultado();
    S.terminado = true; borrarEnCurso(S.email);   // test terminado: ya no hay nada que reanudar
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {}
    marcarHecho(S.email, S.test, datos.nivel_final);
    var nf = datos.nivel_final;
    var envio = h('p', { class: 'privacidad', role: 'status' });
    if (URL_RESULTADOS) {
      enviarResultado(datos).then(function (ok) {
        envio.textContent = ok ? 'Your result was sent to Edison.' : 'Your result could not be sent automatically. You can download it below.';
      });
    }
    // «Take the test again»: mismo test desde el principio con respuestas nuevas y orden nuevo; en General N, los mismos ítems de General N.
    var repetir = h('button', { class: 'btn', type: 'button', onclick: function () {
      if (repetir.disabled) return;
      repetir.disabled = true;
      var a = alumnoActual(), nombre = S.nombre, correo = S.email;
      if (!a) { location.reload(); return; }
      var carga = esGeneral(S.test) ? cargarGeneral(numeroGeneral(S.test)) : cargarBanco(S.test);
      carga.then(function () { empezar(nombre, correo); }).catch(function () { repetir.disabled = false; repetir.textContent = 'Could not reload the test. Try again'; });
    } }, ['Take the test again']);
    var descargar = h('button', { class: 'btn btn-sec', type: 'button', onclick: function () {
      var blob = new Blob([JSON.stringify(datos, null, 1)], { type: 'application/json' });
      var a = h('a', { href: URL.createObjectURL(blob), download: 'resultado-test-nivel.json' });
      document.body.appendChild(a); a.click(); a.remove();
    } }, ['Download my result']);
    mostrar([
      h('div', { class: 'caja' }, [
        h('p', { text: 'Thanks, ' + S.nombre + '! Your result:' }),
        h('h1', { class: 'resultado-nivel', text: 'Your level: ' + (NIVEL_TXT[nf] || nf) }),
        zonaLimite() ? h('p', { class: 'zona-limite', role: 'status', text: zonaLimite() }) : null,
        h('div', { class: 'descripcion-nivel' }, descripcionNivel(nf)),
        h('p', {}, S.bloques.map(function (b) { return h('span', { style: 'margin-right:1rem' }, [b.nivel + ': ', h('strong', { text: b.puntos + '/' + b.de })]); })),
        h('p', { class: 'privacidad', text: etiquetaTest() + ' · Total time: ' + fmtDur(Date.now() - S.inicio) }),
        h('div', { class: 'acciones' }, [repetir])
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
  /* ---------- Tests generales 1–5: FIJOS, rotación de Asesor (09-12-2026). Ningún ítem se repite entre los 5 generales. ----------
     Por nivel, General N (N = 1…5; bancos numerados 0…4):
       Gramática (20): tema k (orden alfabético del slug item.tema, el mismo conjunto en los 5 bancos) ← banco (N-1+k) mod 5.
       Vocabulario (8): ítem en la posición k de los ítems de vocabulario del banco ← banco (N-1+k) mod 5.
       Lectura (3): el bloque completo (mismo texto) ← banco N-1.
       Escucha (5 + audio): el bloque completo (mismo audio) ← banco (N-1+2) mod 5 (distinto de N, así no coincide con el Test N).
       Completar (2): ítem en la posición k ← banco (N-1+k) mod 5.
     Cada banco aporta exactamente un ítem por posición, así que entre los 5 generales cada ítem se usa como mucho una vez.
     Vocabulario: los temas no coinciden entre bancos (y se repiten dentro de algún banco), por eso se usa la posición.
     Solo cambia el ORDEN de las preguntas en cada intento (barajarGrupos), no los ítems. */
  function etiquetaTest() { var g = /^general-(\d)$/.exec(String(S && S.test)); return g ? 'General test ' + g[1] : 'Test ' + S.test; }
  function cargarBase(n) {
    return bancosCache[n] || (bancosCache[n] = fetch('banco-publico-' + n + '.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (b) { bancosCache[n].valor = b; return b; }, function (e) { delete bancosCache[n]; throw e; }));
  }
  function esGeneral(t) { return /^general-[1-5]$/.test(String(t)); }
  function numeroGeneral(t) { return Number(String(t).split('-')[1]); }
  function cargarGeneral(n) {
    var ps = [];
    for (var k = 1; k <= NUM_TESTS; k++) ps.push(cargarBase(k));
    return Promise.all(ps).then(function (bancos) {
      banco = armarGeneral(bancos, n); bancoN = 'general-' + n; estimulos = {};
      NIVELES.forEach(function (nv) { (banco.niveles[nv].estimulos || []).forEach(function (e) { estimulos[e.id] = e; }); });
    });
  }
  function itemsPorNivelTexto() {
    if (GENERAL_ITEMS_POR_NIVEL) return String(GENERAL_ITEMS_POR_NIVEL);
    var b1 = bancosCache[1] && bancosCache[1].valor;
    try { return String(b1.niveles.A1.items.length); } catch (e) { return 'the same number of'; }
  }
  function copiaItem(it, bancoN) { var c = {}; Object.keys(it).forEach(function (k) { c[k] = it[k]; }); c.banco = bancoN; return c; }
  function armarGeneral(bancos, n) {
    var niveles = {}, base = bancos[0], N0 = n - 1;
    NIVELES.forEach(function (nv) {
      var porBanco = bancos.map(function (b) {
        var N = b.niveles[nv], o = { gramatica: {}, vocabulario: [], escritura: [], lectura: [], escucha: [], estimulos: {} };
        (N.estimulos || []).forEach(function (e) { o.estimulos[e.id] = e; });
        N.items.forEach(function (it) {
          if (it.habilidad === 'gramatica') o.gramatica[it.tema || it.id] = it;
          else if (it.habilidad === 'lectura' || it.habilidad === 'escucha') o[it.habilidad].push(it);
          else (o[it.habilidad] = o[it.habilidad] || []).push(it);
        });
        return o;
      });
      var temas = Object.keys(porBanco[0].gramatica).sort();
      var gram = temas.map(function (t, k) { var bi = (N0 + k) % 5; return copiaItem(porBanco[bi].gramatica[t], bi + 1); });
      var vocab = porBanco[0].vocabulario.map(function (_, k) { var bi = (N0 + k) % 5; return copiaItem(porBanco[bi].vocabulario[k], bi + 1); });
      var escr = porBanco[0].escritura.map(function (_, k) { var bi = (N0 + k) % 5; return copiaItem(porBanco[bi].escritura[k], bi + 1); });
      var bL = N0, bE = (N0 + 2) % 5;
      var lectura = porBanco[bL].lectura.map(function (it) { return copiaItem(it, bL + 1); });
      var escucha = porBanco[bE].escucha.map(function (it) { return copiaItem(it, bE + 1); });
      var stim = [], ids = {};
      lectura.concat(escucha).forEach(function (it) {
        var e = it.estimulo && (porBanco[it.banco - 1].estimulos[it.estimulo]);
        if (e && !ids[e.id]) { ids[e.id] = 1; stim.push(e); }
      });
      niveles[nv] = { estimulos: stim, items: gram.concat(vocab, lectura, escucha, escr), umbral: base.niveles[nv].umbral };
    });
    return { version: 'general-' + n, test: 'general-' + n, mezclar_opciones: base.mezclar_opciones !== false, niveles: niveles };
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

  window.__testNivel = { evaluarTexto: evaluarTexto, armarGeneral: armarGeneral, visibles: visibles, parcialesVivos: parcialesVivos }; // para pruebas
})();

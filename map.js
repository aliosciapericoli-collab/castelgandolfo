// Mappa interattiva - Castel Gandolfo & Lago Albano
//
// Base cartografica: OpenFreeMap (tile vettoriali OpenStreetMap, gratuite, senza API key
// e senza limiti) disegnate in Leaflet tramite MapLibre GL Leaflet.
// Ripiego automatico: tile raster OpenStreetMap se WebGL o il CDN non sono disponibili.
//
// La mappa si carica solo quando l'utente arriva vicino alla sezione (lazy load):
// le librerie pesanti non rallentano il caricamento della pagina.
//
// Coordinate verificate su OpenStreetMap (dicembre 2026). Nella mappa compaiono solo
// luoghi presenti nelle pagine del sito e con posizione certa.
(function () {
  var mapEl = document.getElementById('map');
  if (!mapEl) return;

  var LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  var LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  var MAPLIBRE_CSS = 'https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.css';
  var MAPLIBRE_JS = 'https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js';
  var MAPLIBRE_LEAFLET_JS = 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js';
  var STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty';
  var STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
  var ATTRIBUTION =
    '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
    '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' +
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

  // Colori dal design system
  var COL = { luogo: '#B4441F', spiaggia: '#1F5F73', ristorante: '#8B4513', alloggio: '#2A5F3F' };

  var points = [
    // --- Luoghi (borgo e dintorni) ---
    { lat: 41.74726, lng: 12.65034, type: 'luogo', title: 'Palazzo Apostolico', body: 'Residenza estiva dei Papi dal 1626, oggi museo. <a href="/cosa-vedere#palazzo-apostolico">Orari e biglietti</a>' },
    { lat: 41.74657, lng: 12.65043, type: 'luogo', title: 'Piazza della Libert&agrave;', body: 'La piazza del Bernini, con la fontana e la Collegiata di San Tommaso da Villanova. <a href="/cosa-vedere#piazza">Dettagli</a>' },
    { lat: 41.74638, lng: 12.65108, type: 'luogo', title: 'Belvedere sul lago', body: 'Il balcone del borgo sul cratere del Lago Albano. Accesso libero. <a href="/cosa-vedere#altre-attrazioni">Dettagli</a>' },
    { lat: 41.74287, lng: 12.65227, type: 'luogo', title: 'Villa Barberini &middot; Borgo Laudato Si&rsquo;', body: 'I giardini pontifici sui resti della villa di Domiziano. Solo con visita guidata. <a href="/cosa-vedere#giardini">Dettagli</a>' },
    { lat: 41.75402, lng: 12.65018, type: 'luogo', title: 'Ninfeo Dorico', body: 'Grotta-ninfeo di epoca romana lungo la strada che scende al lago. <a href="/cosa-vedere#altre-attrazioni">Dettagli</a>' },
    { lat: 41.74742, lng: 12.65423, type: 'luogo', title: 'Ninfeo del Bergantino', body: 'Grotta della villa di Domiziano affacciata sul lago. <a href="/cosa-vedere#altre-attrazioni">Dettagli</a>' },
    { lat: 41.73879, lng: 12.66055, type: 'luogo', title: 'Emissario del Lago Albano', body: 'Imbocco della galleria scavata dai Romani nel 398 a.C. <a href="/cosa-vedere#altre-attrazioni">Dettagli</a>' },
    { lat: 41.76145, lng: 12.65639, type: 'luogo', title: 'Chiesa della Madonna del Lago', body: 'Piccolo santuario sulla riva nord del lago. <a href="/cosa-vedere#altre-attrazioni">Dettagli</a>' },

    // --- Lago e spiagge ---
    { lat: 41.75577, lng: 12.65215, type: 'spiaggia', title: 'Stabilimenti di Via Spiaggia del Lago', body: 'Sul lungolago: Vagea, La Pentima, Tropicana, Le Lunette, Le Ninfe. <a href="/lago#spiagge">Servizi e prenotazioni</a>' },
    { lat: 41.75837, lng: 12.65279, type: 'spiaggia', title: 'Mad Village by Lagolandia', body: 'Il complesso pi&ugrave; grande del lungolago: piscina, bar, area giochi. <a href="/lago#spiagge">Dettagli</a>' },
    { lat: 41.76062, lng: 12.66160, type: 'spiaggia', title: 'Tratti di spiaggia libera', body: 'Rive balneabili sulla sponda nord, dal 1&deg; maggio al 30 settembre. <a href="/lago#balneazione">Regole e divieti</a>' },

    // --- Ristoranti (dalla guida Dove mangiare) ---
    { lat: 41.74964, lng: 12.64884, type: 'ristorante', title: 'Antico Ristorante Pagnanelli', body: 'Cucina castellana e cantina nel tufo, terrazza sul lago. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.75033, lng: 12.64864, type: 'ristorante', title: 'Ristorante Gardenia', body: 'Viale Bruno Buozzi 4. Terrazza sul lago, cucina di pesce. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.74648, lng: 12.65005, type: 'ristorante', title: 'Tinello Bistrot', body: 'Via Vigna di Corte 6. Menu breve e stagionale, solo cena. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.74619, lng: 12.65103, type: 'ristorante', title: 'Il Grottino', body: 'Via Saponara 2. Pinsa romana e pesce, sala in tufo. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.74562, lng: 12.65149, type: 'ristorante', title: 'Ristorante Bucci', body: 'Via de&rsquo; Zecchini 31. Sala vista lago, cucina del territorio. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.74517, lng: 12.65135, type: 'ristorante', title: 'La Cruna del Lago', body: 'Via Arco Scuole Pie 12. Osteria romana nel borgo. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.74527, lng: 12.65098, type: 'ristorante', title: 'Arte e Vino', body: 'Corso della Repubblica 49. Enoteca-osteria con vini dei Castelli. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.75760, lng: 12.65266, type: 'ristorante', title: 'La Perla del Lago', body: 'Via Spiaggia del Lago 6. Ristorante sulla riva, terrazza sul lago. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.76029, lng: 12.66507, type: 'ristorante', title: 'Da Agnese', body: 'Via Spiaggia del Lago. Cucina romana e pizza a legna sulla spiaggia. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },
    { lat: 41.73399, lng: 12.66570, type: 'ristorante', title: 'Le Fratte Ignoranti', body: 'Fraschetta con braceria a vista e vino dei Castelli. <a href="/dove-mangiare#ristoranti">Dettagli</a>' },

    // --- Alloggi (dalla guida Dove dormire) ---
    { lat: 41.74533, lng: 12.65122, type: 'alloggio', title: 'Hotel Castel Gandolfo', body: 'Hotel storico del centro con terrazza sul lago. <a href="/dove-dormire">Tutti gli alloggi</a>' },
    { lat: 41.74494, lng: 12.65125, type: 'alloggio', title: 'Atlantis Inn', body: 'B&amp;B nel centro storico con terrazzi sul cratere. <a href="/dove-dormire">Tutti gli alloggi</a>' },
    { lat: 41.74108, lng: 12.65481, type: 'alloggio', title: 'Hotel Castel Vecchio', body: 'Viale Pio XI 23. Palazzo Liberty con piscina panoramica. <a href="/dove-dormire">Tutti gli alloggi</a>' }
  ];

  function loadCss(href) {
    if (document.querySelector('link[href="' + href + '"]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.crossOrigin = '';
    document.head.appendChild(l);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.loaded) return resolve();
      var s = existing || document.createElement('script');
      s.addEventListener('load', function () { s.dataset.loaded = '1'; resolve(); });
      s.addEventListener('error', reject);
      if (!existing) {
        s.src = src;
        s.async = true;
        s.crossOrigin = '';
        document.head.appendChild(s);
      }
    });
  }

  function waitForLeaflet() {
    // Leaflet puo' essere gia' incluso nella pagina con defer
    if (typeof L !== 'undefined') return Promise.resolve();
    return loadScript(LEAFLET_JS);
  }

  function hasWebGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  // Tooltip dei marker: testo semplice con le lettere accentate (&agrave; -> à)
  function decodeEntities(html) {
    var t = document.createElement('textarea');
    t.innerHTML = html;
    return t.value;
  }

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function icon(color) {
    return L.divIcon({
      className: 'map-marker',
      html:
        '<div style="width:26px; height:26px; border-radius:50% 50% 50% 0; background:' +
        color +
        '; transform:rotate(-45deg); border:2px solid #F5EEDD; box-shadow:0 2px 6px rgba(0,0,0,0.25)"></div>',
      iconSize: [26, 26],
      iconAnchor: [13, 26],
      popupAnchor: [0, -24]
    });
  }

  function rasterFallback(map) {
    return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);
  }

  function addBaseLayer(map) {
    if (!hasWebGL()) return Promise.resolve(rasterFallback(map));
    loadCss(MAPLIBRE_CSS);
    return loadScript(MAPLIBRE_JS)
      .then(function () { return loadScript(MAPLIBRE_LEAFLET_JS); })
      .then(function () {
        if (!L.maplibreGL) throw new Error('maplibre-gl-leaflet non disponibile');
        var layer = L.maplibreGL({ style: isDark() ? STYLE_DARK : STYLE_LIGHT, attribution: ATTRIBUTION }).addTo(map);
        var gl = layer.getMaplibreMap();
        // Gli errori di stile/tile di MapLibre arrivano come eventi, non come eccezioni:
        // se lo stile non si carica (o la mappa non è pronta entro 12 s) si passa a OpenStreetMap.
        var styleLoaded = false, ready = false, fellBack = false;
        var fallback = function () {
          if (fellBack || ready) return;
          fellBack = true;
          try { map.removeLayer(layer); } catch (e) {}
          rasterFallback(map);
        };
        gl.on('style.load', function () { styleLoaded = true; });
        gl.on('load', function () { ready = true; });
        gl.on('error', function () { if (!styleLoaded) fallback(); });
        setTimeout(function () { if (!styleLoaded) fallback(); }, 12000);
        // Etichette in italiano (gli stili OpenFreeMap usano i nomi inglesi dove esistono)
        var localize = function () {
          try {
            (gl.getStyle().layers || []).forEach(function (ly) {
              if (ly.type === 'symbol' && ly.layout && ly.layout['text-field'] &&
                  JSON.stringify(ly.layout['text-field']).indexOf('name') !== -1) {
                gl.setLayoutProperty(ly.id, 'text-field', ['coalesce', ['get', 'name:it'], ['get', 'name']]);
              }
            });
          } catch (e) {}
        };
        gl.on('style.load', localize);
        if (gl.isStyleLoaded()) { styleLoaded = true; localize(); }
        // Segue il cambio di tema chiaro/scuro del sito
        new MutationObserver(function () {
          if (fellBack) return;
          try { gl.setStyle(isDark() ? STYLE_DARK : STYLE_LIGHT); } catch (e) {}
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        return layer;
      })
      .catch(function () { return rasterFallback(map); });
  }

  function init() {
    loadCss(LEAFLET_CSS);
    waitForLeaflet().then(function () {
      var map = L.map(mapEl, { scrollWheelZoom: false, zoomControl: true }).setView([41.7495, 12.6550], 14);

      var group = L.featureGroup();
      points.forEach(function (p) {
        var m = L.marker([p.lat, p.lng], { icon: icon(COL[p.type]), title: decodeEntities(p.title) });
        m.bindPopup(
          '<div style="font-family:Inter, system-ui, sans-serif; max-width:230px">' +
            '<strong style="display:block; font-size:0.95rem; color:#28251D; margin-bottom:4px">' + p.title + '</strong>' +
            '<div style="font-size:0.85rem; line-height:1.45; color:#4A4A45">' + p.body + '</div>' +
          '</div>'
        );
        group.addLayer(m);
      });
      group.addTo(map);
      map.fitBounds(group.getBounds().pad(0.08));

      addBaseLayer(map);

      // Rotella attiva solo dopo un clic sulla mappa (evita zoom accidentali scorrendo la pagina)
      map.on('click', function () { map.scrollWheelZoom.enable(); });
      map.on('mouseout', function () { map.scrollWheelZoom.disable(); });
    }).catch(function () {
      mapEl.innerHTML = '<p style="padding:2rem; text-align:center">La mappa non &egrave; disponibile in questo momento.</p>';
    });
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) {
        io.disconnect();
        init();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(mapEl);
  } else {
    init();
  }
})();

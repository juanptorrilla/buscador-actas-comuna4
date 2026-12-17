/** Backend de Google Apps Script para Buscador Actas Comuna 4.
 * Ejecutar como propietario y desplegar como aplicación web.
 * No colocar la clave de acceso en el repositorio ni en el HTML.
 */
const ACTAS_SHEET_ID = '1QfUU7ybYMtGfczeKFf40-Aw_Lx-g-8Y3';
const ACTAS_ALLOWED_ORIGIN = 'https://juanptorrilla.github.io';
const ACTAS_ACCOUNT_EMAIL = 'extraccionesc4@gmail.com';

/** Atiende las consultas JSONP del Buscador alojado en GitHub Pages.
 * JSONP evita el postMessage entre marcos de Google, que puede ser bloqueado
 * por el contenedor de seguridad de Apps Script.
 */
function doGet(e) {
  if (e && e.parameter && e.parameter.rpc === '1') {
    return responderJsonp_(e);
  }
  return HtmlService.createHtmlOutputFromFile('Bridge')
    .setTitle('Buscador Actas Comuna 4 - conexión')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function responderJsonp_(e) {
  var callback = String(e.parameter.callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return ContentService.createTextOutput('/* callback inválido */')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  var response;
  try {
    var action = String(e.parameter.action || '');
    var payload = e.parameter.payload ? JSON.parse(e.parameter.payload) : {};
    var value = dispatch(action, payload);
    response = { ok: true, value: value };
  } catch (error) {
    response = {
      ok: false,
      error: error && error.message ? error.message : String(error)
    };
  }
  return ContentService.createTextOutput(callback + '(' + JSON.stringify(response) + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/**
 * CONFIGURACIÓN INICIAL:
 * 1. Reemplazar el texto de ejemplo por una clave larga elegida por vos.
 * 2. Ejecutar esta función una sola vez desde el editor de Apps Script.
 * 3. Autorizar los permisos solicitados.
 * La clave queda guardada en las propiedades privadas del proyecto.
 */
function configurarClaveAcceso() {
  const clave = 'REEMPLAZAR_POR_UNA_CLAVE_LARGA_Y_UNICA';
  if (!clave || clave.indexOf('REEMPLAZAR_') === 0 || clave.length < 20) {
    throw new Error('Primero reemplazá el texto de ejemplo por una clave de al menos 20 caracteres.');
  }
  PropertiesService.getScriptProperties().setProperty('ACTAS_ACCESS_KEY', clave);
  return 'Clave de acceso guardada.';
}

/** Único punto de entrada desde la aplicación web. */
function dispatch(action, payload) {
  payload = payload || {};
  validarCuentaActas_();
  validarClave_(payload.key);
  switch (action) {
    case 'status':
      return obtenerEstado_();
    case 'listPdfs':
      return listarPdf_(payload.terms || []);
    case 'getPdf':
      return obtenerPdf_(payload.id);
    case 'saveOutput':
      return guardarResultado_(payload);
    default:
      throw new Error('Acción no reconocida.');
  }
}

function validarCuentaActas_() {
  const effectiveEmail = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (effectiveEmail !== ACTAS_ACCOUNT_EMAIL) {
    throw new Error('Acceso bloqueado: el Buscador de Actas debe ejecutarse exclusivamente desde ' + ACTAS_ACCOUNT_EMAIL + '.');
  }
  const sheet = DriveApp.getFileById(ACTAS_SHEET_ID);
  const owner = sheet.getOwner();
  const ownerEmail = owner ? String(owner.getEmail() || '').trim().toLowerCase() : '';
  if (ownerEmail !== ACTAS_ACCOUNT_EMAIL) {
    throw new Error('La planilla de referencia no pertenece a ' + ACTAS_ACCOUNT_EMAIL + '. Se bloqueó la conexión para evitar mezclar cuentas.');
  }
  return { effectiveUser: effectiveEmail, driveOwner: ownerEmail };
}

function validarPropietarioPdf_(file) {
  const owner = file.getOwner();
  const ownerEmail = owner ? String(owner.getEmail() || '').trim().toLowerCase() : '';
  return ownerEmail === ACTAS_ACCOUNT_EMAIL;
}

function validarClave_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty('ACTAS_ACCESS_KEY');
  if (!expected) throw new Error('Falta configurar la clave de acceso en Apps Script.');
  if (!key || key !== expected) throw new Error('Clave de acceso incorrecta.');
}

function obtenerEstado_() {
  const file = DriveApp.getFileById(ACTAS_SHEET_ID);
  const parents = file.getParents();
  if (!parents.hasNext()) throw new Error('La planilla de referencia no tiene una carpeta de Drive asociada.');
  const folder = parents.next();
  const account = validarCuentaActas_();
  return {
    connected: true,
    account: ACTAS_ACCOUNT_EMAIL,
    spreadsheetName: file.getName(),
    folderName: folder.getName(),
    effectiveUser: account.effectiveUser,
    driveOwner: account.driveOwner
  };
}

function listarPdf_(terms) {
  if (!Array.isArray(terms)) throw new Error('Los criterios de búsqueda no son válidos.');
  terms = terms.map(function(x) { return String(x || '').trim(); }).filter(Boolean);
  if (!terms.length) throw new Error('Ingresá al menos un número de acta o domicilio.');
  if (terms.length > 100) throw new Error('Se permiten hasta 100 criterios por búsqueda.');

  // DriveApp.searchFiles consulta el Drive completo de la cuenta que ejecuta
  // la aplicación web: no se limita a la carpeta de la planilla ni a una carpeta
  // determinada. Se combinan búsqueda por contenido y por nombre del archivo.
  const found = {};
  const addFiles = function(iterator) {
    while (iterator.hasNext()) {
      const file = iterator.next();
      if (file.getMimeType() !== MimeType.PDF || file.isTrashed() || !validarPropietarioPdf_(file)) continue;
      const id = file.getId();
      const modified = file.getLastUpdated().getTime();
      if (!found[id] || modified > found[id].modified) {
        found[id] = {
          id: id,
          name: file.getName(),
          url: file.getUrl(),
          mimeType: file.getMimeType(),
          modified: modified
        };
      }
    }
  };

  terms.forEach(function(term) {
    const tokens = term.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .match(/[A-Z0-9]+/g) || [];
    if (!tokens.length) return;

    // Búsqueda de contenido: todos los términos deben estar indexados en el PDF.
    const contentClauses = tokens.map(function(token) {
      return "fullText contains '" + token + "'";
    });
    const contentQuery = "mimeType = 'application/pdf' and trashed = false and (" +
      contentClauses.join(' and ') + ")";
    addFiles(DriveApp.searchFiles(contentQuery));

    // Búsqueda por nombre: exigir que el nombre contenga TODOS los tokens
    // del criterio. Buscar cada palabra por separado devolvía miles de PDF
    // ajenos (por ejemplo, todos los archivos que contenían el nombre de una calle)
    // y obligaba al navegador a descargarlos uno por uno.
    const nameTokens = tokens.filter(function(token) { return token.length >= 2; });
    if (nameTokens.length) {
      const nameClauses = nameTokens.map(function(token) {
        return "title contains '" + token + "'";
      });
      const nameQuery = "mimeType = 'application/pdf' and trashed = false and (" +
        nameClauses.join(' and ') + ")";
      addFiles(DriveApp.searchFiles(nameQuery));
    }
  });

  // Primero los archivos modificados más recientemente. Así, si hay varias
  // copias de una misma acta, el navegador conserva la última y registra las demás.
  return Object.keys(found).map(function(id) {
    return found[id];
  }).sort(function(a, b) {
    return b.modified - a.modified;
  });
}

function obtenerPdf_(id) {
  if (!id || typeof id !== 'string') throw new Error('Identificador de PDF inválido.');
  const file = DriveApp.getFileById(id);
  if (file.getMimeType() !== MimeType.PDF) throw new Error('El archivo solicitado no es un PDF.');
  if (!validarPropietarioPdf_(file)) throw new Error('Acceso bloqueado: el PDF no pertenece al Drive de ' + ACTAS_ACCOUNT_EMAIL + '.');
  const blob = file.getBlob();
  const bytes = blob.getBytes();
  if (bytes.length > 18 * 1024 * 1024) {
    throw new Error('El PDF "' + file.getName() + '" supera el límite de 18 MB para procesarlo desde el navegador.');
  }
  return {
    id: file.getId(),
    name: file.getName(),
    mimeType: file.getMimeType(),
    base64: Utilities.base64Encode(bytes)
  };
}

function guardarResultado_(payload) {
  const name = String(payload.name || '').trim();
  const mimeType = String(payload.mimeType || '').trim();
  const base64 = String(payload.base64 || '');
  if (!name || !mimeType || !base64) throw new Error('Faltan datos para guardar el archivo.');
  if (base64.length > 28 * 1024 * 1024) throw new Error('El archivo generado supera el límite permitido para la carga.');
  const bytes = Utilities.base64Decode(base64);
  const blob = Utilities.newBlob(bytes, mimeType, name);
  const sheet = DriveApp.getFileById(ACTAS_SHEET_ID);
  const parents = sheet.getParents();
  if (!parents.hasNext()) throw new Error('No se encontró la carpeta de destino de la planilla.');
  const created = parents.next().createFile(blob);
  return { id: created.getId(), name: created.getName(), url: created.getUrl() };
}

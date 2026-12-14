/** Backend de Google Apps Script para Buscador Actas Comuna 4.
 * Ejecutar como propietario y desplegar como aplicación web.
 * No colocar la clave de acceso en el repositorio ni en el HTML.
 */
const ACTAS_SHEET_ID = '1QfUU7ybYMtGfczeKFf40-Aw_Lx-g-8Y3';
const ACTAS_ALLOWED_ORIGIN = 'https://juanptorrilla.github.io';

/** Sirve el puente que comunica GitHub Pages con google.script.run. */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Bridge')
    .setTitle('Buscador Actas Comuna 4 - conexión')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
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
  return {
    connected: true,
    spreadsheetName: file.getName(),
    folderName: folder.getName(),
    effectiveUser: Session.getEffectiveUser().getEmail() || ''
  };
}

function listarPdf_(terms) {
  if (!Array.isArray(terms)) throw new Error('Los criterios de búsqueda no son válidos.');
  terms = terms.map(function(x) { return String(x || '').trim(); }).filter(Boolean);
  if (!terms.length) throw new Error('Ingresá al menos un número de acta o domicilio.');
  if (terms.length > 100) throw new Error('Se permiten hasta 100 criterios por búsqueda.');

  // Buscar cada criterio por separado evita que una consulta OR extensa
  // deje afuera coincidencias del contenido indexado de los PDF.
  // Para domicilios, exigir que estén presentes todos los términos evita
  // depender de que Drive indexe la dirección como una frase idéntica.
  const found = {};
  terms.forEach(function(term) {
    const tokens = term
      .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
      .toUpperCase()
      .match(/[A-Z0-9]+/g) || [];
    if (!tokens.length) return;

    const clauses = tokens.map(function(token) {
      const safe = token.replace(/\\\\/g, '\\\\\\\').replace(/'/g, "\\\\'");
      return "fullText contains '" + safe + "'";
    });
    const contentQuery = "mimeType = 'application/pdf' and trashed = false and (" +
      clauses.join(' and ') + ")";
    const contentFiles = DriveApp.searchFiles(contentQuery);
    while (contentFiles.hasNext()) {
      const file = contentFiles.next();
      found[file.getId()] = file;
    }

    // También revisar el nombre del archivo usando el primer término,
    // útil cuando el número de acta está incluido en el nombre.
    const titleToken = tokens[tokens.length - 1];
    const safeTitle = titleToken.replace(/\\\\/g, '\\\\\\\').replace(/'/g, "\\\\'");
    const titleQuery = "mimeType = 'application/pdf' and trashed = false and title contains '" +
      safeTitle + "'";
    const titleFiles = DriveApp.searchFiles(titleQuery);
    while (titleFiles.hasNext()) {
      const file = titleFiles.next();
      found[file.getId()] = file;
    }
  });

  return Object.keys(found).map(function(id) {
    const file = found[id];
    return {
      id: file.getId(),
      name: file.getName(),
      url: file.getUrl(),
      mimeType: file.getMimeType()
    };
  });
}

function obtenerPdf_(id) {
  if (!id || typeof id !== 'string') throw new Error('Identificador de PDF inválido.');
  const file = DriveApp.getFileById(id);
  if (file.getMimeType() !== MimeType.PDF) throw new Error('El archivo solicitado no es un PDF.');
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

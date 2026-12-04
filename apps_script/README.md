# Conexión de Google Apps Script

Esta carpeta contiene el puente de servidor para la aplicación web publicada en GitHub Pages. El puente permite que Apps Script acceda a Google Drive como propietario, sin configurar un cliente OAuth web en cada navegador.

## Archivos
- `Code.gs`: búsqueda de PDF, lectura de archivos y guardado de resultados.
- `Bridge.html`: comunicación segura por mensajes entre GitHub Pages y Apps Script.

## Configuración inicial
1. Iniciar sesión en Google con la cuenta propietaria del Drive.
2. Crear un proyecto en https://script.google.com/.
3. Copiar el contenido de `Code.gs` al archivo de script y crear un archivo HTML llamado exactamente `Bridge`, pegando el contenido de `Bridge.html`.
4. En `Code.gs`, reemplazar `REEMPLAZAR_POR_UNA_CLAVE_LARGA_Y_UNICA` por una clave de al menos 20 caracteres. No publicar esa clave ni incorporarla al repositorio.
5. Ejecutar `configurarClaveAcceso` desde el editor y aceptar los permisos de Drive.
6. Desplegar como aplicación web: ejecutar como propietario y acceso para cualquier usuario. La clave configurada es el control de acceso de la aplicación.
7. Copiar la URL terminada en `/exec` para configurarla en la aplicación.

La aplicación web debe solicitar la clave al usuario. La clave viaja por HTTPS y se valida en el servidor. No usar la contraseña de Google como clave.

## Alcance
El script busca archivos PDF, entrega su contenido al navegador para que el procesamiento existente (PDF.js, ExcelJS y PDF-Lib) siga realizándose allí, y guarda los tres archivos de salida en la carpeta que contiene la planilla de referencia configurada en `ACTAS_SHEET_ID`.

El script limita los PDF individuales a 18 MB y los resultados enviados a 28 MB. Los PDF originales no se modifican.

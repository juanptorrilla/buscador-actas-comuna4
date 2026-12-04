# Buscador de Actas – Comuna 4

Aplicación de escritorio para Windows 11. Busca PDF digitales en Google Drive por número de acta y/o domicilio, extrae datos a una copia Excel, une los originales en orden ascendente y genera advertencias para revisión.

El workflow **Compilar EXE Windows** crea un ejecutable autónomo en GitHub Actions.

## Primera conexión a Drive
Se debe seleccionar un archivo OAuth `credentials.json` de tipo aplicación de escritorio, creado en Google Cloud con Google Drive API habilitada. En la primera búsqueda, Google solicita autorización. La aplicación lee los PDF y guarda los tres resultados en la carpeta de Drive de la planilla configurada.

No subir credenciales, tokens, PDF de actas ni planillas con datos al repositorio.

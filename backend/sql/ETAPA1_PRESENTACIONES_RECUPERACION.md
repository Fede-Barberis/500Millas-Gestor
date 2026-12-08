# Etapa 1: modelo de artículos y presentaciones

## Alcance y seguridad

El ejecutor `backend/scripts/migrar-presentaciones-etapa1.js` prepara el catálogo y asocia los SKU existentes según el perfil. No modifica stocks, ventas, producciones, recetas ni movimientos. Los archivos `etapa1_modelo_presentaciones_up.sql` y `..._down.sql` quedaron marcados como obsoletos y no deben ejecutarse.

Los IDs se definen por ambiente: local 1/2/3; producción 4/5/6. El ejecutor comprueba nombre y tipo además del ID. No sincroniza ni infiere IDs entre ambientes. El ID 4 se renombra a “Paquete común de alfajores” solo en el perfil production.

## Preparación y preflight

1. Detener el backend para evitar escrituras concurrentes y confirmar un respaldo restaurable de la base.
2. Revisar de forma privada los valores `DB_HOST`, `DB_NAME`, `DB_USER` y `NODE_ENV` del archivo del perfil. No copiar secretos a terminales compartidas ni al informe.
3. Ejecutar primero, sin escritura de datos:

   ```sh
   cd backend
   node scripts/migrar-presentaciones-etapa1.js --profile=local --preflight
   ```

   Para producción, `--profile=production` exige `NODE_ENV=production` y host remoto. El preflight solo consulta metadatos y filas; debe mostrar `writesPerformed: false`. Si detiene por una discrepancia, no editar la base para “hacerlo pasar”: revisar estructura, perfil e historial.

4. Antes de aplicar en cualquier ambiente, verificar fuera del ejecutor el respaldo y el mapeo de productos que mostró el preflight.

## Aplicación y verificación

La aplicación requiere autorización explícita para ese ambiente. No se ejecuta desde el preflight. Con backend detenido:

```sh
node scripts/migrar-presentaciones-etapa1.js --profile=local --apply
```

La producción requiere el mismo proceso aprobado para su perfil y su respaldo. El ejecutor registra el estado y checkpoint en `_gestor_schema_migrations`, valida nombres, tipos, estructura y catálogo por códigos estables, y compara los stocks con el snapshot inicial. El DDL de MySQL puede confirmarse parcialmente; el estado `applying` indica que no se debe tratar como completo.

Tras terminar, correr `--status` y `--preflight`, comprobar los tres IDs asociados, verificar que los stocks siguen iguales al respaldo/preflight y revisar que reportes existentes siguen abriendo. Mantener backend detenido hasta que la aplicación esté verificada.

## Recuperación ante fallo durante `--apply`

1. No repetir `--apply`, no usar el SQL antiguo y no iniciar el backend.
2. Conservar salida del proceso, checkpoint, hora y respaldo; inspeccionar `_gestor_schema_migrations`, columnas, índices, FKs, tablas, catálogo y productos afectados en modo lectura.
3. Si el estado es `applying` y las dos tablas existen, todas las operaciones del runner están diseñadas para reanudarse con validaciones. Después de revisar el checkpoint y el estado real, `--resume` continúa usando el snapshot original.
4. Si solo existe una de las tablas o aparece una estructura/relación inesperada, detenerse. No usar `--resume` ni eliminar objetos a mano. Recuperar una copia de respaldo en una base aislada y comparar estructura y datos antes de decidir la reparación. Cualquier reparación de base requiere una instrucción aprobada aparte.
5. Reanudar únicamente cuando el diagnóstico confirme que el estado coincide con uno de los puntos reanudables. Volver a verificar los IDs, asociaciones y stocks.

Si un fallo deja exactamente el punto parcial validado para la base local pero sin fila en la tabla de control, existe `--recover-untracked`. Solo acepta el perfil local y comprueba los nombres, tipos y stocks del preflight previo, las seis presentaciones, los tres artículos y las FKs parciales esperadas antes de escribir un snapshot y continuar. No usarlo para otros estados ni en producción.

## Reversión

`--rollback` no es un mecanismo de recuperación de una ejecución parcial. Solo acepta estado `applied`, mismo perfil y catálogo exactamente igual al creado por la etapa; detiene la reversión si detecta SKU adicionales vinculados, cambios de catálogo o estados archivados. Si las tablas ya existían vacías por `sync()`, restaura la FK original y quita únicamente columnas/índices añadidos por esta etapa. Si no existían, elimina solo las tablas que creó la etapa. Restaura el nombre previo del ID 4 y elimina sus asociaciones nuevas sin cambiar stock ni registros históricos.

El DDL no es transaccional en MySQL. Si `--rollback` se interrumpe, dejar el marcador y la estructura como están, no repetir a ciegas: detener el backend, tomar un respaldo del estado actual y recuperar en una copia aislada. El procedimiento seguro es restaurar el respaldo previo de la etapa si se requiere reversión completa. No borrar manualmente la fila de migración ni los checkpoints.

## Sincronización automática de Sequelize

El backend solo ejecuta `sync()` si `DB_SYNC_ON_START=true` y `NODE_ENV` no es `production`. La configuración recomendada para todos los entornos es dejar `DB_SYNC_ON_START` sin activar y gestionar este esquema mediante migraciones controladas. No habilitar `sync()` mientras exista una migración pendiente o parcial.

-- Ejecutar una sola vez antes de desplegar el cambio en producción.
-- Las producciones existentes quedan en TRUE para poder revertir el desperdicio
-- de DDL que el comportamiento anterior aplicaba a todas las producciones.
ALTER TABLE produccion
    ADD COLUMN desperdicio_ddl TINYINT(1) NOT NULL DEFAULT 1;

#!/bin/bash
# Se ejecuta UNA sola vez, cuando el volumen pgdata está vacío.
# Crea una base de datos y un usuario por microservicio:
#   db_negocio  <- usr_negocio  (ms-negocio)
#   db_reportes <- usr_reportes (ms-reportes, desde VM2)
# Cada usuario solo puede conectarse a su propia base.
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-EOSQL
	CREATE USER usr_negocio WITH PASSWORD '${NEGOCIO_DB_PASSWORD}';
	CREATE DATABASE db_negocio OWNER usr_negocio;
	REVOKE ALL ON DATABASE db_negocio FROM PUBLIC;

	CREATE USER usr_reportes WITH PASSWORD '${REPORTES_DB_PASSWORD}';
	CREATE DATABASE db_reportes OWNER usr_reportes;
	REVOKE ALL ON DATABASE db_reportes FROM PUBLIC;
EOSQL

echo "Bases db_negocio y db_reportes creadas"

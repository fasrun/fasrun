-- Run with psql -X -d postgres -v db_name=fasrun -f deploy/database/init-roles.sql
-- Use a cluster administrator. No passwords are set or rotated by this script.
\set ON_ERROR_STOP on
\if :{?db_name}
\else
  \set db_name fasrun
\endif

SELECT 'CREATE ROLE fasrun_owner LOGIN BYPASSRLS'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fasrun_owner') \gexec
SELECT 'CREATE ROLE fasrun_app LOGIN NOBYPASSRLS'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fasrun_app') \gexec

ALTER ROLE fasrun_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
ALTER ROLE fasrun_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- CREATE DATABASE must run outside a transaction. Leave existing ownership intact.
SELECT format('CREATE DATABASE %I OWNER fasrun_owner', :'db_name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'db_name') \gexec
GRANT CONNECT, CREATE ON DATABASE :"db_name" TO fasrun_owner;
GRANT CONNECT ON DATABASE :"db_name" TO fasrun_app;

\connect :db_name
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Run as the database owner after schema.sql, including when upgrading an existing volume.
\getenv app_password APP_DB_PASSWORD
SELECT 'CREATE ROLE codecollab_app LOGIN' WHERE NOT EXISTS
  (SELECT 1 FROM pg_roles WHERE rolname = 'codecollab_app') \gexec
ALTER ROLE codecollab_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';

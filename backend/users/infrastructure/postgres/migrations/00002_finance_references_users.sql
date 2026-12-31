-- +goose Up
-- Finance's tables may reference a user, so deleting an account deletes its data. It can't read this schema's rows.
-- postgres-init makes the database user finance (devops/postgres/docker-compose.yml).
GRANT USAGE ON SCHEMA users TO finance;
GRANT REFERENCES (id) ON users.users TO finance;

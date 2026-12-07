REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO codecollab_app;
GRANT SELECT, INSERT, UPDATE ON users TO codecollab_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON rooms, room_participants, code_snapshots TO codecollab_app;
GRANT SELECT, INSERT ON messages TO codecollab_app;

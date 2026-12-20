-- Run as the migration role after provisioning the jbu_runtime login separately.
-- The web process cannot change the pause switch or install database objects.
GRANT USAGE ON SCHEMA jbu_ops TO jbu_runtime;
GRANT SELECT, UPDATE(last_notice, last_blocked) ON jbu_ops.control TO jbu_runtime;
GRANT SELECT, INSERT, DELETE ON jbu_ops.reservation TO jbu_runtime;
GRANT SELECT, INSERT, UPDATE ON jbu_ops.feed TO jbu_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON jbu_ops.live_guard TO jbu_runtime;

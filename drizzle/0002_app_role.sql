-- The app works as hiredly_rls: a role without BYPASSRLS, so row-level security always applies.
-- Hosted databases often give the owner role BYPASSRLS (Neon's neondb_owner has it); the owner keeps
-- running migrations, and every app connection switches to this role (SET ROLE in src/db/index.ts).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hiredly_rls') THEN
    CREATE ROLE hiredly_rls NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;--> statement-breakpoint
DO $$
DECLARE can_set boolean;
BEGIN
  BEGIN
    can_set := pg_has_role(current_user, 'hiredly_rls', 'SET'); -- PostgreSQL 16+
  EXCEPTION WHEN invalid_parameter_value THEN
    can_set := pg_has_role(current_user, 'hiredly_rls', 'MEMBER');
  END;
  IF NOT can_set THEN
    BEGIN
      EXECUTE format('GRANT hiredly_rls TO %I WITH SET TRUE, INHERIT FALSE', current_user);
    EXCEPTION WHEN syntax_error OR feature_not_supported THEN
      EXECUTE format('GRANT hiredly_rls TO %I', current_user);
    END;
  END IF;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO hiredly_rls;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hiredly_rls;--> statement-breakpoint
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO hiredly_rls;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hiredly_rls;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO hiredly_rls;--> statement-breakpoint
-- Created here because the app role may not create tables.
CREATE TABLE IF NOT EXISTS run_lock (name text PRIMARY KEY, until timestamptz NOT NULL);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON run_lock TO hiredly_rls;

-- Existing workspaces: everyone who can edit whiteboards can edit docs (Phase 8).
INSERT INTO "role_permission" ("role_id", "permission") SELECT "role_id", 'doc:edit' FROM "role_permission" WHERE "permission" = 'whiteboard:edit' ON CONFLICT DO NOTHING;

ALTER TABLE "skill_versions" ADD COLUMN "note" text;--> statement-breakpoint
CREATE UNIQUE INDEX "skills_workspace_name_uq" ON "skills" USING btree ("workspace_id","name");
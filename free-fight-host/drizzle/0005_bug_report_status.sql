ALTER TABLE bug_reports ADD COLUMN receipt_hash TEXT;
--> statement-breakpoint
ALTER TABLE bug_reports ADD COLUMN handling_status TEXT NOT NULL DEFAULT 'open' CHECK (handling_status IN ('open', 'resolved'));
--> statement-breakpoint
ALTER TABLE bug_reports ADD COLUMN response_text TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE bug_reports ADD COLUMN status_revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bug_reports ADD COLUMN responded_at INTEGER;

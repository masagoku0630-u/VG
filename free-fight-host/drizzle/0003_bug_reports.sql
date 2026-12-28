CREATE TABLE bug_reports (
  id TEXT PRIMARY KEY NOT NULL,
  received_at INTEGER NOT NULL,
  origin TEXT NOT NULL,
  page TEXT NOT NULL,
  mode TEXT NOT NULL,
  phase TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  expected TEXT NOT NULL,
  rate_key TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX bug_reports_recent ON bug_reports (received_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX bug_reports_rate ON bug_reports (rate_key);

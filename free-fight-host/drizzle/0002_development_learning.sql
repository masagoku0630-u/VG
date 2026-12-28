CREATE TABLE development_learning (
  id TEXT PRIMARY KEY NOT NULL,
  collected_at INTEGER NOT NULL,
  records TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX development_learning_recent ON development_learning (collected_at DESC, id DESC);

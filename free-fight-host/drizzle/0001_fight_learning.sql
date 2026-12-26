CREATE TABLE fight_learning (
  id TEXT PRIMARY KEY NOT NULL,
  collected_at INTEGER NOT NULL,
  records TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fight_learning_recent ON fight_learning (collected_at DESC, id DESC);

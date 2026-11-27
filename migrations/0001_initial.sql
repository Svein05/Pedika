PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS businesses (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records (owner TEXT NOT NULL REFERENCES businesses(owner), collection TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(owner, collection, id));
CREATE INDEX IF NOT EXISTS records_owner_collection ON records(owner, collection);
CREATE TABLE IF NOT EXISTS mutations (owner TEXT NOT NULL REFERENCES businesses(owner), id TEXT NOT NULL, expected_revision INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner,id));
CREATE TRIGGER IF NOT EXISTS guard_revision BEFORE INSERT ON mutations
BEGIN
 SELECT CASE WHEN (SELECT revision FROM businesses WHERE owner=NEW.owner) != NEW.expected_revision THEN RAISE(ABORT, 'revision_conflict') END;
END;

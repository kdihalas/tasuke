CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, task INTEGER, conversation INTEGER, tool TEXT, args TEXT, expires INTEGER, status TEXT DEFAULT 'pending', actor TEXT);
CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY, content TEXT NOT NULL UNIQUE, source TEXT, created INTEGER);
CREATE VIRTUAL TABLE IF NOT EXISTS recall USING fts5(content);
CREATE TRIGGER IF NOT EXISTS remember AFTER INSERT ON memories BEGIN INSERT INTO recall(rowid,content) VALUES(new.id,new.content); END;
CREATE TRIGGER IF NOT EXISTS forget AFTER DELETE ON memories BEGIN DELETE FROM recall WHERE rowid=old.id; END;
CREATE TABLE IF NOT EXISTS skills(name TEXT, version INTEGER, body TEXT, status TEXT, created INTEGER, PRIMARY KEY(name,version));
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, profile TEXT, prompt TEXT, state TEXT, conversation INTEGER, result TEXT, created INTEGER, finished INTEGER, parent TEXT);
CREATE TABLE IF NOT EXISTS schedules(id TEXT PRIMARY KEY, prompt TEXT, pattern TEXT, zone TEXT, due INTEGER, profile TEXT);
CREATE TABLE IF NOT EXISTS routes(identity TEXT PRIMARY KEY, conversation INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER, action TEXT, subject TEXT);
CREATE TABLE IF NOT EXISTS sandboxes(name TEXT PRIMARY KEY, kit TEXT, state TEXT, updated INTEGER);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, request TEXT UNIQUE, prompt TEXT, answer TEXT, created INTEGER);
CREATE INDEX IF NOT EXISTS job_state ON jobs(state,created);
CREATE TABLE IF NOT EXISTS usage(entry INTEGER PRIMARY KEY, model TEXT, input INTEGER, output INTEGER, cost REAL);
CREATE TRIGGER IF NOT EXISTS revise AFTER UPDATE OF content ON memories BEGIN UPDATE recall SET content=new.content WHERE rowid=new.id; END;
CREATE TABLE IF NOT EXISTS skill_index(
 name TEXT NOT NULL, version INTEGER NOT NULL, description TEXT NOT NULL,
 category TEXT NOT NULL, release TEXT NOT NULL, source TEXT NOT NULL,
 PRIMARY KEY(name,version), FOREIGN KEY(name,version) REFERENCES skills(name,version)
);
CREATE TABLE IF NOT EXISTS jev_routes(key TEXT PRIMARY KEY, decision TEXT NOT NULL, latency_ms INTEGER NOT NULL, created INTEGER NOT NULL);

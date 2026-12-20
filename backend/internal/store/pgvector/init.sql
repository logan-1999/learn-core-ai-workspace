CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id text NOT NULL,
    content     text NOT NULL,
    metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
    embedding   vector,
    user_email  text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chunks_document_id_idx ON chunks (document_id);
CREATE INDEX IF NOT EXISTS chunks_metadata_tags_idx ON chunks USING gin ((metadata -> 'tags'));
CREATE INDEX IF NOT EXISTS chunks_user_email_idx ON chunks (user_email);

CREATE TABLE IF NOT EXISTS semantic_cache (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    query       text NOT NULL,
    answer      text NOT NULL,
    embedding   vector NOT NULL,
    metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
    user_email  text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS semantic_cache_metadata_tags_idx ON semantic_cache USING gin ((metadata -> 'tags'));
CREATE INDEX IF NOT EXISTS semantic_cache_user_email_idx ON semantic_cache (user_email);

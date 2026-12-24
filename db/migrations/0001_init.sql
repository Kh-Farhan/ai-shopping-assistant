create extension if not exists vector;

create table products (
  id             integer primary key,            -- WANDS product_id
  name           text not null,
  classes        text[] not null default '{}',
  category_path  text[] not null default '{}',
  description    text,
  features       jsonb not null default '{}',    -- { key: [value, ...] }
  width_in       double precision,
  depth_in       double precision,
  height_in      double precision,
  rating_count   integer,
  average_rating double precision,
  review_count   integer,
  doc_text       text,                           -- written by the owner's document builder
  doc_version    text                            -- which builder version produced doc_text
);

-- One row per embedding experiment (model, dimensions, document version).
create table embedding_sets (
  id          integer generated always as identity primary key,
  model       text not null,
  dims        integer not null,
  doc_version text not null,
  created_at  timestamptz not null default now()
);

-- No vector index yet: exact search over 7.8k rows is fast, and it gives the eval a
-- baseline without approximation error.
create table product_embeddings (
  set_id     integer not null references embedding_sets (id) on delete cascade,
  product_id integer not null references products (id) on delete cascade,
  embedding  vector(1024) not null,
  primary key (set_id, product_id)
);

create table usage_log (
  id                 bigint generated always as identity primary key,
  created_at         timestamptz not null default now(),
  passcode_id        text,
  model              text not null,
  input_tokens       integer not null,
  output_tokens      integer not null,
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  latency_ms         integer
);

create index usage_log_created_at_idx on usage_log (created_at);

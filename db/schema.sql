BEGIN;
CREATE TABLE IF NOT EXISTS cm_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  merchant_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS cm_sessions_expiry ON cm_sessions(expires_at);

CREATE TABLE IF NOT EXISTS cm_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES cm_sessions(id) ON DELETE CASCADE,
  name text NOT NULL,
  brand text NOT NULL,
  description text NOT NULL,
  family text NOT NULL,
  image text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS cm_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES cm_sessions(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  size text NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new','pre-loved','decant')),
  price integer NOT NULL CHECK (price BETWEEN 1 AND 100000000),
  stock integer NOT NULL CHECK (stock BETWEEN 0 AND 1000000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, product_id) REFERENCES cm_products(workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cm_variants_product ON cm_variants(workspace_id, product_id);

CREATE TABLE IF NOT EXISTS cm_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES cm_sessions(id) ON DELETE CASCADE,
  reference text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled','fulfilled')),
  source text NOT NULL CHECK (source IN ('storefront','merchant')),
  customer_name text NOT NULL,
  delivery_fee integer NOT NULL DEFAULT 0 CHECK (delivery_fee BETWEEN 0 AND 10000000),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  fulfilled_at timestamptz,
  cancel_reason text,
  UNIQUE (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS cm_orders_lookup ON cm_orders(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cm_orders_reservation ON cm_orders(workspace_id, expires_at) WHERE status='pending';

CREATE TABLE IF NOT EXISTS cm_order_lines (
  workspace_id uuid NOT NULL REFERENCES cm_sessions(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  variant_id uuid NOT NULL,
  product_name text NOT NULL,
  brand text NOT NULL,
  size text NOT NULL,
  condition text NOT NULL CHECK (condition IN ('new','pre-loved','decant')),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price integer NOT NULL CHECK (unit_price BETWEEN 1 AND 100000000),
  PRIMARY KEY (order_id, variant_id),
  FOREIGN KEY (workspace_id, order_id) REFERENCES cm_orders(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, variant_id) REFERENCES cm_variants(workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cm_lines_variant ON cm_order_lines(workspace_id, variant_id);

CREATE TABLE IF NOT EXISTS cm_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES cm_sessions(id) ON DELETE CASCADE,
  kind text NOT NULL,
  description text NOT NULL,
  reference text,
  delta integer,
  resulting_stock integer CHECK (resulting_stock >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cm_history_recent ON cm_history(workspace_id, created_at DESC);
COMMIT;
